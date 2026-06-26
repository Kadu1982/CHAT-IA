import json
import os
import subprocess
import time
from asyncio import Lock, to_thread
from collections.abc import AsyncIterator
from typing import Any
from urllib.parse import urlparse

import httpx

from config import settings


class OllamaClient:
    def __init__(self, base_url: str | None = None) -> None:
        self.base_url = (base_url or settings.ollama_base_url).rstrip("/")
        self._tags_cache: dict[str, Any] | None = None
        self._tags_cached_at: float = 0.0
        self._tags_ttl_seconds = 15.0
        self._tags_lock = Lock()
        self._start_lock = Lock()

    def _is_local_ollama(self) -> bool:
        return self.base_url.startswith("http://127.0.0.1:") or self.base_url.startswith("http://localhost:")

    def _start_local_ollama(self) -> None:
        if not self._is_local_ollama():
            return

        commands = [
            ["systemctl", "start", "ollama"],
            ["systemctl", "--user", "start", "ollama"],
        ]
        for command in commands:
            try:
                result = subprocess.run(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
                if result.returncode == 0:
                    return
            except Exception:
                pass

        try:
            parsed = urlparse(self.base_url)
            ollama_host = parsed.netloc or "127.0.0.1:11434"
            subprocess.Popen(
                ["ollama", "serve"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                stdin=subprocess.DEVNULL,
                start_new_session=True,
                env={
                    **os.environ,
                    "HOME": "/usr/share/ollama",
                    "OLLAMA_HOST": ollama_host,
                    "OLLAMA_MODELS": "/usr/share/ollama/.ollama/models",
                },
            )
        except Exception:
            pass

    async def ensure_running(self) -> None:
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(f"{self.base_url}/api/tags")
                response.raise_for_status()
                return
        except Exception:
            pass

        async with self._start_lock:
            try:
                async with httpx.AsyncClient(timeout=5.0) as client:
                    response = await client.get(f"{self.base_url}/api/tags")
                    response.raise_for_status()
                    return
            except Exception:
                pass

            await to_thread(self._start_local_ollama)
            deadline = time.monotonic() + 30.0
            last_error: Exception | None = None
            while time.monotonic() < deadline:
                try:
                    async with httpx.AsyncClient(timeout=5.0) as client:
                        response = await client.get(f"{self.base_url}/api/tags")
                        response.raise_for_status()
                        self._tags_cache = response.json()
                        self._tags_cached_at = time.monotonic()
                        return
                except Exception as exc:
                    last_error = exc
                    await to_thread(time.sleep, 1)
            if last_error:
                raise last_error

    async def _get_tags(self) -> dict[str, Any]:
        now = time.monotonic()
        if self._tags_cache is not None and (now - self._tags_cached_at) < self._tags_ttl_seconds:
            return self._tags_cache

        async with self._tags_lock:
            now = time.monotonic()
            if self._tags_cache is not None and (now - self._tags_cached_at) < self._tags_ttl_seconds:
                return self._tags_cache

            try:
                async with httpx.AsyncClient(timeout=30.0) as client:
                    response = await client.get(f"{self.base_url}/api/tags")
                    response.raise_for_status()
            except Exception:
                await self.ensure_running()
                async with httpx.AsyncClient(timeout=30.0) as client:
                    response = await client.get(f"{self.base_url}/api/tags")
                    response.raise_for_status()
            data = response.json()
            self._tags_cache = data
            self._tags_cached_at = time.monotonic()
            return data

    async def health_check(self) -> dict[str, Any]:
        try:
            data = await self._get_tags()
            models = data.get("models", [])
            return {
                "reachable": True,
                "models_count": len(models),
                "detail": "ok",
            }
        except Exception as exc:
            return {
                "reachable": False,
                "models_count": 0,
                "detail": str(exc),
            }

    async def list_models(self) -> list[dict[str, Any]]:
        data = await self._get_tags()
        return data.get("models", [])

    async def preload_model(self, model: str, keep_alive: str = "30m") -> dict[str, Any]:
        await self.ensure_running()
        payload = {
            "model": model,
            "prompt": "",
            "stream": False,
            "keep_alive": keep_alive,
            "options": {"num_predict": 1},
        }
        async with httpx.AsyncClient(timeout=None) as client:
            response = await client.post(f"{self.base_url}/api/generate", json=payload)
            response.raise_for_status()
            return response.json()

    async def chat_stream(
        self,
        *,
        model: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        options: dict[str, Any] | None = None,
        think: bool | str | None = None,
    ) -> AsyncIterator[dict[str, Any]]:
        await self.ensure_running()
        payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "stream": True,
        }
        if tools:
            payload["tools"] = tools
        if options:
            payload["options"] = options
        if think is not None:
            payload["think"] = think

        async with httpx.AsyncClient(timeout=None) as client:
            async with client.stream("POST", f"{self.base_url}/api/chat", json=payload) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if not line.strip():
                        continue
                    yield json.loads(line)

    async def chat(
        self,
        *,
        model: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        options: dict[str, Any] | None = None,
        think: bool | str | None = None,
    ) -> dict[str, Any]:
        await self.ensure_running()
        payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "stream": False,
        }
        if tools:
            payload["tools"] = tools
        if options:
            payload["options"] = options
        if think is not None:
            payload["think"] = think

        async with httpx.AsyncClient(timeout=None) as client:
            response = await client.post(f"{self.base_url}/api/chat", json=payload)
            response.raise_for_status()
            return response.json()


ollama_client = OllamaClient()
