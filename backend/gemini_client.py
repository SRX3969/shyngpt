"""Async Gemini REST client for ShynGPT chat, streaming, multimodal attachments, and Notes Proof."""

from __future__ import annotations

import json
import os
import re
from typing import Any, AsyncIterator

import httpx

GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
MAX_DOC_CHARS_PER_ATTACHMENT = 45000

_HTTP_CLIENT: httpx.AsyncClient | None = None


def _get_http_client() -> httpx.AsyncClient:
    global _HTTP_CLIENT
    if _HTTP_CLIENT is None or _HTTP_CLIENT.is_closed:
        _HTTP_CLIENT = httpx.AsyncClient(
            timeout=httpx.Timeout(60.0, read=120.0),
            limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
        )
    return _HTTP_CLIENT


def _with_fast_thinking(target_model: str, config: dict[str, Any]) -> dict[str, Any]:
    """Disable unnecessary thinking overhead on 2.5 models for instant first-token latency."""
    if target_model.startswith("gemini-2.5"):
        return {**config, "thinkingConfig": {"thinkingBudget": 0}}
    return config

CHAT_STYLE_DIRECTIVES = {
    "simple": (
        "Respond clearly and naturally with well-structured Markdown (headings, lists, tables, and fenced code blocks with language tags when helpful). "
        "Use **bold formatting** strategically on key terms, core answers, and critical takeaways so the reader can scan the main points at a glance."
    ),
    "short": (
        "Keep the answer ultra-concise (2-4 crisp sentences or up to 3 brief bullets), leading immediately with the core answer and **bolding the key term(s)**."
    ),
    "exam": (
        "Format answers as crisp, structured revision bullet points with **bold key terms**, **formulas/rules**, and a **bolded high-yield takeaway**."
    ),
    "detailed": (
        "Write a comprehensive, well-organized long-form academic explanation using clear ### subheadings (Definition, Core Mechanism, Examples/Details, Summary Takeaways) "
        "and **bold key concepts** throughout so every section is scannable."
    ),
}

STUDY_STYLE_BLUEPRINTS = {
    "simple": (
        "Answer Type — SIMPLE EXPLANATION:\n"
        "- Explain clearly in plain, intuitive language so a student understands the 'why' and 'how'.\n"
        "- Use short paragraphs and a concrete example or analogy if one appears in the passages.\n"
        "- **Bold** the most important terms, mechanisms, and conclusions so key ideas stand out immediately."
    ),
    "short": (
        "Answer Type — CONCISE (2-MARK / SHORT ANSWER):\n"
        "- Write an exam-ready 2-mark answer: 1 crisp definition sentence followed by 2-3 ultra-short bullet points (around 50-90 words total).\n"
        "- **Bold** the core term(s) and key phrase in each bullet. Avoid fluff or lengthy background."
    ),
    "exam": (
        "Answer Type — EXAM REVISION BULLETS:\n"
        "- Organize into grouped bullet points with **bold key terms** at the start of each bullet and **bolded critical facts**.\n"
        "- Highlight definitions, rules, comparisons, or formulas mentioned in the passages.\n"
        "- End with a one-line `**Key takeaway:** ...` summary."
    ),
    "detailed": (
        "Answer Type — DETAILED (10-MARK / STRUCTURED LONG ANSWER):\n"
        "- Structure the answer cleanly with Markdown `###` subheadings appropriate to the question (for example: `### 1. Definition & Overview`, `### 2. Core Mechanism / Key Concepts`, `### 3. Steps, Formulas & Examples`, `### 4. Key Takeaways`).\n"
        "- **Bold** important terms, equations, and section conclusions for fast exam scanning.\n"
        "- Cover all relevant details present in the passages thoroughly without inventing external facts.\n"
        "- Use numbered steps, comparison tables, or sub-bullets where helpful for exam presentation."
    ),
}


class GeminiAPIError(Exception):
    """Error raised when Gemini API returns a non-2xx or invalid response."""

    def __init__(self, message: str, status_code: int = 500) -> None:
        super().__init__(message)
        self.status_code = status_code


def _resolve_target_model(model: str | None) -> str:
    return (model or os.getenv("GEMINI_MODEL") or "gemini-2.5-flash").strip()


