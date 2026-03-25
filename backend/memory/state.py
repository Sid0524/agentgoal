from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass
class TaskItem:
    id: int
    task: str
    depends_on: list[int] = field(default_factory=list)
    agent: str = "research"


@dataclass
class TraceEvent:
    timestamp: str
    phase: str
    task_id: int | None
    task: str | None
    agent: str | None
    tool: str | None
    message: str
    raw_output: Any = None
    refined_output: Any = None
    # PREDEFINED_SKILL | LEARNED_SKILL | EXPLORATORY
    decomposition_type: str | None = None
    # TIER_1 | TIER_2/3 | EXPLORATORY — set on the task_decomposition event
    tier: str | None = None
    # Cosine similarity score (0–1) for Tier 2 hits; None otherwise
    similarity_score: float | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "timestamp": self.timestamp,
            "phase": self.phase,
            "task_id": self.task_id,
            "task": self.task,
            "agent": self.agent,
            "tool": self.tool,
            "message": self.message,
            "raw_output": self.raw_output,
            "refined_output": self.refined_output,
            "decomposition_type": self.decomposition_type,
            "tier": self.tier,
            "similarity_score": self.similarity_score,
        }


@dataclass
class AgentRunState:
    run_id: str
    original_goal: str
    normalized_goal: str = ""
    success_criteria: list[str] = field(default_factory=list)
    domain: str = "general"
    tasks: list[TaskItem] = field(default_factory=list)
    results: dict[int, dict[str, Any]] = field(default_factory=dict)
    completed_tasks: set[int] = field(default_factory=set)
    trace: list[TraceEvent] = field(default_factory=list)
    final_output: dict[str, Any] = field(default_factory=dict)
    trace_listener: Callable[[dict[str, Any]], None] | None = None
    # PREDEFINED_SKILL | LEARNED_SKILL | EXPLORATORY
    decomposition_type: str = "EXPLORATORY"
    # Name of the matched skill template (None on EXPLORATORY path)
    template_name: str | None = None
    # Output section names from the matched template (empty → LLM decides)
    output_sections: list[str] = field(default_factory=list)
    # Cosine similarity score from Tier 2 hit (0.0 for all other paths)
    similarity_score: float = 0.0

    def add_trace(
        self,
        *,
        phase: str,
        message: str,
        task_id: int | None = None,
        task: str | None = None,
        agent: str | None = None,
        tool: str | None = None,
        raw_output: Any = None,
        refined_output: Any = None,
        decomposition_type: str | None = None,
        tier: str | None = None,
        similarity_score: float | None = None,
    ) -> None:
        event = TraceEvent(
            timestamp=utc_now_iso(),
            phase=phase,
            task_id=task_id,
            task=task,
            agent=agent,
            tool=tool,
            message=message,
            raw_output=raw_output,
            refined_output=refined_output,
            decomposition_type=decomposition_type or self.decomposition_type,
            tier=tier,
            similarity_score=similarity_score,
        )
        self.trace.append(event)
        if self.trace_listener is not None:
            try:
                self.trace_listener(event.to_dict())
            except Exception:
                # Streaming updates must never break the main run.
                pass

    def ready_tasks(self) -> list[TaskItem]:
        return [
            task
            for task in self.tasks
            if task.id not in self.completed_tasks
            and set(task.depends_on).issubset(self.completed_tasks)
        ]

    def as_trace_dicts(self) -> list[dict[str, Any]]:
        return [event.to_dict() for event in self.trace]
