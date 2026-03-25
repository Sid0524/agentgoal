"""Adaptive Template Manager — the semantic memory layer for GoalMind.

Responsibilities:
  - ensure_seeded()       seed static templates into ChromaDB on first call
  - retrieve_template()   semantic similarity search (Tier 2)
  - generate_and_store()  LLM generates a new template, then stores it (Tier 3)

Usage (via singleton):
    from agents.templates.template_manager import get_template_manager
    mgr = get_template_manager()
    mgr.ensure_seeded()
    template = mgr.retrieve_template(goal)
    if template is None:
        template = await mgr.generate_and_store(llm_tool, goal)
"""
from __future__ import annotations

import logging
from typing import Any

from agents.templates import ALL_TEMPLATES
from agents.templates.vector_store import TemplateVectorStore
from utils.db import get_learned_template, upsert_learned_template
from utils.prompts import (
    TEMPLATE_EVOLUTION_PROMPT,
    TEMPLATE_GENERATION_PROMPT,
    TEMPLATE_WORTHINESS_PROMPT,
)

logger = logging.getLogger(__name__)


class TemplateManager:
    # Cosine distance threshold: 0 = identical, higher = less similar.
    # 0.25 distance ≈ 0.75 similarity — tight enough to avoid false matches.
    SIMILARITY_THRESHOLD: float = 0.25

    def __init__(self) -> None:
        self._vector_store = TemplateVectorStore()
        self._seeded = False

    # ── Public API ─────────────────────────────────────────────────────────

    def ensure_seeded(self) -> None:
        """Idempotent: upsert the 3 static templates into ChromaDB + SQLite.

        On the first call this takes ~200ms (ONNX model loads, 3 embeddings computed).
        Every subsequent call returns instantly via the _seeded flag.
        """
        if self._seeded:
            return
        for tmpl in ALL_TEMPLATES:
            text = self._text_for_embedding(tmpl)
            self._vector_store.upsert(tmpl["name"], tmpl["domain"], text)
            upsert_learned_template(
                name=tmpl["name"],
                domain=tmpl["domain"],
                source="static",
                template=tmpl,
            )
        self._seeded = True
        logger.info("TemplateManager: seeded %d static templates", len(ALL_TEMPLATES))

    def retrieve_template(self, goal: str) -> tuple[dict[str, Any] | None, float]:
        """Return (template, similarity_score) for the best semantic match.

        similarity_score = round(1.0 - cosine_distance, 3), range 0–1.
        Returns (None, 0.0) when no match meets the threshold.
        """
        results = self._vector_store.query(goal, n_results=1)
        if not results:
            return None, 0.0

        hit = results[0]
        similarity = round(1.0 - hit["distance"], 3)

        if hit["distance"] > self.SIMILARITY_THRESHOLD:
            logger.debug(
                "TemplateManager: no semantic match (distance=%.3f, similarity=%.3f < %.3f)",
                hit["distance"],
                similarity,
                1.0 - self.SIMILARITY_THRESHOLD,
            )
            return None, 0.0

        template = get_learned_template(hit["name"])
        if template is None:
            logger.warning(
                "TemplateManager: ChromaDB has '%s' but SQLite does not — treating as miss",
                hit["name"],
            )
            return None, 0.0

        logger.info(
            "TemplateManager: Tier 2 HIT — '%s' (similarity=%.3f)",
            hit["name"],
            similarity,
        )
        return template, similarity

    async def is_template_worthy(self, llm_tool: Any, goal: str) -> bool:
        """Lightweight LLM classifier: should this goal get a reusable template?

        Returns True if the goal is multi-step, domain-specific, and reusable.
        Fails open (returns True) if the LLM call fails, so generation still proceeds.
        """
        result = await llm_tool.complete_json(
            TEMPLATE_WORTHINESS_PROMPT.format(goal=goal),
            fallback={"worthy": True},
        )
        worthy = bool(result.get("worthy", True)) if isinstance(result, dict) else True
        reason = result.get("reason", "") if isinstance(result, dict) else ""
        logger.info(
            "TemplateManager: worthiness=%s for goal '%s' — %s",
            worthy,
            goal[:60],
            reason,
        )
        return worthy

    async def generate_and_store(
        self, llm_tool: Any, goal: str
    ) -> dict[str, Any] | None:
        """Ask the LLM to generate a new template for *goal*, then persist it.

        Returns the validated template dict on success, or None if the LLM
        response is unparseable or fails schema validation.
        """
        logger.info("TemplateManager: Tier 3 — generating new template for goal: %s", goal[:80])
        raw = await llm_tool.complete_json(
            TEMPLATE_GENERATION_PROMPT.format(goal=goal),
            fallback=None,
        )
        if raw is None:
            logger.warning("TemplateManager: LLM returned None — skipping template generation")
            return None

        template = self._validate_template(raw)
        if template is None:
            logger.warning("TemplateManager: generated template failed validation — skipping")
            return None

        self._store_template(template)
        logger.info("TemplateManager: stored new template '%s'", template["name"])
        return template

    async def evolve_template(
        self, llm_tool: Any, template_name: str, execution_summary: str
    ) -> None:
        """Async post-execution improvement for low-quality LEARNED_SKILL runs.

        Fires-and-forgets: never blocks the response. Only improves templates that
        were LLM-generated (source='llm'). Static templates are never mutated.
        """
        template = get_learned_template(template_name)
        if template is None:
            logger.warning("TemplateManager: evolve called for unknown template '%s'", template_name)
            return
        if template.get("source") == "static":
            logger.debug("TemplateManager: skipping evolution for static template '%s'", template_name)
            return

        improved = await llm_tool.complete_json(
            TEMPLATE_EVOLUTION_PROMPT.format(
                template=template,
                execution_summary=execution_summary[:500],  # cap to keep prompt short
            ),
            fallback=None,
        )
        if improved is None:
            return
        validated = self._validate_template(improved)
        if validated is None:
            logger.warning("TemplateManager: evolved template for '%s' failed validation", template_name)
            return
        # Preserve original source label so it doesn't get marked 'llm' again.
        validated["source"] = template.get("source", "llm")
        self._store_template(validated)
        logger.info("TemplateManager: evolved template '%s' stored", template_name)

    # ── Private helpers ────────────────────────────────────────────────────

    def _text_for_embedding(self, template: dict[str, Any]) -> str:
        """Build the text string that gets embedded for a template.

        Combining name + domain + keywords + task descriptions gives the
        embedding broad semantic coverage across all aspects of the template.
        """
        keywords = ", ".join(template.get("trigger_keywords", []))
        tasks = "; ".join(t.get("task", "") for t in template.get("tasks", []))
        return (
            f"{template.get('name', '')}. "
            f"{template.get('domain', '')}. "
            f"Keywords: {keywords}. "
            f"Tasks: {tasks}."
        )

    def _validate_template(self, raw: dict[str, Any]) -> dict[str, Any] | None:
        """Enforce required schema keys and types.

        Returns a cleaned template dict or None if validation fails.
        Required shape must match the static templates exactly so that
        _build_task_items() in decomposer.py can process it without changes.
        """
        if not isinstance(raw, dict):
            return None

        required_str_keys = ["name", "domain"]
        required_list_keys = ["trigger_keywords", "tasks", "tools_required", "output_sections"]

        for key in required_str_keys:
            if not isinstance(raw.get(key), str) or not raw[key].strip():
                logger.warning("TemplateManager: missing/invalid field '%s'", key)
                return None

        for key in required_list_keys:
            if not isinstance(raw.get(key), list) or not raw[key]:
                logger.warning("TemplateManager: missing/empty list field '%s'", key)
                return None

        # Validate each task has the required structure.
        for i, task in enumerate(raw["tasks"]):
            if not isinstance(task, dict):
                logger.warning("TemplateManager: task[%d] is not a dict", i)
                return None
            if not isinstance(task.get("task"), str):
                logger.warning("TemplateManager: task[%d] missing 'task' string", i)
                return None
            # Inject defaults for optional fields so downstream code never errors.
            task.setdefault("id", i + 1)
            task.setdefault("depends_on", [])
            task.setdefault("agent", "research")
            task.setdefault("tool_hint", "llm")

        # Sanitise the name to snake_case (prevent injection into DB primary key).
        import re
        raw["name"] = re.sub(r"[^a-z0-9_]", "_", raw["name"].lower().strip())

        return raw

    def _store_template(self, template: dict[str, Any]) -> None:
        """Persist template to both ChromaDB (vector) and SQLite (JSON blob)."""
        text = self._text_for_embedding(template)
        self._vector_store.upsert(template["name"], template["domain"], text)
        upsert_learned_template(
            name=template["name"],
            domain=template["domain"],
            source="llm",
            template=template,
        )


# ── Module-level singleton ─────────────────────────────────────────────────────
# Import this function rather than the class directly.
_manager_instance: TemplateManager | None = None


def get_template_manager() -> TemplateManager:
    """Return the shared TemplateManager instance (lazy-initialised)."""
    global _manager_instance
    if _manager_instance is None:
        _manager_instance = TemplateManager()
    return _manager_instance
