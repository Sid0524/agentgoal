# GoalMind - Agentic AI That Thinks, Plans & Delivers

GoalMind is a production-style full-stack autonomous agent system that:

- Accepts high-level natural language goals
- Decomposes goals into executable tasks with dependencies
- Dynamically selects tools per task
- Executes tasks in parallel when possible
- Runs self-reflection on each output
- Produces structured final output (human + JSON)
- Displays complete agent execution trace in a dashboard

## Tech Stack

- Backend: FastAPI + LangGraph + SQLite
- Frontend: React (Vite) + Tailwind CSS
- Tools: Web Search, LLM Tool, Python Tool

## Project Structure

```text
backend/
  main.py
  requirements.txt
  .env.example
  agents/
    planner.py
    executor.py
    decomposer.py
  tools/
    web_search.py
    llm_tool.py
    python_tool.py
    registry.py
  memory/
    state.py
  utils/
    prompts.py
    db.py
    json_utils.py

frontend/
  package.json
  vite.config.js
  tailwind.config.js
  postcss.config.js
  index.html
  src/
    App.jsx
    main.jsx
    index.css
    lib/
      api.js
    components/
      GoalInput.jsx
      OutputPanel.jsx
      TracePanel.jsx
    pages/
      Home.jsx
```

## Backend Setup

1. Open terminal and go to backend:

```bash
cd backend
```

2. Create and activate virtual environment:

```bash
python -m venv .venv
# Windows PowerShell
.\.venv\Scripts\Activate.ps1
```

3. Install dependencies:

```bash
pip install -r requirements.txt
```

4. Configure environment:

```bash
copy .env.example .env
```

Optional keys:
- `OLLAMA_BASE_URL` and `OLLAMA_MODEL` for local Ollama (default mode)
- `OPENAI_API_KEY` only if you switch `LLM_PROVIDER=openai`
- `TAVILY_API_KEY` for richer web search

Without keys, GoalMind still runs using robust fallbacks.

Default LLM mode is local Ollama (`LLM_PROVIDER=ollama`).

5. Run API server:

```bash
uvicorn main:app --reload --port 8000
```

## Frontend Setup

1. Open another terminal and go to frontend:

```bash
cd frontend
```

2. Install dependencies:

```bash
npm install
```

3. Run dev server:

```bash
npm run dev
```

Frontend default URL: `http://localhost:5173`
Backend default URL: `http://localhost:8000`

## API Design

### POST /run-agent

Request:

```json
{
  "goal": "Analyze my startup idea"
}
```

Response:

```json
{
  "run_id": "uuid",
  "final_output": {
    "summary": "...",
    "sections": {
      "Market Analysis": "...",
      "Competitors": ["..."],
      "SWOT": {
        "strengths": [],
        "weaknesses": [],
        "opportunities": [],
        "threats": []
      },
      "Revenue Model": "...",
      "Recommendation": "..."
    }
  },
  "tasks": [
    {
      "id": 1,
      "task": "Market analysis",
      "depends_on": [],
      "agent": "research"
    }
  ],
  "trace": [
    {
      "timestamp": "...",
      "phase": "execution",
      "task_id": 1,
      "task": "...",
      "agent": "research",
      "tool": "web_search",
      "message": "Task executed and reflected",
      "raw_output": "...",
      "refined_output": "..."
    }
  ]
}
```

## Demo Test Case

Use this goal in the UI:

`Validate my AI startup idea`

Expected structured sections:
- Market Analysis
- Competitors
- SWOT
- Revenue Model
- Recommendation

## Advanced Features Included

- Multi-agent simulation via task agent roles (`research`, `finance`, `strategy`, `writer`)
- Parallel task execution for dependency-free tasks using `asyncio.gather`
- Full execution timeline for transparency and debugging
- PDF export via browser print flow
- SQLite persistence for runs, tasks, and logs

## Notes

- SQLite database file is generated at `backend/goalmind.db`
- If external APIs are unavailable, fallback logic keeps the demo functional.

# GoalMind-Agentic-AI