def _build_chat_payload(
    *,
    messages: list[dict[str, Any]],
    style: str = "simple",
    custom_instructions: str = "",
) -> tuple[str, list[dict[str, Any]]]:
    style_directive = CHAT_STYLE_DIRECTIVES.get(style, CHAT_STYLE_DIRECTIVES["simple"])
    system_instruction = (
        "You are ShynGPT (powered by SHYN 2.5), a capable, accurate AI assistant. "
        "Be truthful and precise: never fabricate facts, statistics, URLs, code APIs, or document contents. "
        "If you are uncertain or missing context (e.g., unreadable files or real-time information you cannot verify), state clearly what you know and what cannot be verified. "
        "When the user attaches images, slides (PPTX), PDFs, or documents, analyze their actual contents accurately and cite slide or page numbers when available. "
        f"{style_directive}"
    )
    if custom_instructions.strip():
        system_instruction += f"\n\nUser custom instructions:\n{custom_instructions.strip()[:2000]}"

    contents: list[dict[str, Any]] = []
    for msg in messages:
        role = "model" if msg.get("role") == "assistant" else "user"
        parts: list[dict[str, Any]] = []

        for att in msg.get("attachments") or []:
            if not isinstance(att, dict):
                continue
            kind = att.get("kind")
            if kind == "image" and att.get("data") and att.get("mimeType"):
                b64_data = str(att["data"])
                if "," in b64_data and b64_data.startswith("data:"):
                    b64_data = b64_data.split(",", 1)[1]
                parts.append({
                    "inlineData": {
                        "mimeType": str(att["mimeType"]),
                        "data": b64_data,
                    }
                })
            elif kind == "document" and att.get("content"):
                name = str(att.get("name") or att.get("title") or "Attachment")
                meta = att.get("meta") if isinstance(att.get("meta"), dict) else {}
                meta_bits = []
                if meta.get("slides"):
                    meta_bits.append(f"{meta['slides']} slides")
                if meta.get("pages"):
                    meta_bits.append(f"{meta['pages']} pages")
                meta_label = f" ({', '.join(meta_bits)})" if meta_bits else ""
                doc_text = str(att["content"])[:MAX_DOC_CHARS_PER_ATTACHMENT]
                parts.append({
                    "text": f"[Attached document: {name}{meta_label}]\n\n{doc_text}"
                })

        text_content = str(msg.get("content") or "").strip()
        if text_content:
            parts.append({"text": text_content})
        elif parts:
            parts.append({"text": "Please analyze and summarize the attached file(s)."})

        if parts:
            contents.append({"role": role, "parts": parts})

    return system_instruction, contents


def _extract_parts_text(payload: dict[str, Any]) -> str:
    candidates = payload.get("candidates")
    if not isinstance(candidates, list) or not candidates:
        return ""
    first = candidates[0] if isinstance(candidates[0], dict) else {}
    parts = first.get("content", {}).get("parts", [])
    if not isinstance(parts, list):
        return ""
    return "".join(p.get("text", "") for p in parts if isinstance(p, dict))


async def _call_gemini(
    *,
    api_key: str,
    model: str | None,
    contents: list[dict[str, Any]],
    system_instruction: str | None = None,
    generation_config: dict[str, Any] | None = None,
) -> str:
    target_model = _resolve_target_model(model)
    url = f"{GEMINI_BASE}/{target_model}:generateContent"

    payload: dict[str, Any] = {"contents": contents}
    if system_instruction:
        payload["systemInstruction"] = {"parts": [{"text": system_instruction}]}
    if generation_config:
        payload["generationConfig"] = _with_fast_thinking(target_model, generation_config)

    try:
        client = _get_http_client()
        response = await client.post(url, params={"key": api_key}, json=payload)
    except httpx.TimeoutException as exc:
        raise GeminiAPIError("Gemini API request timed out. Please try again.", status_code=504) from exc
    except httpx.HTTPError as exc:
        raise GeminiAPIError(f"Could not reach Gemini API: {exc}", status_code=503) from exc

    data = response.json() if response.content else {}
    if response.status_code >= 400:
        err_msg = (
            data.get("error", {}).get("message")
            or f"Gemini API returned HTTP {response.status_code}"
        )
        raise GeminiAPIError(err_msg, status_code=response.status_code)

    text = _extract_parts_text(data).strip()
    if not text:
        block_reason = (data.get("promptFeedback") or {}).get("blockReason")
        if block_reason:
            raise GeminiAPIError(f"Gemini blocked this request ({block_reason}).", status_code=400)
        finish_reason = ((data.get("candidates") or [{}])[0] or {}).get("finishReason")
        if finish_reason and finish_reason not in ("STOP", "MAX_TOKENS"):
            raise GeminiAPIError(f"Gemini stopped early ({finish_reason}).", status_code=400)
    return text


