"""Launch Planner skill template.

Covers product/feature launch planning goals — go-to-market strategy,
launch timeline, channel selection, and success metrics.
"""

LAUNCH_PLANNER_TEMPLATE = {
    # ── Identity ──────────────────────────────────────────────────────────
    "name": "launch_planner",
    "domain": "product_launch",

    # ── Matching ──────────────────────────────────────────────────────────
    "trigger_keywords": [
        "launch", "go-to-market", "gtm", "release", "ship",
        "announce", "rollout", "roll out",
        "campaign", "marketing", "promotion",
        "channel", "audience", "positioning",
    ],

    # ── Task Pipeline ─────────────────────────────────────────────────────
    "tasks": [
        {
            "id": 1,
            "task": "Target audience research and customer persona definition",
            "depends_on": [],
            "agent": "research",
            "tool_hint": "tavily_search",
        },
        {
            "id": 2,
            "task": "Go-to-market channel analysis and selection",
            "depends_on": [1],
            "agent": "strategy",
            "tool_hint": "tavily_search",
        },
        {
            "id": 3,
            "task": "Launch timeline and milestone planning",
            "depends_on": [1, 2],
            "agent": "strategy",
            "tool_hint": "llm",
        },
        {
            "id": 4,
            "task": "Success metrics, KPIs, and tracking plan",
            "depends_on": [3],
            "agent": "finance",
            "tool_hint": "llm",
        },
    ],

    # ── Tool Requirements ─────────────────────────────────────────────────
    "tools_required": ["tavily_search", "llm"],

    # ── Output Schema ─────────────────────────────────────────────────────
    "output_sections": [
        "Target Audience",
        "GTM Channels",
        "Launch Timeline",
        "Success Metrics",
    ],
}
