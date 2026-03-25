# GoalMind — Integration Guide

> **For collaborators integrating this version into another project.**
> This document covers every file, feature, design decision, and integration point.
> Feed this file to Cursor alongside the zip and it will have full context.

---

## 1. What This Version Adds

This version of GoalMind is built on top of a standard FastAPI + React agentic scaffold and adds:

| Feature | Description |
|---|---|
| **Four-Tier Decomposition** | Keyword → Semantic → LLM-Generate → Raw-LLM fallback |
| **Adaptive Skill System** | Templates are learned, stored, and reused via ChromaDB + SQLite |
| **Worthiness Gate** | LLM classifier prevents storing templates for one-off questions |
| **Template Evolution** | Async post-execution improvement for low-quality templates |
| **Execution Labels** | PREDEFINED_SKILL / LEARNED_SKILL / EXPLORATORY (replaces "template"/"adaptive"/"llm") |
| **Constraint Extraction** | Heuristic budget/geography/team_size detection injected into execution |
| **Richer Trace** | Every trace event carries tier, similarity_score, decomposition_type |
| **3 Static Templates** | startup_analyzer, launch_planner, proposal_evaluator |
| **9 LLM Prompts** | Full prompt library for all agent phases |
| **Multi-Language** | 60+ language support end-to-end (input → output → TTS) |
| **Themes** | corporate / hacker / startup tone injection |
| **Voice I/O** | Browser Web Speech API for input + synthesis for output |
| **D3 Brain Visualizer** | Real-time animated DAG of task execution |
| **Chat with Report** | Follow-up Q&A using generated report as context |
| **SSE Streaming** | Server-Sent Events for live trace updates |

---

## 2. Full Directory Tree

```
GoalMind-Agentic-AI/
├── INTEGRATION_GUIDE.md          ← this file
├── backend/
│   ├── main.py                   ← FastAPI app, 3 endpoints, CORS, language/theme injection
│   ├── requirements.txt          ← Python deps (includes chromadb)
│   ├── .env                      ← API keys (DeepSeek, Tavily, CORS)
│   ├── goalmind.db               ← SQLite (auto-created on first run)
│   ├── chroma_db/                ← ChromaDB vector store (auto-created on first run)
│   ├── agents/
│   │   ├── __init__.py
│   │   ├── planner.py            ← LangGraph 4-node orchestrator
│   │   ├── decomposer.py         ← Four-tier decomposition entry point
│   │   ├── executor.py           ← Task execution + tool selection + constraint injection
│   │   ├── template_matcher.py   ← Tier 1: keyword scoring against static templates
│   │   └── templates/
│   │       ├── __init__.py       ← Exports ALL_TEMPLATES list
│   │       ├── startup_template.py    ← PREDEFINED startup_analyzer (5 tasks)
│   │       ├── launch_template.py     ← PREDEFINED launch_planner (4 tasks)
│   │       ├── proposal_template.py   ← PREDEFINED proposal_evaluator (4 tasks)
│   │       ├── template_manager.py    ← Tier 2+3: semantic search + LLM generation + evolution
│   │       └── vector_store.py        ← ChromaDB wrapper (isolated)
│   ├── memory/
│   │   ├── __init__.py
│   │   └── state.py              ← TaskItem, TraceEvent, AgentRunState dataclasses
│   ├── tools/
│   │   ├── __init__.py
│   │   ├── llm_tool.py           ← LLM interface (DeepSeek primary, OpenAI/Ollama fallback)
│   │   ├── tavily_tool.py        ← Tavily web search with cache + retry
│   │   ├── python_tool.py        ← Numeric stat analysis tool
│   │   ├── registry.py           ← Tool name → callable mapping
│   │   └── web_search.py         ← Generic search (Tavily → DuckDuckGo fallback)
│   └── utils/
│       ├── __init__.py
│       ├── db.py                 ← SQLite schema, init, CRUD helpers
│       ├── json_utils.py         ← Robust JSON extraction from LLM text
│       └── prompts.py            ← All 9 LLM prompt templates
└── frontend/
    ├── index.html
    ├── package.json              ← React 18, D3 7, Vite, Tailwind
    ├── vite.config.js
    ├── tailwind.config.js
    └── src/
        ├── main.jsx              ← React entry point
        ├── App.jsx               ← Root: ThemeProvider + TranslationProvider
        ├── index.css             ← Global styles + theme CSS vars
        ├── pages/
        │   └── Home.jsx          ← Main dashboard (state, streaming, layout)
        ├── components/
        │   ├── GoalInput.jsx          ← Text + voice input + language selector
        │   ├── OutputPanel.jsx        ← Structured report display + TTS + PDF export
        │   ├── TracePanel.jsx         ← Chronological execution timeline
        │   ├── ChatWithReport.jsx     ← Post-execution Q&A with voice support
        │   ├── AgentBrainVisualizer.tsx ← Canvas-based animated DAG (TypeScript)
        │   ├── ThemeSwitcher.jsx      ← Toggle corporate/hacker/startup
        │   ├── GlobalLanguageSelector.jsx
        │   ├── LanguageSelector.jsx
        │   └── GoogleTranslateWidget.jsx
        ├── context/
        │   ├── ThemeContext.jsx       ← Theme state + localStorage
        │   └── TranslationContext.jsx ← Language state + RTL + Google Translate
        ├── hooks/
        │   ├── useSpeechRecognition.js ← Browser Web Speech API wrapper
        │   └── useTextToSpeech.js      ← Browser Speech Synthesis wrapper
        └── lib/
            ├── api.js            ← Backend API client (runAgent, runAgentStream, chatWithReport)
            └── languages.js      ← 60+ language configs + speech locale mapping
```

