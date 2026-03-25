from __future__ import annotations

import asyncio
import json
import os
from contextlib import asynccontextmanager
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi import HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from agents.planner import GoalMindPlanner
from tools.llm_tool import LLMTool
from utils.db import init_db

load_dotenv()


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="GoalMind Agent API",
    version="1.0.0",
    description="Agentic AI that thinks, plans, executes, and traces reasoning steps.",
    lifespan=lifespan,
)

origins = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

planner = GoalMindPlanner()
llm = LLMTool()


class RunAgentRequest(BaseModel):
    goal: str = Field(..., min_length=5, description="High-level user goal")
    language_code: str | None = Field(None, description="Preferred answer language code (e.g. hi, ta, en)")
    language_name: str | None = Field(None, description="Preferred answer language name (e.g. Hindi, Tamil, English)")
    theme_id: str | None = Field(None, description="UI theme/personality id (corporate|hacker|startup)")


def _apply_language_instruction(goal: str, language_code: str | None, language_name: str | None) -> str:
    if not language_code and not language_name:
        return goal
    lang_label = language_name or language_code
    return (
        f"{goal}\n\n"
        f"IMPORTANT: Respond ONLY in {lang_label}"
        f"{f' ({language_code})' if language_code else ''}. "
        "Do not include any English unless the selected language is English."
    )


def _apply_theme_tone_instruction(goal: str, theme_id: str | None) -> str:
    if not theme_id:
        return goal

    tone = {
        "corporate": (
            "Write in a crisp, professional, executive tone. "
            "Be structured, objective, and decision-oriented."
        ),
        "hacker": (
            "Write in a hacker/terminal style: concise, technical, punchy. "
            "Use short sections and actionable bullets. Avoid fluff."
        ),
        "startup": (
            "Write in a startup pitch style: energetic, optimistic, bold. "
            "Still be specific and actionable, but keep it vibrant."
        ),
    }.get(theme_id)

    if not tone:
        return goal

    return f"{goal}\n\nSTYLE: {tone}"


class RunAgentResponse(BaseModel):
    run_id: str
    final_output: dict[str, Any]
    trace: list[dict[str, Any]]
    tasks: list[dict[str, Any]]


class ChatMessage(BaseModel):
    role: str = Field(..., description="system|user|assistant")
    content: str = Field(..., description="Message content")


class ChatWithReportRequest(BaseModel):
    report: dict[str, Any] = Field(..., description="Final report JSON from /run-agent")
    messages: list[ChatMessage] = Field(default_factory=list, description="Chat history so far")
    language_code: str | None = Field(None, description="Preferred answer language code (e.g. hi, ta, en)")
    language_name: str | None = Field(None, description="Preferred answer language name (e.g. Hindi, Tamil, English)")
    theme_id: str | None = Field(None, description="UI theme/personality id (corporate|hacker|startup)")


class ChatWithReportResponse(BaseModel):
    answer: str


@app.get("/")
async def root() -> dict[str, str]:
    return {
        "name": "GoalMind Agent API",
        "status": "running",
        "docs": "/docs",
        "health": "/health",
        "run_agent": "POST /run-agent",
    }


@app.get("/health")
async def health_check() -> dict[str, str]:
    provider = "deepseek"
    model = os.getenv("DEEPSEEK_MODEL", "deepseek-chat")

    return {
        "status": "ok",
        "llm_provider": provider,
        "llm_model": model,
        "fast_mode": os.getenv("FAST_MODE", "true"),
    }


@app.post("/run-agent", response_model=RunAgentResponse)
async def run_agent(payload: RunAgentRequest) -> dict[str, Any]:
    try:
        # Keep UI responsive when local models are slow.
        goal = _apply_language_instruction(payload.goal, payload.language_code, payload.language_name)
        goal = _apply_theme_tone_instruction(goal, payload.theme_id)
        result = await asyncio.wait_for(planner.run(goal), timeout=180)
        return result
    except TimeoutError as exc:
        raise HTTPException(
            status_code=504,
            detail="Agent timed out. Try a shorter goal or a faster DeepSeek model.",
        ) from exc


@app.post("/run-agent-stream")
async def run_agent_stream(payload: RunAgentRequest) -> StreamingResponse:
    queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()

    def publish_trace(event: dict[str, Any]) -> None:
        queue.put_nowait({"type": "trace", "data": event})

    async def execute_run() -> None:
        try:
            queue.put_nowait({"type": "status", "message": "started"})
            goal = _apply_language_instruction(payload.goal, payload.language_code, payload.language_name)
            goal = _apply_theme_tone_instruction(goal, payload.theme_id)
            result = await asyncio.wait_for(
                planner.run(goal, trace_listener=publish_trace),
                timeout=180,
            )
            queue.put_nowait({"type": "result", "data": result})
        except TimeoutError:
            queue.put_nowait(
                {
                    "type": "error",
                    "message": "Agent timed out. Try a shorter goal or a faster DeepSeek model.",
                }
            )
        except Exception as exc:
            queue.put_nowait({"type": "error", "message": str(exc) or "Agent execution failed"})
        finally:
            queue.put_nowait(None)

    asyncio.create_task(execute_run())

    async def event_stream():
        while True:
            item = await queue.get()
            if item is None:
                yield "event: done\ndata: {}\n\n"
                break
            yield f"data: {json.dumps(item, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
        },
    )


@app.post("/chat-with-report", response_model=ChatWithReportResponse)
async def chat_with_report(payload: ChatWithReportRequest) -> dict[str, str]:
    """
    Follow-up Q&A using the generated report as the ONLY context source.
    Calls DeepSeek directly (no tools / no agent graph).
    """
    # Build a single prompt for DeepSeek (this codebase's LLM wrapper is prompt-string based).
    report_json = json.dumps(payload.report or {}, ensure_ascii=False)
    history_lines: list[str] = []
    for m in payload.messages[-14:]:
        role = m.role.strip().lower()
        if role not in {"user", "assistant"}:
            continue
        history_lines.append(f"{role.upper()}: {m.content.strip()}")

    history_block = "\n".join(history_lines).strip()
    prompt = (
        "You are GoalMind's follow-up assistant.\n"
        "You MUST answer using the report context below.\n"
        "If the report does not contain enough information, say what is missing and ask 1 clarifying question.\n"
        "Do not mention that you are using a report; just answer normally.\n\n"
        f"REPORT_JSON:\n{report_json}\n\n"
        f"CHAT_HISTORY:\n{history_block if history_block else '(none)'}\n\n"
        "Now answer the user's latest question."
    )

    prompt = _apply_language_instruction(prompt, payload.language_code, payload.language_name)
    prompt = _apply_theme_tone_instruction(prompt, payload.theme_id)

    answer = await llm.complete(prompt, fallback="Sorry — I couldn't generate an answer right now.")
    return {"answer": answer}
