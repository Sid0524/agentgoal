"""Goal decomposer — four-tier adaptive decomposition strategy.

TIER 1 (PREDEFINED_SKILL)  → fast keyword match against static templates (~0ms)
TIER 2 (LEARNED_SKILL)     → semantic similarity search in ChromaDB (~10ms)
[GATE]                     → worthiness check before template generation (~1s)
TIER 3 (LEARNED_SKILL)     → LLM generates a new reusable template and stores it
FALLBACK (EXPLORATORY)     → LLM generates a one-off task list (no template stored)

Returns a 5-tuple: (tasks, decomposition_type, template_name, output_sections, similarity_score)
decomposition_type: "PREDEFINED_SKILL" | "LEARNED_SKILL" | "EXPLORATORY"
similarity_score:   1.0 for Tier 1, 0.0–1.0 for Tier 2, 0.0 for Tier 3 / EXPLORATORY
"""
from __future__ import annotations

from typing import Any

from agents.template_matcher import find_template
from agents.templates.template_manager import get_template_manager
from memory.state import TaskItem
from tools.llm_tool import LLMTool
from utils.prompts import TASK_DECOMPOSITION_PROMPT


# ── LLM fallback default ───────────────────────────────────────────────────────
# Used when the LLM itself returns garbage or nothing.
_LLM_DEFAULT_TASKS = [
    {"id": 1, "task": "Market analysis for the target sector", "depends_on": [], "agent": "research"},
    {"id": 2, "task": "Competitor research and positioning map", "depends_on": [1], "agent": "research"},
    {"id": 3, "task": "SWOT analysis based on market and competitors", "depends_on": [1, 2], "agent": "strategy"},
    {"id": 4, "task": "Revenue model and unit economics draft", "depends_on": [1, 2], "agent": "finance"},
    {"id": 5, "task": "Final recommendation and execution roadmap", "depends_on": [3, 4], "agent": "writer"},
]


def _build_task_items(raw_tasks: list[dict[str, Any]]) -> list[TaskItem]:
    """Convert a list of raw task dicts into validated TaskItem objects."""
    tasks: list[TaskItem] = []
    seen_ids: set[int] = set()

    for index, item in enumerate(raw_tasks[:5], start=1):  # cap at 5 tasks
        task_id = int(item.get("id", index)) if isinstance(item, dict) else index
        if task_id in seen_ids:
            task_id = (max(seen_ids) + 1) if seen_ids else index
        seen_ids.add(task_id)

        task_text = (
            item.get("task", f"Task {task_id}") if isinstance(item, dict) else f"Task {task_id}"
        )
        depends_on = item.get("depends_on", []) if isinstance(item, dict) else []
        if not isinstance(depends_on, list):
            depends_on = []
        # Only keep dependencies that reference earlier (valid) tasks.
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
    return tasks


async def decompose_goal(
    llm_tool: LLMTool,
    normalized_goal: str,
) -> tuple[list[TaskItem], str, str | None, list[str], float]:
    """Decompose *normalized_goal* into an ordered list of TaskItems.

    Returns:
        tasks              — list of TaskItem
        decomposition_type — "PREDEFINED_SKILL" | "LEARNED_SKILL" | "EXPLORATORY"
        template_name      — e.g. "startup_analyzer", or None on EXPLORATORY path
        output_sections    — section names for the final report (may be empty)
        similarity_score   — 1.0 (Tier 1), 0–1 float (Tier 2), 0.0 (Tier 3 / EXPLORATORY)
    """

    # ── TIER 1: keyword matching (static templates, zero cost) ─────────────
    template = find_template(normalized_goal)

    if template is not None:
        tasks = _build_task_items(template["tasks"])
        return tasks, "PREDEFINED_SKILL", template["name"], template.get("output_sections", []), 1.0

    # ── TIER 2: semantic similarity search ─────────────────────────────────
    mgr = get_template_manager()
    mgr.ensure_seeded()  # idempotent; no-op after the first call

    adaptive, similarity = mgr.retrieve_template(normalized_goal)
    if adaptive is not None:
        tasks = _build_task_items(adaptive["tasks"])
        return tasks, "LEARNED_SKILL", adaptive["name"], adaptive.get("output_sections", []), similarity

    # ── WORTHINESS GATE: only generate templates for reusable goals ─────────
    worthy = await mgr.is_template_worthy(llm_tool, normalized_goal)

    if worthy:
        # ── TIER 3: generate + store a new reusable template ───────────────
        generated = await mgr.generate_and_store(llm_tool, normalized_goal)
        if generated is not None:
            tasks = _build_task_items(generated["tasks"])
            return tasks, "LEARNED_SKILL", generated["name"], generated.get("output_sections", []), 0.0

    # ── FALLBACK: raw LLM task list (no template stored) ───────────────────
    prompt = TASK_DECOMPOSITION_PROMPT.format(normalized_goal=normalized_goal)
    raw_tasks: Any = await llm_tool.complete_json(prompt, fallback=_LLM_DEFAULT_TASKS)

    if not isinstance(raw_tasks, list) or not raw_tasks:
        raw_tasks = _LLM_DEFAULT_TASKS

    tasks = _build_task_items(raw_tasks)

    if not tasks:
        tasks = _build_task_items(_LLM_DEFAULT_TASKS)

    return tasks, "EXPLORATORY", None, [], 0.0