---

## 3. Architecture Diagram

```
USER
 │  goal + language + theme
 ▼
┌────────────────────────────────────────────┐
│  Frontend (React + Vite + Tailwind)         │
│  GoalInput → POST /run-agent-stream         │
│  ◀── SSE trace events ──                    │
│  AgentBrainVisualizer (D3 canvas)           │
│  OutputPanel + ChatWithReport               │
└────────────────────┬───────────────────────┘
                     │ HTTP / SSE
                     ▼
┌────────────────────────────────────────────┐
│  FastAPI (main.py)                          │
│  Language injection → goal modifier         │
│  Theme injection → tone modifier            │
│  GoalMindPlanner.run(goal, trace_listener)  │
└────────────────────┬───────────────────────┘
                     │
                     ▼
┌────────────────────────────────────────────┐
│  LangGraph Pipeline (planner.py)            │
│                                             │
│  1. interpret_goal   (LLM)                  │
│       └─ normalized_goal, domain, criteria  │
│                                             │
│  2. decompose_tasks  (decomposer.py)         │
│       ├─ TIER 1: keyword match  ~0ms        │
│       ├─ TIER 2: ChromaDB search ~10ms      │
│       ├─ [GATE]: worthiness LLM  ~1s        │
│       ├─ TIER 3: LLM generate+store ~3s     │
│       └─ FALLBACK: LLM task list  ~2s       │
│                                             │
│  3. execute_plan     (executor.py)           │
│       ├─ parallel asyncio.gather()           │
│       ├─ tool selection (heuristic)          │
│       ├─ constraint injection                │
│       └─ optional self-reflection            │
│                                             │
│  4. generate_output  (LLM synthesis)         │
│       ├─ template sections if available      │
│       └─ async evolve_template() if quality<6│
└────────────────────┬───────────────────────┘
                     │
          ┌──────────┴──────────┐
          ▼                     ▼
┌──────────────┐      ┌──────────────────────┐
│  SQLite      │      │  External APIs        │
│  goalmind.db │      │  DeepSeek LLM         │
│  - runs      │      │  Tavily Search        │
│  - tasks     │      │  (DuckDuckGo fallback)│
│  - logs      │      └──────────────────────┘
│  - learned_  │
│    templates │      ┌──────────────────────┐
└──────────────┘      │  ChromaDB (local)     │
                      │  chroma_db/ directory │
                      │  template embeddings  │
                      └──────────────────────┘
```

---

## 4. Backend: File-by-File

