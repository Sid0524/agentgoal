from __future__ import annotations

import os
from typing import Any

import httpx


async def search_web(query: str, max_results: int = 5) -> list[dict[str, Any]]:
    tavily_key = os.getenv("TAVILY_API_KEY", "").strip()

    if tavily_key:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.post(
                "https://api.tavily.com/search",
                json={
                    "api_key": tavily_key,
                    "query": query,
                    "max_results": max_results,
                },
            )
            response.raise_for_status()
            data = response.json()
            results = data.get("results", [])
            return [
                {
                    "title": item.get("title", ""),
                    "url": item.get("url", ""),
                    "snippet": item.get("content", ""),
                }
                for item in results
            ]

    # Fallback to DuckDuckGo instant answer API (lightweight, no key)
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.get(
            "https://api.duckduckgo.com/",
            params={"q": query, "format": "json", "no_html": 1},
        )
        response.raise_for_status()
        data = response.json()

    related = data.get("RelatedTopics", [])
    results: list[dict[str, Any]] = []
    for item in related:
        if "Text" in item and "FirstURL" in item:
            results.append(
                {
                    "title": item["Text"][:80],
                    "url": item["FirstURL"],
                    "snippet": item["Text"],
                }
            )
        if len(results) >= max_results:
            break

    if not results and data.get("AbstractText"):
        results.append(
            {
                "title": data.get("Heading", "Summary"),
                "url": data.get("AbstractURL", ""),
                "snippet": data.get("AbstractText", ""),
            }
        )

    return results
