"""Proposal Evaluator skill template.

Covers evaluation of business proposals, investment opportunities,
partnerships, or grant applications.
"""

PROPOSAL_EVALUATOR_TEMPLATE = {
    # ── Identity ──────────────────────────────────────────────────────────
    "name": "proposal_evaluator",
    "domain": "proposal_evaluation",

    # ── Matching ──────────────────────────────────────────────────────────
    "trigger_keywords": [
        "proposal", "evaluate", "evaluation",
        "assess", "assessment", "review",
        "investment", "invest", "fund", "grant",
        "partnership", "partner", "collaborate",
        "pitch", "deck", "bid", "tender",
        "feasibility", "viable", "viability",
    ],

    # ── Task Pipeline ─────────────────────────────────────────────────────
    "tasks": [
        {
            "id": 1,
            "task": "Background research on the proposal domain and context",
            "depends_on": [],
            "agent": "research",
            "tool_hint": "tavily_search",
        },
        {
            "id": 2,
            "task": "Risk identification and mitigation analysis",
            "depends_on": [1],
            "agent": "strategy",
            "tool_hint": "llm",
        },
        {
            "id": 3,
            "task": "Financial viability and ROI estimation",
            "depends_on": [1],
            "agent": "finance",
            "tool_hint": "llm",
        },
        {
            "id": 4,
            "task": "Final verdict with go/no-go recommendation and conditions",
            "depends_on": [2, 3],
            "agent": "writer",
            "tool_hint": "llm",
        },
    ],

    # ── Tool Requirements ─────────────────────────────────────────────────
    "tools_required": ["tavily_search", "llm"],

    # ── Output Schema ─────────────────────────────────────────────────────
    "output_sections": [
        "Domain Context",
        "Risk Analysis",
        "Financial Viability",
        "Verdict",
    ],
}