### `main.py`

Entry point. Creates FastAPI app, wires up lifespan (calls `init_db()`), defines 3 endpoints.

```python
# Key endpoints:
POST /run-agent          # synchronous, returns full result (180s timeout)
POST /run-agent-stream   # SSE streaming (190s timeout), sends trace events live
POST /chat-with-report   # follow-up Q&A using report as context

# Helper functions:
_apply_language_instruction(goal, language_code, language_name) -> str
_apply_theme_tone_instruction(goal, theme_id) -> str
```

**Request/Response shapes:**
```python
# RunAgentRequest
{ "goal": str, "language_code": str|None, "language_name": str|None, "theme_id": str|None }

# RunAgentResponse
{ "run_id": str, "final_output": dict, "trace": list[dict], "tasks": list[dict] }

# Streaming events (SSE)
# Each line: data: {"type": "trace"|"result"|"error", ...}

# ChatWithReportRequest
{ "report": dict, "messages": [{"role": str, "content": str}],
  "language_code": str|None, "language_name": str|None, "theme_id": str|None }
```

---

### `agents/planner.py`

LangGraph StateGraph with 4 nodes. The `run()` method is the public API called by `main.py`.

```python
class GoalMindPlanner:
    async def run(goal, trace_listener) -> dict  # main entry

# Graph nodes (executed in sequence):
interpret_goal()    → normalizes goal, sets run_state.normalized_goal + domain
decompose_tasks()   → calls decompose_goal(), logs tier/similarity in trace
execute_plan()      → parallel task execution via asyncio.gather()
generate_output()   → LLM synthesis with template sections, fires evolution if quality<6

# Helper functions (module level):
_decomp_type_to_tier(decomp_type: str) -> str  # maps label to TIER_1/TIER_2/3/EXPLORATORY
_avg_quality(results: dict) -> float           # average quality score across tasks
```

**What `final_output` looks like:**
```json
{
  "summary": "...",
  "sections": {
    "Market Analysis": "...",
    "Competitors": ["..."],
    "SWOT": {"strengths": [], "weaknesses": [], "opportunities": [], "threats": []},
    "Revenue Model": "...",
    "Recommendation": "..."
  },
  "decomposition": {
    "type": "PREDEFINED_SKILL",
    "tier": "TIER_1",
    "template": "startup_analyzer",
    "similarity_score": 1.0
  }
}
```

---

### `agents/decomposer.py`

The core routing logic. Returns a 5-tuple from `decompose_goal()`.

```python
async def decompose_goal(
    llm_tool: LLMTool,
    normalized_goal: str,
) -> tuple[list[TaskItem], str, str | None, list[str], float]:
    # Returns:
    # [0] tasks              — list of TaskItem
    # [1] decomposition_type — "PREDEFINED_SKILL" | "LEARNED_SKILL" | "EXPLORATORY"
    # [2] template_name      — "startup_analyzer" | None
    # [3] output_sections    — ["Market Analysis", ...] | []
    # [4] similarity_score   — 1.0 | 0-1 float | 0.0
```

**Decision tree:**
```
find_template(goal)          # TIER 1: keyword match, ~0ms
  HIT → return PREDEFINED_SKILL, similarity=1.0
  MISS ↓
mgr.ensure_seeded()          # one-time seed of static templates to ChromaDB
mgr.retrieve_template(goal)  # TIER 2: cosine distance ≤ 0.25 (similarity ≥ 0.75)
  HIT → return LEARNED_SKILL, similarity=actual_score
  MISS ↓
mgr.is_template_worthy(goal) # GATE: LLM classifier
  NOT WORTHY → skip to FALLBACK
  WORTHY ↓
mgr.generate_and_store(goal) # TIER 3: generate template, store in ChromaDB+SQLite
  SUCCESS → return LEARNED_SKILL, similarity=0.0
  FAIL ↓
LLM raw task list            # FALLBACK: one-off, nothing stored
  → return EXPLORATORY, similarity=0.0
```

---

### `agents/executor.py`

Executes a single `TaskItem`. Called by `planner.execute_plan()` via `asyncio.gather()`.

