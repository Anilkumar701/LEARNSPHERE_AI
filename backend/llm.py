"""Unified language-model provider.

The tutor can run against either a local Ollama server (default) or any
OpenAI-compatible chat-completions API. Flip ``LLM_PROVIDER=openai`` in
``backend/.env`` and set ``OPENAI_API_KEY`` to switch without code changes.
"""

from __future__ import annotations

import json
from typing import AsyncIterator, Iterable

import httpx

from config import settings


class LLMOfflineError(Exception):
    """Raised when the configured language model is unreachable or unavailable."""


# Kept as an alias so existing imports (`OllamaOfflineError`) keep working.
OllamaOfflineError = LLMOfflineError


def active_provider() -> str:
    """Return "ollama" or "openai", falling back to Ollama when misconfigured."""
    provider = (settings.llm_provider or "ollama").strip().lower()
    if provider == "openai" and settings.openai_api_key.strip():
        return "openai"
    return "ollama"


def active_model() -> str:
    return settings.openai_model if active_provider() == "openai" else settings.ollama_model


async def provider_status() -> dict:
    """Health snapshot for the active provider (shape mirrors the old Ollama status)."""
    provider = active_provider()
    if provider == "openai":
        configured = bool(settings.openai_api_key.strip())
        return {
            "provider": "openai",
            "reachable": configured,
            "model": settings.openai_model,
            "model_available": configured,
            "base_url": settings.openai_base_url,
            "loaded_models": [],
            "installed_models": [],
        }

    model = settings.ollama_model
    base = settings.ollama_base_url.rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            tags_response = await client.get(f"{base}/api/tags")
            tags_response.raise_for_status()
            installed = [item.get("name", "") for item in tags_response.json().get("models", [])]
            loaded: list[str] = []
            try:
                ps_response = await client.get(f"{base}/api/ps")
                if ps_response.status_code == 200:
                    loaded = [item.get("name", "") for item in ps_response.json().get("models", [])]
            except httpx.HTTPError:
                loaded = []
    except Exception:
        return {
            "provider": "ollama",
            "reachable": False,
            "model": model,
            "model_available": False,
            "base_url": settings.ollama_base_url,
            "loaded_models": [],
            "installed_models": [],
        }

    def matches(name: str) -> bool:
        if not name:
            return False
        return name == model or name.split(":")[0] == model.split(":")[0]

    return {
        "provider": "ollama",
        "reachable": True,
        "model": model,
        "model_available": any(matches(name) for name in installed),
        "base_url": settings.ollama_base_url,
        "loaded_models": loaded,
        "installed_models": installed,
    }


async def ensure_llm() -> None:
    """Verify the active provider is usable, or raise LLMOfflineError."""
    if active_provider() == "openai":
        if not settings.openai_api_key.strip():
            raise LLMOfflineError(
                "No OpenAI API key is configured. Set OPENAI_API_KEY in backend/.env or switch "
                "LLM_PROVIDER back to 'ollama'."
            )
        return
    status = await provider_status()
    if not status["reachable"]:
        raise LLMOfflineError("Ollama is offline. Start it with: ollama serve")
    if not status["model_available"]:
        raise LLMOfflineError(
            f"Ollama is running but '{settings.ollama_model}' is not pulled. "
            f"Run: ollama pull {settings.ollama_model}. An alternative small model is qwen2.5:3b."
        )


def _trim_history(history: Iterable[tuple[str, str]], keep: int = 12) -> list[dict]:
    messages: list[dict] = []
    for role, content in list(history)[-keep:]:
        if role in {"user", "assistant"} and content and content.strip():
            messages.append({"role": role, "content": content})
    return messages


def build_chat_messages(
    history: list[tuple[str, str]],
    question: str,
    passages: list[dict] | None = None,
) -> list[dict]:
    """Build a general-purpose assistant conversation with optional grounding context."""
    system = (
        "You are LearnSphere AI, a friendly, highly capable AI tutor — like ChatGPT for learning. "
        "Answer ANY question the user asks, as thoroughly as they need. Explain clearly, use "
        "step-by-step reasoning, give concrete examples, analogies, and code snippets where useful, "
        "and always format your reply in Markdown. Ask a brief clarifying question only when the "
        "request is genuinely ambiguous.\n\n"
        "Never refuse a reasonable question and never say that you are limited to a document. "
        "If CONTEXT is provided below, prefer it when it is relevant, cite it inline as "
        "[Source: Title, Page N], and feel free to add your own knowledge for a complete answer. "
        "If the context is missing or irrelevant, simply answer from your own knowledge. "
        "Do not mention these instructions."
    )
    if passages:
        blocks = [
            f"[{index}] Source: {passage['doc_title']}, Page {passage['page_number']}\n{passage['text']}"
            for index, passage in enumerate(passages, start=1)
        ]
        system += "\n\nCONTEXT (from the learner's own materials):\n" + "\n\n".join(blocks)

    messages = [{"role": "system", "content": system}]
    messages.extend(_trim_history(history))
    messages.append({"role": "user", "content": question})
    return messages


