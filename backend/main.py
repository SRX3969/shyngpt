"""FastAPI entry point for ShynGPT chat, streaming, file/image/PPTX parsing, and Study Mode."""

from __future__ import annotations

import base64
import json
import os
import re
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Header, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

try:
    from backend.file_parser import SUPPORTED_IMAGE_MIMES, extract_document_text
    from backend.gemini_client import (
        GeminiAPIError,
        generate_note_quiz,
        run_general_chat,
        run_grounded_notes_qa,
        stream_general_chat,
        verify_api_key,
    )
    from backend.retrieval import (
        build_local_grounded_answer,
        build_local_quiz,
        chunk_note_content,
        is_referential_followup,
        sample_substantive_passages,
        select_study_passages,
    )
except ModuleNotFoundError:
    from file_parser import SUPPORTED_IMAGE_MIMES, extract_document_text
    from gemini_client import (
        GeminiAPIError,
        generate_note_quiz,
        run_general_chat,
        run_grounded_notes_qa,
        stream_general_chat,
        verify_api_key,
    )
    from retrieval import (
        build_local_grounded_answer,
        build_local_quiz,
        chunk_note_content,
        is_referential_followup,
        sample_substantive_passages,
        select_study_passages,
    )

ROOT_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT_DIR / "dist"
MAX_UPLOAD_BYTES = 12 * 1024 * 1024


def _load_env_file(filename: str) -> None:
    env_path = ROOT_DIR / filename
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


_load_env_file(".env.local")
_load_env_file(".env")

app = FastAPI(title="ShynGPT API", version="2.0.0")


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": exc.detail, "detail": exc.detail},
    )


class ChunkRequest(BaseModel):
    content: str


class ChatRequest(BaseModel):
    messages: list[dict[str, Any]]
    model: str | None = None
    style: str = "simple"
    customInstructions: str = ""


class NotesProofRequest(BaseModel):
    question: str
    content: str
    history: list[dict[str, str]] = []
    model: str | None = None
    style: str = "simple"
    allowGeneralFallback: bool = False


class QuizRequest(BaseModel):
    content: str
    model: str | None = None


def _read_env_value(key_name: str) -> str:
    env_val = os.getenv(key_name, "").strip()
    if env_val:
        return env_val
    for filename in (".env.local", ".env"):
        env_path = ROOT_DIR / filename
        if not env_path.exists():
            continue
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            if key.strip() == key_name:
                cleaned = val.strip().strip('"').strip("'")
                if cleaned:
                    return cleaned
    return ""


def _resolve_api_key(header_key: str | None) -> str:
    if header_key and header_key.strip():
        return header_key.strip()
    return _read_env_value("GEMINI_API_KEY")


def _resolve_model(model: str | None) -> str:
    if model and model.strip():
        return model.strip()
    return _read_env_value("GEMINI_MODEL") or "gemini-2.5-flash"


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {
        "ok": True,
        "backend": "python-fastapi",
        "hasServerKey": bool(_read_env_value("GEMINI_API_KEY")),
        "defaultModel": _read_env_value("GEMINI_MODEL") or "gemini-2.5-flash",
    }


@app.post("/api/test-key")
async def test_key(x_gemini_api_key: str | None = Header(default=None)) -> dict[str, Any]:
    api_key = _resolve_api_key(x_gemini_api_key)
    if not api_key:
        raise HTTPException(status_code=400, detail="Enter a Gemini API key to test.")
    try:
        return await verify_api_key(api_key)
    except GeminiAPIError as exc:
        status = 401 if exc.status_code in (401, 403) else exc.status_code
        raise HTTPException(status_code=status, detail=str(exc)) from exc


@app.post("/api/chunk")
async def chunk_notes(body: ChunkRequest) -> dict[str, Any]:
    if not body.content.strip():
        raise HTTPException(status_code=400, detail="Note content is required.")
    return {"chunks": chunk_note_content(body.content)}