```python
class TaskExecutor:
    async def select_tool(task) -> tuple[str, str]   # (tool_name, reason)
    async def execute_task(state, task) -> dict        # full result dict

# Module-level helper:
def _extract_constraints(goal: str) -> dict[str, str]
# Detects: budget (low/high), geography (india/us/uk/...), team_size (solo/small)
# Injected as "Constraints to respect: {...}" into LLM task prompts
```

**Tool selection heuristics:**
- keywords "market", "competitor", "research", "trend" → `tavily_search`
- keywords "revenue", "price", "cost", "economics", "calculate" → `python`
- keywords "swot", "recommendation", "roadmap", "strategy" → `llm`
- default → `llm`

**execute_task() return shape:**
```python
{
    "task_id": int,
    "task": str,
    "agent": str,          # research|strategy|finance|writer
    "depends_on": list,
    "tool": str,
    "raw_output": Any,
    "quality": {"quality_score": int, "issues": list, "refined_output": Any},
    "refined_output": Any,
}
```

---

### `agents/template_matcher.py`

Tier 1 only. Pure string operations, no I/O.

```python
def find_template(goal: str) -> dict | None
# Tokenises goal, scores keyword overlap against ALL_TEMPLATES
# Returns highest-scoring template dict (≥1 hit required), or None
```

---

### `agents/templates/__init__.py`

```python
from agents.templates.startup_template import STARTUP_ANALYZER_TEMPLATE
from agents.templates.launch_template import LAUNCH_PLANNER_TEMPLATE
from agents.templates.proposal_template import PROPOSAL_EVALUATOR_TEMPLATE

ALL_TEMPLATES = [STARTUP_ANALYZER_TEMPLATE, LAUNCH_PLANNER_TEMPLATE, PROPOSAL_EVALUATOR_TEMPLATE]
```

---

### Static Template Schema (all 3 templates follow this exactly)

```python
{
    "name": str,                    # snake_case identifier
    "domain": str,                  # short domain label
    "trigger_keywords": list[str],  # words that trigger Tier 1 match
    "tasks": [
        {
            "id": int,
            "task": str,            # action-oriented description
            "depends_on": list[int],
            "agent": str,           # research|strategy|finance|writer
            "tool_hint": str,       # tavily_search|llm
        }
    ],
    "tools_required": list[str],
    "output_sections": list[str],   # must match task count
}
```

**startup_analyzer** — 5 tasks, keywords: startup, saas, app, idea, business, fintech, analyze...
**launch_planner** — 4 tasks, keywords: launch, gtm, campaign, marketing, channel...
**proposal_evaluator** — 4 tasks, keywords: proposal, evaluate, investment, fund, bid...

---

### `agents/templates/template_manager.py`

The adaptive memory layer. Use `get_template_manager()` singleton — never instantiate directly.

```python
class TemplateManager:
    SIMILARITY_THRESHOLD = 0.25  # cosine distance (= ~0.75 similarity)

    def ensure_seeded() -> None
    # Seeds ALL_TEMPLATES into ChromaDB + SQLite on first call. Idempotent.

    def retrieve_template(goal) -> tuple[dict | None, float]
    # Returns (template, similarity_score). (None, 0.0) on miss.

    async def is_template_worthy(llm_tool, goal) -> bool
    # LLM classifier. Fails open (returns True) to prefer generating over skipping.

    async def generate_and_store(llm_tool, goal) -> dict | None
    # Uses TEMPLATE_GENERATION_PROMPT, validates schema, stores in both stores.

    async def evolve_template(llm_tool, template_name, execution_summary) -> None
    # Fire-and-forget. Never mutates static (source="static") templates.

def get_template_manager() -> TemplateManager  # module-level singleton
```

---

### `agents/templates/vector_store.py`

All `chromadb` imports isolated here. Never import chromadb elsewhere.

