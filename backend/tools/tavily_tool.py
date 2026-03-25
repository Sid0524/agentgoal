from __future__ import annotations

import asyncio
import os
from collections.abc import Awaitable, Callable
from typing import Any

import httpx
import requests

# Simple in-memory cache to avoid repeated paid API calls for identical queries.
_TAVILY_CACHE: dict[tuple[str, int], dict[str, Any]] = {}


def _build_fallback(query: str, reason: str) -> dict[str, Any]:
    return {
        "query": query,
        "summary": f"Tavily search unavailable: {reason}",
        "sources": [],
        "results": [],
    }


def _preview_content(results: list[dict[str, Any]]) -> str:
    if not results:
        return "No search results returned."
    top = results[:3]
    return " ".join(item.get("content", "")[:160] for item in top).strip() or "Results fetched."


async def tavily_search_async(
    query: str,
    llm_summarize: Callable[[str, str], Awaitable[str]] | None = None,
    max_results: int = 5,
) -> dict[str, Any]:
    key = (query.strip().lower(), max_results)
    if key in _TAVILY_CACHE:
        cached = _TAVILY_CACHE[key]
        return {
            **cached,
            "cache_hit": True,
        }

    api_key = os.getenv("TAVILY_API_KEY", "").strip()
    if not api_key:
        return _build_fallback(query, "TAVILY_API_KEY is missing")

    payload = {
        "api_key": api_key,
        "query": query,
        "search_depth": "basic" if max_results <= 3 else "advanced",
        "max_results": max_results,
    }

    data: dict[str, Any] | None = None
    error_message = "unknown error"

    # Retry once on failures.
    for attempt in range(2):
        try:
            async with httpx.AsyncClient(timeout=10 if max_results <= 3 else 25) as client:
                response = await client.post("https://api.tavily.com/search", json=payload)
                response.raise_for_status()
                data = response.json()
                break
        except Exception as exc:
            error_message = str(exc)
            if attempt == 0:
                await asyncio.sleep(0.4)

    if data is None:
        return _build_fallback(query, error_message)

    results = [
        {
            "title": item.get("title", ""),
            "url": item.get("url", ""),
            "content": item.get("content", ""),
        }
        for item in data.get("results", [])[:max_results]
    ]

    preview = _preview_content(results)

    if llm_summarize is not None:
        summary = await llm_summarize(
            (
                "Summarize the web findings in 5 to 7 crisp bullets with clear actionable insights.\n"
                "Focus on market signals, competitors, and risks where relevant.\n"
                f"Query: {query}\n"
                f"Findings: {preview}"
            ),
            fallback=preview,
        )
    else:
        summary = preview

    tool_output = {
        "query": query,
        "summary": summary,
        "sources": [item.get("url", "") for item in results if item.get("url")],
        "results": results,
        "cache_hit": False,
    }
    _TAVILY_CACHE[key] = tool_output
    return tool_output


def tavily_search_sync(query: str) -> dict[str, Any]:
    """Synchronous Tavily helper with required signature compatibility."""
    key = (query.strip().lower(), 5)
    if key in _TAVILY_CACHE:
        cached = _TAVILY_CACHE[key]
        return {
            **cached,
            "cache_hit": True,
        }

    api_key = os.getenv("TAVILY_API_KEY", "").strip()
    if not api_key:
        return _build_fallback(query, "TAVILY_API_KEY is missing")

    payload = {
        "api_key": api_key,
        "query": query,
        "search_depth": "advanced",
        "max_results": 5,
    }

    data: dict[str, Any] | None = None
    error_message = "unknown error"
    for _ in range(2):
        try:
            response = requests.post("https://api.tavily.com/search", json=payload, timeout=25)
            response.raise_for_status()
            data = response.json()
            break
        except Exception as exc:
            error_message = str(exc)

    if data is None:
        return _build_fallback(query, error_message)

    results = [
        {
            "title": item.get("title", ""),
            "url": item.get("url", ""),
            "content": item.get("content", ""),
        }
        for item in data.get("results", [])[:5]
    ]
    preview = _preview_content(results)
    tool_output = {
        "query": query,
        "summary": preview,
        "sources": [item.get("url", "") for item in results if item.get("url")],
        "results": results,
        "cache_hit": False,
    }
    _TAVILY_CACHE[key] = tool_output
    return tool_output


def tavily_search(query: str) -> dict[str, Any]:
    """Requested public function signature."""
    return tavily_search_sync(query)
