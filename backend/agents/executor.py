from __future__ import annotations

import json
import os
from typing import Any

from memory.state import AgentRunState, TaskItem
from tools.llm_tool import LLMTool
from tools.registry import ToolRegistry
from utils.prompts import SELF_REFLECTION_PROMPT


def _extract_constraints(goal: str) -> dict[str, str]:
    """Extract execution constraints from the goal text. Pure heuristic, zero latency.

    Detected dimensions: budget (low/high), geography, team_size (solo/small).
    These are injected into LLM task prompts so the agent adapts its advice
    without permanently modifying the template structure.
    """
    lower = goal.lower()
    constraints: dict[str, str] = {}

    # Budget
    if any(w in lower for w in ["budget", "low cost", "cheap", "affordable", "bootstrap"]):
        constraints["budget"] = "low"
    elif any(w in lower for w in ["enterprise", "premium", "no budget constraint", "well funded"]):
        constraints["budget"] = "high"

    # Geography — first match wins
    for region in ["india", "us", "uk", "europe", "asia", "africa", "global", "local", "regional"]:
        if region in lower:
            constraints["geography"] = region
            break

    # Team size
    if any(w in lower for w in ["solo", "alone", "just me", "single founder", "by myself"]):
        constraints["team_size"] = "solo"
    elif any(w in lower for w in ["small team", "lean team", "2-5 people", "few people"]):
        constraints["team_size"] = "small"

    return constraints


class TaskExecutor:
    def __init__(self, llm_tool: LLMTool, registry: ToolRegistry) -> None:
        self.llm_tool = llm_tool
        self.registry = registry
        self.enable_reflection = os.getenv("ENABLE_REFLECTION", "false").strip().lower() in {
            "1",
            "true",
            "yes",
        }

    async def select_tool(self, task: TaskItem) -> tuple[str, str]:
        task_text = task.task.lower()

        if any(word in task_text for word in ["market", "competitor", "research", "trend"]):
            return "tavily_search", "Keyword heuristic: research-oriented task"
        if any(word in task_text for word in ["revenue", "price", "cost", "economics", "calculate"]):
            return "python", "Keyword heuristic: numeric/financial task"
        if any(word in task_text for word in ["swot", "recommendation", "roadmap", "strategy"]):
            return "llm", "Keyword heuristic: synthesis/strategy task"

        return "llm", "Default tool fallback"

    async def execute_task(self, state: AgentRunState, task: TaskItem) -> dict[str, Any]:
        tool_name, tool_reason = await self.select_tool(task)

        state.add_trace(
            phase="tool_selection",
            task_id=task.id,
            task=task.task,
            agent=task.agent,
            tool=tool_name,
            message=tool_reason,
        )

        raw_output: Any
        if tool_name == "tavily_search":
            raw_output = await self.registry.get_tool_map()["tavily_search"](
                task.task,
                llm_summarize=None,
                max_results=5,
            )
        elif tool_name == "web_search":
            raw_output = await self.registry.get_tool_map()["web_search"](task.task)
        elif tool_name == "python":
            raw_output = self.registry.get_tool_map()["python"](task.task)
        else:
            context = {
                "goal": state.normalized_goal,
                "task": task.task,
                "previous_results": state.results,
            }
            # Inject any constraints extracted from the goal (budget, geography, team size).
            # This adapts execution behavior without changing the template permanently.
            constraints = _extract_constraints(state.normalized_goal)
            constraint_note = f"\nConstraints to respect: {constraints}" if constraints else ""
            raw_output = await self.llm_tool.complete(
                prompt=(
                    "You are an expert autonomous agent. Solve the task using provided context.\n"
                    f"Context: {json.dumps(context)}{constraint_note}\n"
                    "Return concise but actionable text."
                ),
                fallback=f"Draft output for: {task.task}",
            )

        preview = str(raw_output)[:220]
        if isinstance(raw_output, dict):
            preview = str(raw_output.get("summary") or raw_output.get("message") or raw_output)[:220]

        state.add_trace(
            phase="tool_call",
            task_id=task.id,
            task=task.task,
            agent=task.agent,
            tool=tool_name,
            message="Tool execution completed",
            raw_output={
                "step": task.id,
                "task": task.task,
                "tool": tool_name,
                "status": "completed",
                "output_preview": preview,
            },
        )

        if self.enable_reflection:
            reflection = await self.llm_tool.complete_json(
                SELF_REFLECTION_PROMPT.format(task=task.task, raw_output=json.dumps(raw_output)),
                fallback={
                    "quality_score": 7,
                    "issues": ["Limited external verification"],
                    "refined_output": raw_output,
                },
            )
        else:
            reflection = {
                "quality_score": 7,
                "issues": ["Reflection disabled for low-latency demo mode"],
                "refined_output": raw_output,
            }

        if not isinstance(reflection, dict):
            reflection = {
                "quality_score": 7,
                "issues": ["Reflection output was not a JSON object"],
                "refined_output": raw_output,
            }

        refined_output = reflection.get("refined_output", raw_output)

        state.add_trace(
            phase="execution",
            task_id=task.id,
            task=task.task,
            agent=task.agent,
            tool=tool_name,
            message="Task executed and reflected",
            raw_output=raw_output,
            refined_output=refined_output,
        )

        return {
            "task_id": task.id,
            "task": task.task,
            "agent": task.agent,
            "depends_on": task.depends_on,
            "tool": tool_name,
            "raw_output": raw_output,
            "quality": reflection,
            "refined_output": refined_output,
        }