```python
class TemplateVectorStore:
    COLLECTION_NAME = "goalmind_templates"
    # Persists to: <backend_root>/chroma_db/
    # Embedding model: all-MiniLM-L6-v2 (ONNX, ~30MB, no API key)
    # Distance metric: cosine (0=identical, ~0.3 very similar, ~1.0 unrelated)

    def upsert(template_name, domain, text) -> None   # idempotent
    def query(goal, n_results=1) -> list[dict]        # [{name, domain, distance}]
    def count() -> int
```

---

### `memory/state.py`

All dataclasses. No I/O. Passed through the LangGraph pipeline.

```python
@dataclass
class TaskItem:
    id: int
    task: str
    depends_on: list[int]
    agent: str  # research|strategy|finance|writer

@dataclass
class TraceEvent:
    timestamp: str          # ISO UTC
    phase: str              # goal_intake|task_decomposition|tool_selection|tool_call|execution|final_output
    task_id: int | None
    task: str | None
    agent: str | None
    tool: str | None
    message: str
    raw_output: Any
    refined_output: Any
    decomposition_type: str | None   # PREDEFINED_SKILL|LEARNED_SKILL|EXPLORATORY
    tier: str | None                 # TIER_1|TIER_2/3|EXPLORATORY
    similarity_score: float | None   # 0–1, only set for Tier 2 hits

@dataclass
class AgentRunState:
    run_id: str
    original_goal: str
    normalized_goal: str
    success_criteria: list[str]
    domain: str
    tasks: list[TaskItem]
    results: dict[int, dict]
    completed_tasks: set[int]
    trace: list[TraceEvent]
    final_output: dict
    trace_listener: Callable | None  # fires on every add_trace() call (used for SSE)
    decomposition_type: str          # default: "EXPLORATORY"
    template_name: str | None
    output_sections: list[str]
    similarity_score: float          # default: 0.0

    def add_trace(*, phase, message, tier=None, similarity_score=None, ...) -> None
    def ready_tasks() -> list[TaskItem]   # returns tasks with all deps satisfied
    def as_trace_dicts() -> list[dict]
```

---

### `tools/llm_tool.py`

```python
class LLMTool:
    async def complete(prompt, fallback="") -> str
    async def complete_json(prompt, fallback=None) -> Any
    # Primary: DeepSeek (DEEPSEEK_API_KEY, DEEPSEEK_BASE_URL, DEEPSEEK_MODEL)
    # Fallback 1: OpenAI (OPENAI_API_KEY)
    # Fallback 2: Ollama (OLLAMA_BASE_URL)
    # Temperature: 0.2, Timeout: 90s
```

---

### `tools/tavily_tool.py`

```python
async def tavily_search_async(query, llm_summarize=None, max_results=5) -> dict
# Returns: {query, summary, sources, results, cache_hit}
# In-memory cache keyed by (query, max_results)
# 1 retry with 0.4s backoff
# Falls back to DuckDuckGo if TAVILY_API_KEY not set
```

---

### `utils/db.py`

```python
init_db()                                              # creates all 4 tables
upsert_learned_template(name, domain, source, template) -> None
get_learned_template(name) -> dict | None
insert_run(run_id, goal, normalized_goal)
insert_task(run_id, task_id, task_text, agent, depends_on, raw_output, refined_output)
insert_log(run_id, phase, task_id, tool, message, payload)
update_run_output(run_id, final_output)
```

---

### `utils/prompts.py`

All 9 prompts (all return strict JSON):

| Constant | Used by | Returns |
|---|---|---|
| `GOAL_INTERPRET_PROMPT` | planner.interpret_goal | `{normalized_goal, success_criteria, domain}` |
| `TASK_DECOMPOSITION_PROMPT` | decomposer FALLBACK | `[{id, task, depends_on, agent}]` |
| `TOOL_SELECTION_PROMPT` | (defined, not currently called) | `{tool, reason}` |
| `SELF_REFLECTION_PROMPT` | executor (if ENABLE_REFLECTION=true) | `{quality_score, issues, refined_output}` |
| `FINAL_OUTPUT_PROMPT` | planner.generate_output (no template) | `{summary, sections}` |
| `FINAL_OUTPUT_PROMPT_WITH_SECTIONS` | planner.generate_output (with template) | `{summary, sections}` |
| `TEMPLATE_GENERATION_PROMPT` | template_manager.generate_and_store | full template schema |
| `TEMPLATE_WORTHINESS_PROMPT` | template_manager.is_template_worthy | `{worthy: bool, reason}` |
| `TEMPLATE_EVOLUTION_PROMPT` | template_manager.evolve_template | improved template schema |

