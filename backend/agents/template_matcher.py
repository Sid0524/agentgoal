"""Template matcher for the hybrid decomposition system.

Performs fast keyword-based matching against all registered skill templates.
No LLM call is made — this is intentionally a pure string operation to
keep latency near-zero for known domains.

Usage:
    match = find_template(goal)
    if match:
        # use template tasks (primary path)
    else:
        # fall back to LLM decomposer
"""
from __future__ import annotations

import re
from typing import Any

from agents.templates import ALL_TEMPLATES


def _tokenize(text: str) -> set[str]:
    """Lowercase and split text into word tokens."""
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def find_template(goal: str) -> dict[str, Any] | None:
    """Return the best-matching template for *goal*, or None.

    Matching algorithm:
    1. Tokenise the goal into words.
    2. For each template count how many trigger_keywords appear in the goal.
    3. Return the template with the highest overlap (≥ 1 required).
    4. Ties are broken by template order in ALL_TEMPLATES (first wins).

    The startup_analyzer template has the most keywords and is intentionally
    listed first, making it the default for ambiguous goals.
    """
    goal_tokens = _tokenize(goal)
    best_template: dict[str, Any] | None = None
    best_score = 0

    for template in ALL_TEMPLATES:
        score = 0
        for keyword in template["trigger_keywords"]:
            # Multi-word keywords (e.g. "go-to-market") — check as substring too.
            kw_tokens = _tokenize(keyword)
            if kw_tokens and kw_tokens.issubset(goal_tokens):
                score += 1

        if score > best_score:
            best_score = score
            best_template = template

    return best_template if best_score > 0 else None