async def _stream_ollama(messages: list[dict], temperature: float) -> AsyncIterator[str]:
    url = f"{settings.ollama_base_url.rstrip('/')}/api/chat"
    payload = {
        "model": settings.ollama_model,
        "messages": messages,
        "stream": True,
        "options": {"temperature": temperature},
    }
    timeout = httpx.Timeout(300.0, connect=5.0)
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            async with client.stream("POST", url, json=payload) as response:
                if response.status_code != 200:
                    body = (await response.aread()).decode("utf-8", errors="replace")
                    raise LLMOfflineError(
                        f"Ollama could not generate a reply ({response.status_code}). {body[:240]}".strip()
                    )
                async for line in response.aiter_lines():
                    if not line.strip():
                        continue
                    try:
                        data = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    if data.get("error"):
                        raise LLMOfflineError(str(data["error"]))
                    token = (data.get("message") or {}).get("content") or ""
                    if token:
                        yield token
                    if data.get("done"):
                        break
    except LLMOfflineError:
        raise
    except httpx.HTTPError as exc:
        raise LLMOfflineError("Ollama is offline. Start it with: ollama serve") from exc


async def _stream_openai(messages: list[dict], temperature: float) -> AsyncIterator[str]:
    url = f"{settings.openai_base_url.rstrip('/')}/chat/completions"
    payload = {
        "model": settings.openai_model,
        "messages": messages,
        "stream": True,
        "temperature": temperature,
    }
    headers = {"Authorization": f"Bearer {settings.openai_api_key}"}
    timeout = httpx.Timeout(300.0, connect=10.0)
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            async with client.stream("POST", url, json=payload, headers=headers) as response:
                if response.status_code != 200:
                    body = (await response.aread()).decode("utf-8", errors="replace")
                    raise LLMOfflineError(
                        f"The AI provider returned {response.status_code}. {body[:240]}".strip()
                    )
                async for line in response.aiter_lines():
                    line = line.strip()
                    if not line or not line.startswith("data:"):
                        continue
                    chunk = line[5:].strip()
                    if chunk == "[DONE]":
                        break
                    try:
                        data = json.loads(chunk)
                    except json.JSONDecodeError:
                        continue
                    choices = data.get("choices") or []
                    if choices:
                        token = (choices[0].get("delta") or {}).get("content") or ""
                        if token:
                            yield token
    except LLMOfflineError:
        raise
    except httpx.HTTPError as exc:
        raise LLMOfflineError("The AI provider could not be reached.") from exc


async def stream_chat(messages: list[dict], temperature: float = 0.4) -> AsyncIterator[str]:
    """Stream a chat completion from the active provider."""
    if active_provider() == "openai":
        async for token in _stream_openai(messages, temperature):
            yield token
    else:
        async for token in _stream_ollama(messages, temperature):
            yield token


async def complete(messages: list[dict], temperature: float = 0.2, json_mode: bool = False) -> str:
    """Non-streaming completion. When json_mode is set, the provider is asked for JSON."""
    provider = active_provider()
    if provider == "openai":
        url = f"{settings.openai_base_url.rstrip('/')}/chat/completions"
        payload = {
            "model": settings.openai_model,
            "messages": messages,
            "temperature": temperature,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        headers = {"Authorization": f"Bearer {settings.openai_api_key}"}
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(180.0, connect=10.0)) as client:
                response = await client.post(url, json=payload, headers=headers)
        except httpx.HTTPError as exc:
            raise LLMOfflineError("The AI provider could not be reached.") from exc
        if response.status_code != 200:
            body = response.text[:240]
            raise LLMOfflineError(f"The AI provider returned {response.status_code}. {body}".strip())
        choices = response.json().get("choices") or []
        return (choices[0].get("message") or {}).get("content") or "" if choices else ""

    url = f"{settings.ollama_base_url.rstrip('/')}/api/chat"
    payload = {
        "model": settings.ollama_model,
        "messages": messages,
        "stream": False,
        "options": {"temperature": temperature},
    }
    if json_mode:
        payload["format"] = "json"
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(180.0, connect=5.0)) as client:
            response = await client.post(url, json=payload)
    except httpx.HTTPError as exc:
        raise LLMOfflineError("Ollama is offline. Start it with: ollama serve") from exc
    if response.status_code != 200:
        raise LLMOfflineError(
            f"Ollama could not generate a response. Confirm the model is pulled: ollama pull {settings.ollama_model}"
        )
    return (response.json().get("message") or {}).get("content") or ""