---

## 5. Database Schema

### SQLite (`goalmind.db`)

```sql
CREATE TABLE runs (
    id TEXT PRIMARY KEY,
    goal TEXT NOT NULL,
    normalized_goal TEXT,
    final_output_json TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id TEXT NOT NULL REFERENCES runs(id),
    task_id INTEGER NOT NULL,
    task_text TEXT NOT NULL,
    agent TEXT,
    depends_on_json TEXT,
    raw_output TEXT,
    refined_output TEXT
);

CREATE TABLE logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id TEXT NOT NULL REFERENCES runs(id),
    phase TEXT,
    task_id INTEGER,
    tool TEXT,
    message TEXT,
    payload_json TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE learned_templates (
    name TEXT PRIMARY KEY,           -- join key with ChromaDB
    domain TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'llm',  -- 'static' | 'llm'
    template_json TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
```

### ChromaDB (`chroma_db/`)

- Collection: `goalmind_templates`
- Distance metric: cosine
- ID: template `name` (same as SQLite primary key)
- Document: `"<name>. <domain>. Keywords: <kws>. Tasks: <tasks>."`
- Metadata: `{"domain": str}`
- Embedding model: all-MiniLM-L6-v2 (ONNX, auto-downloaded ~30MB)

---

## 6. API Endpoints

### `POST /run-agent`
```json
// Request
{"goal": "Analyze my AI food startup", "language_code": "en", "language_name": "English", "theme_id": "startup"}

// Response
{
  "run_id": "uuid",
  "final_output": {"summary": "...", "sections": {...}, "decomposition": {...}},
  "trace": [{"timestamp": "...", "phase": "...", "tool": "...", "message": "...", "tier": "...", "similarity_score": null, ...}],
  "tasks": [{"id": 1, "task": "...", "depends_on": [], "agent": "research"}]
}
```

### `POST /run-agent-stream`
Same request body. Returns `text/event-stream`. Each event:
```
data: {"type": "trace", "phase": "tool_call", "tool": "tavily_search", "message": "...", ...}
data: {"type": "result", "run_id": "...", "final_output": {...}, "trace": [...], "tasks": [...]}
data: {"type": "error", "message": "..."}
```

### `POST /chat-with-report`
```json
// Request
{
  "report": {<final_output object>},
  "messages": [{"role": "user", "content": "What if budget is 50K?"}],
  "language_code": "en",
  "language_name": "English",
  "theme_id": "corporate"
}
// Response
{"answer": "With a $50K budget, focus on..."}
```

---

## 7. Environment Variables

```env
# Required
DEEPSEEK_API_KEY=sk-...           # Primary LLM
DEEPSEEK_BASE_URL=https://api.deepseek.com/v1
DEEPSEEK_MODEL=deepseek-chat
TAVILY_API_KEY=tvly-...           # Web search (falls back to DuckDuckGo if missing)

# Optional
LLM_PROVIDER=deepseek             # deepseek | openai | ollama
FAST_MODE=false
OPENAI_API_KEY=sk-...             # Fallback LLM
OLLAMA_BASE_URL=http://localhost:11434  # Local LLM fallback
ENABLE_REFLECTION=false           # Set true to enable self-reflection quality scoring
CORS_ORIGINS=http://localhost:5173  # Comma-separated allowed origins
```

---

## 8. Frontend: File-by-File

### `src/pages/Home.jsx`
Main dashboard. Manages all state. Calls `runAgentStream()` and distributes events to child components. Handles language + theme + TTS auto-speak.

### `src/components/GoalInput.jsx`
Textarea + voice input (Web Speech API) + language selector. Emits `onSubmit(goal, language)`.

### `src/components/OutputPanel.jsx`
Renders `final_output`. Recursively handles string/array/object sections. Export PDF via `window.print()`. TTS button for summary+recommendation.