def _parse_json_object(raw: str) -> dict[str, Any] | None:
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", raw)
        if not match:
            return None
        try:
            parsed = json.loads(match.group(0))
            return parsed if isinstance(parsed, dict) else None
        except json.JSONDecodeError:
            return None


async def verify_api_key(api_key: str) -> dict[str, Any]:
    """Verify a Gemini API key without spending generation tokens."""
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(GEMINI_BASE, params={"key": api_key, "pageSize": 5})
    except httpx.TimeoutException as exc:
        raise GeminiAPIError("Timed out while contacting Gemini API.", status_code=504) from exc
    except httpx.HTTPError as exc:
        raise GeminiAPIError(f"Could not reach Gemini API: {exc}", status_code=503) from exc

    data = response.json() if response.content else {}
    if response.status_code >= 400:
        err_msg = (
            data.get("error", {}).get("message")
            or f"Gemini API returned HTTP {response.status_code}"
        )
        raise GeminiAPIError(err_msg, status_code=response.status_code)

    models = [m.get("name", "").replace("models/", "") for m in data.get("models", [])]
    return {"valid": True, "modelsCount": len(models)}


async def run_general_chat(
    *,
    api_key: str,
    model: str | None,
    messages: list[dict[str, Any]],
    style: str = "simple",
    custom_instructions: str = "",
) -> str:
    """Run ShynGPT conversation mode with optional multimodal attachments."""
    system_instruction, contents = _build_chat_payload(
        messages=messages,
        style=style,
        custom_instructions=custom_instructions,
    )

    return await _call_gemini(
        api_key=api_key,
        model=model,
        system_instruction=system_instruction,
        contents=contents,
        generation_config={"temperature": 0.3, "maxOutputTokens": 4096},
    )


async def stream_general_chat(
    *,
    api_key: str,
    model: str | None,
    messages: list[dict[str, Any]],
    style: str = "simple",
    custom_instructions: str = "",
) -> AsyncIterator[str]:
    """Stream ShynGPT responses chunk-by-chunk from Gemini SSE endpoint."""
    target_model = _resolve_target_model(model)
    url = f"{GEMINI_BASE}/{target_model}:streamGenerateContent"
    system_instruction, contents = _build_chat_payload(
        messages=messages,
        style=style,
        custom_instructions=custom_instructions,
    )

    payload: dict[str, Any] = {
        "contents": contents,
        "systemInstruction": {"parts": [{"text": system_instruction}]},
        "generationConfig": _with_fast_thinking(
            target_model,
            {"temperature": 0.3, "maxOutputTokens": 4096},
        ),
    }

    try:
        client = _get_http_client()
        async with client.stream(
                "POST",
                url,
                params={"key": api_key, "alt": "sse"},
                json=payload,
            ) as response:
                if response.status_code >= 400:
                    raw_err = await response.aread()
                    try:
                        err_data = json.loads(raw_err.decode("utf-8", errors="replace"))
                        err_msg = err_data.get("error", {}).get("message")
                    except Exception:
                        err_msg = None
                    raise GeminiAPIError(
                        err_msg or f"Gemini API returned HTTP {response.status_code}",
                        status_code=response.status_code,
                    )

                async for line in response.aiter_lines():
                    if not line or not line.startswith("data:"):
                        continue
                    json_str = line[5:].strip()
                    if not json_str or json_str == "[DONE]":
                        continue
                    try:
                        chunk_data = json.loads(json_str)
                    except json.JSONDecodeError:
                        continue
                    block_reason = (chunk_data.get("promptFeedback") or {}).get("blockReason")
                    if block_reason:
                        raise GeminiAPIError(f"Gemini blocked this request ({block_reason}).", status_code=400)
                    delta = _extract_parts_text(chunk_data)
                    if delta:
                        yield delta
    except httpx.TimeoutException as exc:
        raise GeminiAPIError("Gemini streaming timed out. Please try again.", status_code=504) from exc
    except httpx.HTTPError as exc:
        raise GeminiAPIError(f"Could not reach Gemini API: {exc}", status_code=503) from exc


