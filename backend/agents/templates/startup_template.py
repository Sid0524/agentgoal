"""Startup Analyzer skill template.

PRIMARY template — covers most startup/product/business idea goals.
Triggered by broad keyword overlap so it acts as the default for
any goal involving a new product or company concept.
"""

STARTUP_ANALYZER_TEMPLATE = {
    # ── Identity ──────────────────────────────────────────────────────────
    "name": "startup_analyzer",
    "domain": "startup_strategy",

    # ── Matching ──────────────────────────────────────────────────────────
    # Any goal containing ONE OR MORE of these words routes here.
    # Note: "launch" is intentionally NOT here — it belongs to launch_planner.
    "trigger_keywords": [
        "startup", "start-up",
        "app", "saas", "platform",
        "idea", "concept", "venture", "business",
        "food", "tech", "fintech", "healthtech", "edtech",
        "build", "develop",
        "industry", "sector", "analyze", "analysis",
    ],

    # ── Task Pipeline ─────────────────────────────────────────────────────
    # Tasks are executed in dependency order.
    # tool_hint tells the executor which tool to prefer (saves LLM overhead).
    "tasks": [
        {
            "id": 1,
            "task": "Market size and growth trends for the target sector",
            "depends_on": [],
            "agent": "research",
            "tool_hint": "tavily_search",
        },
        {
            "id": 2,
            "task": "Competitor research and competitive positioning map",
            "depends_on": [1],
            "agent": "research",
            "tool_hint": "tavily_search",
        },
        {
            "id": 3,
            "task": "SWOT analysis based on market research and competitive landscape",
            "depends_on": [1, 2],
            "agent": "strategy",
            "tool_hint": "llm",
        },
        {
            "id": 4,
            "task": "Revenue model options and unit economics draft",
            "depends_on": [1, 2],
            "agent": "finance",
            "tool_hint": "llm",
        },
        {
            "id": 5,
            "task": "Execution roadmap and final go/no-go recommendation",
            "depends_on": [3, 4],
            "agent": "writer",
            "tool_hint": "llm",
        },
    ],

    # ── Tool Requirements ─────────────────────────────────────────────────
    "tools_required": ["tavily_search", "llm"],

    # ── Output Schema ─────────────────────────────────────────────────────
    # The final output generator uses these section names to structure JSON.
    "output_sections": [
        "Market Analysis",
        "Competitors",
        "SWOT",
        "Revenue Model",
        "Recommendation",
    ],
}
