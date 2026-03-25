from __future__ import annotations

import os
from typing import Any

import httpx

from utils.json_utils import extract_json


class LLMTool:
    def __init__(self) -> None:
        # Hard-lock provider to DeepSeek for consistent demo behavior.
        self.provider = "deepseek"
        self.openai_api_key = os.getenv("OPENAI_API_KEY", "").strip()
        self.openai_model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
        self.deepseek_api_key = os.getenv("DEEPSEEK_API_KEY", "").strip()
        self.deepseek_base_url = os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com/v1").rstrip("/")
        self.deepseek_model = os.getenv("DEEPSEEK_MODEL", "deepseek-chat")
        self.ollama_base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
        self.ollama_model = os.getenv("OLLAMA_MODEL", "llama3.2")

    async def _complete_with_ollama(self, prompt: str, fallback: str) -> str:
        try:
            async with httpx.AsyncClient(timeout=90) as client:
                response = await client.post(
                    f"{self.ollama_base_url}/api/chat",
                    json={
                        "model": self.ollama_model,
                        "messages": [{"role": "user", "content": prompt}],
                        "stream": False,
                        "options": {"temperature": 0.2},
                    },
                )
                response.raise_for_status()
                data = response.json()
                return str(data.get("message", {}).get("content", "")).strip() or fallback
        except Exception:
            return fallback

    async def _complete_with_openai(self, prompt: str, fallback: str) -> str:
        if not self.openai_api_key:
            return fallback

        try:
            from langchain_openai import ChatOpenAI

            llm = ChatOpenAI(api_key=self.openai_api_key, model=self.openai_model, temperature=0.2)
            response = await llm.ainvoke(prompt)
            return str(response.content)
        except Exception:
            return fallback

    async def _complete_with_deepseek(self, prompt: str, fallback: str) -> str:
        if not self.deepseek_api_key:
            return fallback

        try:
            async with httpx.AsyncClient(timeout=90) as client:
                response = await client.post(
                    f"{self.deepseek_base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {self.deepseek_api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": self.deepseek_model,
                        "messages": [{"role": "user", "content": prompt}],
                        "temperature": 0.2,
                    },
                )
                response.raise_for_status()
                data = response.json()
                choices = data.get("choices", [])
                if not choices:
                    return fallback
                return str(choices[0].get("message", {}).get("content", "")).strip() or fallback
        except Exception:
            return fallback

    async def complete(self, prompt: str, fallback: str) -> str:
        return await self._complete_with_deepseek(prompt, fallback)

    async def complete_json(self, prompt: str, fallback: Any) -> Any:
        text = await self.complete(prompt, fallback=str(fallback))
        return extract_json(text, fallback=fallback)
