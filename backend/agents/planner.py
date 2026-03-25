from __future__ import annotations

import asyncio
import uuid
from collections.abc import Callable
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph

from agents.decomposer import decompose_goal
from agents.executor import TaskExecutor
from memory.state import AgentRunState
from tools.llm_tool import LLMTool
from tools.registry import ToolRegistry
from utils.db import insert_log, insert_run, insert_task, update_run_output
from utils.prompts import FINAL_OUTPUT_PROMPT, GOAL_INTERPRET_PROMPT


class GraphState(TypedDict):
    run_state: AgentRunState


class GoalMindPlanner:
    def __init__(self) -> None:
        self.llm_tool = LLMTool()
        self.registry = ToolRegistry(llm_tool=self.llm_tool)
        self.executor = TaskExecutor(llm_tool=self.llm_tool, registry=self.registry)
        self.graph = self._build_graph()

    def _build_graph(self):
        builder = StateGraph(GraphState)
        builder.add_node("interpret_goal", self.interpret_goal)
        builder.add_node("decompose_tasks", self.decompose_tasks)
        builder.add_node("execute_plan", self.execute_plan)
        builder.add_node("generate_output", self.generate_output)

        builder.add_edge(START, "interpret_goal")
        builder.add_edge("interpret_goal", "decompose_tasks")
        builder.add_edge("decompose_tasks", "execute_plan")
        builder.add_edge("execute_plan", "generate_output")
        builder.add_edge("generate_output", END)

        return builder.compile()

    async def interpret_goal(self, state: GraphState) -> GraphState:
        run_state = state["run_state"]
        interpreted = await self.llm_tool.complete_json(
            GOAL_INTERPRET_PROMPT.format(goal=run_state.original_goal),
            fallback={
                "normalized_goal": run_state.original_goal.strip(),
                "success_criteria": [
                    "Deliver a structured report",
                    "Cover key business viability dimensions",
                ],
                "domain": "startup_strategy",
            },
        )

        run_state.normalized_goal = interpreted.get("normalized_goal", run_state.original_goal)
        run_state.success_criteria = interpreted.get("success_criteria", [])
        run_state.domain = interpreted.get("domain", "general")

        run_state.add_trace(
            phase="goal_intake",
            message="Goal interpreted and normalized",
            raw_output={
                "goal": run_state.original_goal,
                "normalized_goal": run_state.normalized_goal,
                "success_criteria": run_state.success_criteria,
                "domain": run_state.domain,
            },
        )
        return {"run_state": run_state}

    async def decompose_tasks(self, state: GraphState) -> GraphState:
        run_state = state["run_state"]
        run_state.tasks = await decompose_goal(self.llm_tool, run_state.normalized_goal)

        run_state.add_trace(
            phase="task_decomposition",
            message="Goal decomposed into actionable tasks",
            raw_output=[
                {
                    "id": task.id,
                    "task": task.task,
                    "depends_on": task.depends_on,
                    "agent": task.agent,
                }
                for task in run_state.tasks
            ],
        )
        return {"run_state": run_state}

    async def execute_plan(self, state: GraphState) -> GraphState:
        run_state = state["run_state"]

        while len(run_state.completed_tasks) < len(run_state.tasks):
            ready = run_state.ready_tasks()
            if not ready:
                run_state.add_trace(
                    phase="execution",
                    message="Execution halted due to unsatisfied dependencies",
                )
                break

            # Parallel execution for independent ready tasks.
            results = await asyncio.gather(
                *[self.executor.execute_task(run_state, task) for task in ready]
            )
            for item in results:
                task_id = item["task_id"]
                run_state.results[task_id] = item
                run_state.completed_tasks.add(task_id)

        return {"run_state": run_state}

    async def generate_output(self, state: GraphState) -> GraphState:
        run_state = state["run_state"]
        outputs = {
            str(task_id): {
                "task": result.get("task"),
                "agent": result.get("agent"),
                "tool": result.get("tool"),
                "result": result.get("refined_output"),
            }
            for task_id, result in run_state.results.items()
        }

        final_output = await self.llm_tool.complete_json(
            FINAL_OUTPUT_PROMPT.format(goal=run_state.normalized_goal, task_outputs=outputs),
            fallback={
                "summary": "Goal analyzed with autonomous planning and iterative refinement.",
                "sections": {
                    "Market Analysis": outputs.get("1", {}).get("result", "Pending"),
                    "Competitors": outputs.get("2", {}).get("result", []),
                    "SWOT": outputs.get("3", {}).get("result", {}),
                    "Revenue Model": outputs.get("4", {}).get("result", "Pending"),
                    "Recommendation": outputs.get("5", {}).get("result", "Pending"),
                },
            },
        )

        run_state.final_output = final_output
        run_state.add_trace(
            phase="final_output",
            message="Structured output generated",
            refined_output=final_output,
        )
        return {"run_state": run_state}

    def _persist_run(self, run_id: str, final_state: AgentRunState) -> None:
        insert_run(run_id, final_state.original_goal, final_state.normalized_goal)
        for task_id in sorted(final_state.results.keys()):
            item = final_state.results[task_id]
            insert_task(
                run_id=run_id,
                task_id=task_id,
                task_text=item.get("task", ""),
                agent=item.get("agent", "unknown"),
                depends_on=item.get("depends_on", []),
                raw_output=str(item.get("raw_output", "")),
                refined_output=str(item.get("refined_output", "")),
            )

        for event in final_state.as_trace_dicts():
            insert_log(
                run_id=run_id,
                phase=event.get("phase", "unknown"),
                task_id=event.get("task_id"),
                tool=event.get("tool"),
                message=event.get("message", ""),
                payload={
                    "raw_output": event.get("raw_output"),
                    "refined_output": event.get("refined_output"),
                    "agent": event.get("agent"),
                    "task": event.get("task"),
                    "timestamp": event.get("timestamp"),
                },
            )

        update_run_output(run_id, final_state.final_output)

    async def run(
        self,
        goal: str,
        trace_listener: Callable[[dict[str, Any]], None] | None = None,
    ) -> dict[str, Any]:
        run_id = str(uuid.uuid4())
        run_state = AgentRunState(
            run_id=run_id,
            original_goal=goal,
            trace_listener=trace_listener,
        )

        result = await self.graph.ainvoke({"run_state": run_state})
        final_state = result["run_state"]
        self._persist_run(run_id, final_state)

        return {
            "run_id": run_id,
            "final_output": final_state.final_output,
            "trace": final_state.as_trace_dicts(),
            "tasks": [
                {
                    "id": t.id,
                    "task": t.task,
                    "depends_on": t.depends_on,
                    "agent": t.agent,
                }
                for t in final_state.tasks
            ],
        }
