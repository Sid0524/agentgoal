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
