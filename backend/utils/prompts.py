GOAL_INTERPRET_PROMPT = """
You are GoalMind, an autonomous AI planning system.
Interpret and normalize the user goal into a concise mission statement.

User Goal:
{goal}

Return strict JSON:
{{
  "normalized_goal": "...",
  "success_criteria": ["...", "..."],
  "domain": "..."
}}
""".strip()

TASK_DECOMPOSITION_PROMPT = """
You are a planning agent.
Break the goal into ordered, actionable tasks with dependencies.

Goal:
{normalized_goal}

Rules:
- 4 to 5 tasks
- Each task must have: id (int), task (string), depends_on (array of ids), agent (research|finance|strategy|writer)
- Dependencies must refer only to previous task IDs
- Return strict JSON array only
""".strip()

TOOL_SELECTION_PROMPT = """
Select the best tool for this task.

Task: {task}
Available tools: tavily_search, web_search, llm, python

Return strict JSON:
{{"tool": "tavily_search|web_search|llm|python", "reason": "..."}}
""".strip()

SELF_REFLECTION_PROMPT = """
You are the quality reviewer for an autonomous agent.
Refine the output to be clearer, more accurate, and more actionable.

Task:
{task}

Raw Output:
{raw_output}

Return strict JSON:
{{
  "quality_score": 1-10,
  "issues": ["..."],
  "refined_output": "..."
}}
""".strip()

FINAL_OUTPUT_PROMPT = """
You are a report synthesizer.
Using task outputs, produce a clean and structured final report.

Goal:
{goal}

Task Outputs (JSON):
{task_outputs}

Return strict JSON with this shape:
{{
  "summary": "...",
  "sections": {{
    "Market Analysis": "...",
    "Competitors": ["..."],
    "SWOT": {{"strengths": [], "weaknesses": [], "opportunities": [], "threats": []}},
    "Revenue Model": "...",
    "Recommendation": "..."
  }}
}}
""".strip()

# Used when a skill template provides explicit output section names.
# {sections_list} is a comma-separated string of section names.
FINAL_OUTPUT_PROMPT_WITH_SECTIONS = """
You are a report synthesizer.
Using task outputs, produce a clean and structured final report.

Goal:
{goal}

Required output sections (use exactly these names as keys):
{sections_list}

Task Outputs (JSON):
{task_outputs}

Return strict JSON with this shape:
{{
  "summary": "one-paragraph executive summary",
  "sections": {{
    {sections_placeholder}
  }}
}}
Fill each section key with a meaningful value (string, list, or object as appropriate).
""".strip()

# Used by TemplateManager.generate_and_store() to create a reusable skill template
# for goals that don't match any existing template.
# Output must match the exact schema of the static templates so that
# _build_task_items() in decomposer.py can process it without modification.
TEMPLATE_GENERATION_PROMPT = """
You are a planning system that creates reusable skill templates for an AI agent.
A user has submitted a goal that does not match any known template.
Generate a structured skill template that could be reused for similar future goals.

User Goal:
{goal}

Return ONLY a strict JSON object with this exact schema — no markdown, no explanation:
{{
  "name": "<snake_case identifier, e.g. grant_writer or competitive_analysis>",
  "domain": "<short domain label, e.g. grant_writing or competitive_strategy>",
  "trigger_keywords": ["<word1>", "<word2>", "<word3>"],
  "tasks": [
    {{
      "id": 1,
      "task": "<clear action-oriented task description>",
      "depends_on": [],
      "agent": "<research|strategy|finance|writer>",
      "tool_hint": "<tavily_search|llm>"
    }}
  ],
  "tools_required": ["tavily_search", "llm"],
  "output_sections": ["<Section Name 1>", "<Section Name 2>"]
}}

Rules — follow all of them exactly:
1. Produce 4 to 5 tasks only.
2. Each task's depends_on must reference only lower-numbered task ids (e.g. task 3 can depend on [1, 2] but not [4]).
3. tool_hint must be exactly "tavily_search" (for research/search tasks) or "llm" (for analysis/synthesis tasks).
4. trigger_keywords must be generic domain words (5–10 words) so future similar goals match this template.
5. output_sections count must equal the number of tasks (one section per task).
6. name must be unique snake_case with no spaces.
7. Return strict JSON only — no markdown fences, no comments, no extra keys.
""".strip()

# Worthiness gate: called before Tier 3 generation to avoid storing templates for
# one-off questions that will never be reused. Returns {"worthy": bool, "reason": str}.
# Falls back to worthy=True on LLM failure (fail-open: prefer generating over skipping).
TEMPLATE_WORTHINESS_PROMPT = """
You are a classifier for an AI planning system.
Determine if this user goal is worth creating a REUSABLE workflow template for.

A goal IS WORTHY if it is:
- Multi-step (requires 3 or more sequential actions)
- Domain-specific (fits a recognizable category like "startup analysis" or "grant writing")
- Likely to apply to other users with similar goals

A goal is NOT WORTHY if it is:
- A simple one-off question or lookup ("what is X?", "how do I spell...")
- Purely conversational or personal ("tell me a joke")
- Too vague to decompose ("help me with stuff")
- Too specific to generalise ("what did I eat yesterday?")

User Goal: {goal}

Return strict JSON only:
{{"worthy": true, "reason": "..."}}
""".strip()

# Template evolution: called async after execution when a LEARNED_SKILL template
# produces low-quality output (avg quality_score < 6). Improves the stored template
# without changing its name/domain. Never called on static (PREDEFINED_SKILL) templates.
TEMPLATE_EVOLUTION_PROMPT = """
A reusable workflow template was executed but produced low-quality output.
Improve it by refining task descriptions or adding one missing step.

Original Template (JSON):
{template}

Execution Summary (what was insufficient):
{execution_summary}

Rules:
- Keep the SAME name, domain, and trigger_keywords
- You may refine task descriptions for clarity
- You may add ONE new task (max) if a critical step was missing
- Update output_sections to match the (possibly new) task count
- DO NOT change the template structure or add new keys
- Return the full improved template as strict JSON only

""".strip()