### `src/components/TracePanel.jsx`
Renders trace events as vertical timeline. Color-coded badges for phase/tool/agent/tier.

### `src/components/ChatWithReport.jsx`
Full chat UI using `chatWithReport()` API. Suggested prompts, voice input/output, message history (last 14 kept).

### `src/components/AgentBrainVisualizer.tsx` (TypeScript)
Canvas-based animated DAG. Reads `tasks[]` and `trace[]` props. Nodes: goal → tasks → tools. State colors: pending/running/done/failed. Particle burst on completion. 60fps via `requestAnimationFrame`.

### `src/lib/api.js`
```js
runAgent(goal, {language, themeId})               // sync
runAgentStream(goal, {onEvent, language, themeId}) // SSE, calls onEvent per event
chatWithReport({report, messages, question, language, themeId})
```
API base: `VITE_API_BASE` env var or `http://localhost:8001`.

### `src/lib/languages.js`
```js
SUPPORTED_LANGUAGES  // 60+ [{code, name, native}]
getSpeechLangCode(code)  // "hi" → "hi-IN"
getDefaultLanguage()     // from navigator.language
```

### `src/context/ThemeContext.jsx`
Provides `useTheme()`. Sets `document.documentElement.dataset.theme`. Persisted in localStorage.

### `src/context/TranslationContext.jsx`
Provides `useLanguage()`. Sets RTL dir for Arabic/Hebrew/Urdu. Triggers Google Translate widget.

### `src/hooks/useSpeechRecognition.js`
Wraps browser `SpeechRecognition`. Returns `{start, stop, transcript, status, error}`. Language-aware.

### `src/hooks/useTextToSpeech.js`
Wraps browser `speechSynthesis`. Returns `{speak(text, langCode), stop, isSpeaking}`. Picks locale-matching voice.

---

## 9. Dependencies

### Backend (`requirements.txt`)
```
fastapi>=0.115.0          # Web framework
uvicorn[standard]>=0.30.6 # ASGI server
pydantic>=2.10.0          # Data validation
langgraph>=0.2.39         # State machine orchestration
langchain-openai>=0.2.2   # OpenAI/DeepSeek LLM client
httpx>=0.27.2             # Async HTTP (LLM + Tavily calls)
requests>=2.32.3          # Sync HTTP (DuckDuckGo fallback)
python-dotenv>=1.0.1      # .env loading
chromadb>=0.5.0           # Vector store for semantic template search
```

### Frontend (`package.json`)
```json
{
  "react": "^18.3.1",
  "react-dom": "^18.3.1",
  "d3": "^7.9.0",
  "vite": "^5.4.8",
  "@vitejs/plugin-react": "^4.3.2",
  "tailwindcss": "^3.4.13",
  "@types/d3": "^7.4.3"
}
```

---

## 10. Integration Instructions for Cursor

When integrating this version into another project, do the following:

### Step 1: Add new backend files (copy as-is)
- `agents/templates/template_manager.py`
- `agents/templates/vector_store.py`
- `agents/templates/startup_template.py`
- `agents/templates/launch_template.py`
- `agents/templates/proposal_template.py`
- `agents/templates/__init__.py`
- `agents/template_matcher.py`

### Step 2: Replace these files entirely
- `agents/decomposer.py` — now returns a 5-tuple, has 4-tier logic
- `utils/prompts.py` — has 9 prompts (the other version likely has fewer)

### Step 3: Merge these files carefully
- `agents/planner.py` — add `_decomp_type_to_tier()`, `_avg_quality()` helpers; update `decompose_tasks()` to unpack 5-tuple and log tier+similarity; update `generate_output()` to attach `decomposition` metadata and fire evolution
- `agents/executor.py` — add `_extract_constraints()` module function; inject constraint_note into LLM prompt in `execute_task()`
- `memory/state.py` — add fields to `TraceEvent` (tier, similarity_score) and `AgentRunState` (similarity_score, decomposition_type renamed to EXPLORATORY default); update `add_trace()` signature
- `utils/db.py` — add `learned_templates` DDL to `init_db()`, add `upsert_learned_template()` and `get_learned_template()` helpers
- `main.py` — should already work; ensure `init_db()` is called in lifespan