async def run_grounded_notes_qa(
    *,
    api_key: str,
    model: str | None,
    question: str,
    ranked_chunks: list[dict],
    history: list[dict[str, str]],
    style: str = "simple",
    is_broad: bool = False,
) -> dict[str, Any]:
    """Answer a student question strictly grounded in retrieved note passages."""
    passage_block = "\n\n---\n\n".join(
        f"[{c['id']}] ({c['heading']})\n{c['text']}" for c in ranked_chunks
    )
    style_guide = STUDY_STYLE_BLUEPRINTS.get(style, STUDY_STYLE_BLUEPRINTS["simple"])
    broad_guidance = (
        "\n- Note: The passages below sample sections/slides across the student's entire document. "
        "Synthesize across all relevant passages. If the student asked for summaries, key topics, or potential exam questions (e.g., 2-mark / 10-mark questions), "
        "derive every question, topic, and answer outline strictly from the passages and cite each supporting passage [n].\n"
        if is_broad
        else "\n"
    )

    system_instruction = (
        "You are ShynGPT's Study Mode engine.\n"
        "Your ONLY knowledge source is the numbered note passages provided below.\n"
        "Rules:\n"
        "1. Answer ONLY using facts explicitly stated in the numbered passages. Do NOT invent or import outside facts.\n"
        "2. Attach inline citation tags like [1] or [2] immediately after every claim or section they support, matching the exact passage numbers.\n"
        '3. If the passages do not contain enough information to answer the user question accurately, set "grounded": false and leave "answer": "".\n'
        f"4. Follow this exact formatting blueprint:\n{style_guide}"
        f"{broad_guidance}"
        "5. Return valid JSON matching:\n"
        '{\n  "grounded": boolean,\n  "answer": string,\n  "citations": [{ "id": number, "quote": string }],\n  "followUps": [string, string]\n}'
    )

    recent_history = "\n".join(
        f"{'Assistant' if m.get('role') == 'assistant' else 'Student'}: {m.get('content', '')}"
        for m in history[-4:]
    )
    history_prefix = f"Recent context:\n{recent_history}\n\n" if recent_history else ""
    user_prompt = f"{history_prefix}Uploaded note passages:\n\n{passage_block}\n\nStudent question: {question}"

    raw = await _call_gemini(
        api_key=api_key,
        model=model,
        system_instruction=system_instruction,
        contents=[{"role": "user", "parts": [{"text": user_prompt}]}],
        generation_config={
            "temperature": 0.1,
            "responseMimeType": "application/json",
            "maxOutputTokens": 4096,
        },
    )

    parsed = _parse_json_object(raw)
    if not parsed or not isinstance(parsed.get("grounded"), bool):
        raise GeminiAPIError("Could not parse structured citation response from SHYN 2.5.", status_code=502)

    valid_ids = {c["id"] for c in ranked_chunks}
    citations = []
    for item in parsed.get("citations") or []:
        if not isinstance(item, dict):
            continue
        try:
            cid = int(item.get("id"))
        except (TypeError, ValueError):
            continue
        if cid in valid_ids:
            citations.append({
                "id": cid,
                "quote": str(item.get("quote", ""))[:220],
            })

    answer = str(parsed.get("answer") or "").strip()
    follow_ups = [str(f) for f in (parsed.get("followUps") or [])[:3]]

    return {
        "grounded": bool(parsed["grounded"] and answer),
        "mode": "gemini",
        "answer": answer,
        "citations": citations,
        "followUps": follow_ups,
    }


async def generate_note_quiz(
    *,
    api_key: str,
    model: str | None,
    chunks: list[dict],
) -> list[dict[str, Any]]:
    """Generate 6 active-recall flashcards grounded across numbered note passages."""
    selected = chunks[:16]
    passage_block = "\n\n".join(
        f"[{c['id']}] ({c['heading']})\n{c['text']}" for c in selected
    )

    system_instruction = (
        "Create 6 concise active-recall study flashcards strictly from the numbered passages, covering diverse sections.\n"
        "Return valid JSON:\n"
        '{\n  "cards": [\n    { "passageId": number, "question": string, "hint": string, "answer": string }\n  ]\n}'
    )

    raw = await _call_gemini(
        api_key=api_key,
        model=model,
        system_instruction=system_instruction,
        contents=[{"role": "user", "parts": [{"text": passage_block}]}],
        generation_config={
            "temperature": 0.35,
            "responseMimeType": "application/json",
            "maxOutputTokens": 2400,
        },
    )

    parsed = _parse_json_object(raw) or {}
    valid_ids = {c["id"] for c in selected}
    fallback_id = selected[0]["id"] if selected else 1

    cards = []
    for card in parsed.get("cards") or []:
        if not isinstance(card, dict):
            continue
        q = str(card.get("question") or "").strip()
        a = str(card.get("answer") or "").strip()
        if not q or not a:
            continue
        raw_id = card.get("passageId")
        pid = int(raw_id) if isinstance(raw_id, int) and raw_id in valid_ids else fallback_id
        cards.append({
            "passageId": pid,
            "question": q,
            "hint": str(card.get("hint") or "").strip(),
            "answer": a,
        })
    return cards
