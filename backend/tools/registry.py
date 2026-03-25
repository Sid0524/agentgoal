from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from tools.llm_tool import LLMTool
from tools.python_tool import run_python_task
from tools.tavily_tool import tavily_search_async
from tools.web_search import search_web


@dataclass
class ToolRegistry:
    llm_tool: LLMTool

    def get_tool_map(self) -> dict[str, Callable[..., Any]]:
        return {
            "tavily_search": tavily_search_async,
            "web_search": search_web,
            "llm": self.llm_tool.complete,
            "python": run_python_task,
        }