### Step 4: Add dependency
```
chromadb>=0.5.0
```
to `requirements.txt` and run `pip install -r requirements.txt`.
On first run, ChromaDB downloads a ~30MB ONNX embedding model.

### Step 5: Database migration
If the other version already has a `goalmind.db`, the `init_db()` call will add the `learned_templates` table automatically (`CREATE TABLE IF NOT EXISTS`). No data loss.

### Step 6: Frontend
The frontend changes are minimal — the new `decomposition` field in `final_output` and `tier`/`similarity_score` in trace events are additive. The OutputPanel already handles unknown section keys. No breaking changes.

### What NOT to overwrite
- The other version's additional tools (keep their tools, add yours to registry.py)
- The other version's additional components (the frontend is additive)
- Any auth or user management they've added

---

## 11. Example Execution Flows

### Flow 1 — PREDEFINED_SKILL (Tier 1, fastest)
```
Input: "Analyze my AI food startup idea"

1. find_template() → startup_analyzer (keywords: "startup", "analyze" match)
2. decomposition_type = "PREDEFINED_SKILL", similarity = 1.0, tier = "TIER_1"
3. Tasks loaded from template (no LLM, no ChromaDB)
4. Task 1+2 run in parallel (tavily_search)
5. Task 3+4 run in parallel after 1+2 (llm)
6. Task 5 runs after 3+4 (llm)
7. Output: {summary, sections: {Market Analysis, Competitors, SWOT, Revenue Model, Recommendation}}
8. final_output.decomposition: {type: "PREDEFINED_SKILL", tier: "TIER_1", template: "startup_analyzer", similarity_score: 1.0}
```

### Flow 2 — LEARNED_SKILL via Tier 2 (semantic match)
```
Input: "Review a grant proposal for a health NGO"
(assuming "grant_writer" template was previously generated and stored)

1. find_template() → None (no keyword match)
2. ensure_seeded() (no-op after first run)
3. retrieve_template() → grant_writer (cosine distance=0.21, similarity=0.79)
4. decomposition_type = "LEARNED_SKILL", similarity = 0.79, tier = "TIER_2/3"
5. Tasks from stored template run
6. final_output.decomposition: {type: "LEARNED_SKILL", tier: "TIER_2/3", template: "grant_writer", similarity_score: 0.79}
```

### Flow 3 — LEARNED_SKILL via Tier 3 (first time domain seen)
```
Input: "Help me draft a freelance contract"

1. find_template() → None
2. retrieve_template() → None (distance=0.68 > 0.25)
3. is_template_worthy() → {worthy: true} (multi-step, domain-specific)
4. generate_and_store() → generates "legal_contract_drafter" template
5. Template stored in ChromaDB + SQLite (source="llm")
6. Tasks from new template run
7. decomposition_type = "LEARNED_SKILL", similarity = 0.0, tier = "TIER_2/3"
8. Next time this goal or similar is run → Tier 2 will find it
```

### Flow 4 — EXPLORATORY (one-off, nothing stored)
```
Input: "What is the capital of France?"

1. find_template() → None
2. retrieve_template() → None
3. is_template_worthy() → {worthy: false, reason: "simple factual lookup"}
4. LLM generates raw task list (TASK_DECOMPOSITION_PROMPT)
5. Tasks run with EXPLORATORY label
6. No template stored
7. decomposition_type = "EXPLORATORY", similarity = 0.0, tier = "EXPLORATORY"
```

---

## 12. Running the Project

```bash
# Backend
cd backend
py -3.12 -m venv .venv
.venv\Scripts\activate       # Windows
pip install -r requirements.txt
uvicorn main:app --reload --port 8001

# Frontend (separate terminal)
cd frontend
npm install
npm run dev
# → http://localhost:5173
```

**First run notes:**
- `chroma_db/` folder created automatically
- `goalmind.db` created automatically
- ChromaDB downloads ONNX model (~30MB) on first request — normal, one-time

---

*End of Integration Guide*
