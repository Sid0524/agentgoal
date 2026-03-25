from __future__ import annotations

from typing import Any

from memory.state import TaskItem
from tools.llm_tool import LLMTool
from utils.prompts import TASK_DECOMPOSITION_PROMPT


DEFAULT_TASKS = [
    {"id": 1, "task": "Market analysis for the target sector", "depends_on": [], "agent": "research"},
    {"id": 2, "task": "Competitor research and positioning map", "depends_on": [1], "agent": "research"},
    {"id": 3, "task": "SWOT analysis based on market and competitors", "depends_on": [1, 2], "agent": "strategy"},
    {"id": 4, "task": "Revenue model and unit economics draft", "depends_on": [1, 2], "agent": "finance"},
    {"id": 5, "task": "Final recommendation and execution roadmap", "depends_on": [3, 4], "agent": "writer"},
]


async def decompose_goal(llm_tool: LLMTool, normalized_goal: str) -> list[TaskItem]:
    prompt = TASK_DECOMPOSITION_PROMPT.format(normalized_goal=normalized_goal)
    raw_tasks: Any = await llm_tool.complete_json(prompt, fallback=DEFAULT_TASKS)

    if not isinstance(raw_tasks, list) or not raw_tasks:
        raw_tasks = DEFAULT_TASKS

    # Prevent long runs on local models by bounding task fan-out.
    raw_tasks = raw_tasks[:5]

    tasks: list[TaskItem] = []
    seen_ids: set[int] = set()

    for index, item in enumerate(raw_tasks, start=1):
        task_id = int(item.get("id", index)) if isinstance(item, dict) else index
        if task_id in seen_ids:
            task_id = max(seen_ids) + 1 if seen_ids else index
        seen_ids.add(task_id)

        task_text = (
            item.get("task", f"Task {task_id}") if isinstance(item, dict) else f"Task {task_id}"
        )
        depends_on = item.get("depends_on", []) if isinstance(item, dict) else []
        if not isinstance(depends_on, list):
            depends_on = []

        # Keep dependency IDs valid and pointing to previous tasks only.
        depends_on = [d for d in depends_on if isinstance(d, int) and d < task_id]

        agent = item.get("agent", "research") if isinstance(item, dict) else "research"

        tasks.append(
            TaskItem(
                id=task_id,
                task=str(task_text),
                depends_on=depends_on,
                agent=str(agent),
            )
        )

    tasks.sort(key=lambda t: t.id)
    return tasks or [
        TaskItem(id=item["id"], task=item["task"], depends_on=item["depends_on"], agent=item["agent"])
        for item in DEFAULT_TASKS
    ]