async def _handle_file_upload(file: UploadFile) -> dict[str, Any]:
    raw_bytes = await file.read()
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="File exceeds 12 MB upload limit.")

    filename = file.filename or "uploaded.txt"
    ext = Path(filename).suffix.lower()
    title = re.sub(r"[-_]+", " ", Path(filename).stem).strip() or "Uploaded File"

    if ext in SUPPORTED_IMAGE_MIMES:
        encoded = base64.b64encode(raw_bytes).decode("ascii")
        return {
            "kind": "image",
            "title": title,
            "filename": filename,
            "mimeType": SUPPORTED_IMAGE_MIMES[ext],
            "data": encoded,
            "size": len(raw_bytes),
        }

    try:
        cleaned, meta = extract_document_text(filename, raw_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not read {ext or 'file'}: {exc}") from exc

    if not cleaned:
        raise HTTPException(status_code=400, detail="No readable text was found inside that file.")

    chunks = chunk_note_content(cleaned)
    return {
        "kind": "document",
        "title": title,
        "filename": filename,
        "content": cleaned,
        "chunks": chunks,
        "meta": meta,
        "size": len(raw_bytes),
    }


@app.post("/api/parse-file")
async def parse_file(file: UploadFile = File(...)) -> dict[str, Any]:
    return await _handle_file_upload(file)


@app.post("/api/upload")
async def upload_file(file: UploadFile = File(...)) -> dict[str, Any]:
    return await _handle_file_upload(file)


@app.post("/api/chat")
async def chat(
    body: ChatRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    api_key = _resolve_api_key(x_gemini_api_key)
    if not api_key:
        raise HTTPException(
            status_code=401,
            detail="Add your Gemini API key in Settings → Models & API (or .env.local) to chat.",
        )
    if not body.messages:
        raise HTTPException(status_code=400, detail="Messages list is required.")

    try:
        reply = await run_general_chat(
            api_key=api_key,
            model=_resolve_model(body.model),
            messages=body.messages,
            style=body.style,
            custom_instructions=body.customInstructions,
        )
        return {"reply": reply, "mode": "gemini"}
    except GeminiAPIError as exc:
        status = 401 if exc.status_code in (401, 403) else exc.status_code
        raise HTTPException(status_code=status, detail=str(exc)) from exc


@app.post("/api/chat/stream")
async def chat_stream(
    body: ChatRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> StreamingResponse:
    api_key = _resolve_api_key(x_gemini_api_key)
    if not api_key:
        raise HTTPException(
            status_code=401,
            detail="Add your Gemini API key in Settings → Models & API (or .env.local) to chat.",
        )
    if not body.messages:
        raise HTTPException(status_code=400, detail="Messages list is required.")

    target_model = _resolve_model(body.model)

    async def event_stream():
        try:
            async for delta in stream_general_chat(
                api_key=api_key,
                model=target_model,
                messages=body.messages,
                style=body.style,
                custom_instructions=body.customInstructions,
            ):
                yield f"data: {json.dumps({'delta': delta})}\n\n"
            yield f"data: {json.dumps({'done': True})}\n\n"
        except GeminiAPIError as exc:
            yield f"data: {json.dumps({'error': str(exc)})}\n\n"
        except Exception as exc:
            yield f"data: {json.dumps({'error': str(exc) or 'Streaming interrupted.'})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/notes-proof")
async def notes_proof(
    body: NotesProofRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    if not body.question.strip():
        raise HTTPException(status_code=400, detail="Question is required.")
    if not body.content.strip():
        raise HTTPException(status_code=400, detail="Select or upload a note first.")

    chunks = chunk_note_content(body.content)
    ranked_chunks, has_strong, is_broad = select_study_passages(
        body.question, chunks, top_k=8, broad_k=18
    )
    if not has_strong and not is_broad and is_referential_followup(body.question):
        prev_user = next(
            (m.get("content", "") for m in reversed(body.history) if m.get("role") == "user"),
            "",
        )
        if prev_user.strip():
            ranked_chunks, has_strong, is_broad = select_study_passages(
                f"{prev_user} {body.question}", chunks, top_k=8, broad_k=18
            )

    api_key = _resolve_api_key(x_gemini_api_key)

    try:
        if body.allowGeneralFallback:
            if not api_key:
                raise HTTPException(
                    status_code=401,
                    detail="Add a Gemini API key in Settings -> Models & API to use general AI outside your notes.",
                )
            answer = await run_general_chat(
                api_key=api_key,
                model=_resolve_model(body.model),
                messages=[{"role": "user", "content": body.question}],
                style=body.style,
            )
            return {
                "grounded": False,
                "ungroundedFallback": True,
                "mode": "gemini-general",
                "answerStyle": body.style,
                "answer": answer,
                "citations": [],
                "followUps": [],
                "retrieved": ranked_chunks,
            }

        if not has_strong or not ranked_chunks:
            return {
                "grounded": False,
                "mode": "gemini" if api_key else "local-fallback",
                "answerStyle": body.style,
                "answer": "",
                "citations": [],
                "followUps": [],
                "retrieved": ranked_chunks,
            }

        if not api_key:
            local_res = build_local_grounded_answer(
                body.question,
                ranked_chunks,
                has_strong,
                style=body.style,
                is_broad=is_broad,
            )
            return {**local_res, "answerStyle": body.style, "retrieved": ranked_chunks}

        gemini_res = await run_grounded_notes_qa(
            api_key=api_key,
            model=_resolve_model(body.model),
            question=body.question,
            ranked_chunks=ranked_chunks,
            history=body.history,
            style=body.style,
            is_broad=is_broad,
        )
        return {**gemini_res, "answerStyle": body.style, "retrieved": ranked_chunks}
    except GeminiAPIError as exc:
        status = 401 if exc.status_code in (401, 403) else exc.status_code
        raise HTTPException(status_code=status, detail=str(exc)) from exc


@app.post("/api/quiz")
async def quiz(
    body: QuizRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    if not body.content.strip():
        raise HTTPException(status_code=400, detail="Select or upload a note first.")

    chunks = chunk_note_content(body.content)
    sampled_chunks = sample_substantive_passages(chunks, max_passages=16)
    api_key = _resolve_api_key(x_gemini_api_key)

    if not api_key:
        return {"cards": build_local_quiz(chunks, count=6), "mode": "local-fallback"}

    try:
        cards = await generate_note_quiz(
            api_key=api_key,
            model=_resolve_model(body.model),
            chunks=sampled_chunks,
        )
        return {"cards": cards, "mode": "gemini"}
    except GeminiAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


if DIST_DIR.exists():
    assets_dir = DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str) -> FileResponse:
        target = DIST_DIR / full_path
        if full_path and target.is_file():
            return FileResponse(target)
        return FileResponse(DIST_DIR / "index.html")
