# ShynGPT Architecture & Design Plan

## Overview
ShynGPT combines a crisp ChatGPT-style workspace with **Notes Proof**—a dedicated split-pane study workspace where students upload lecture notes (`.md`, `.txt`, `.pdf`), ask questions, verify every claim against highlighted source passages (`[1]`, `[2]`), inspect hybrid retrieval scores, generate flashcards, and pin Q&As for revision.

## Tech Stack
- **Frontend:** React + TypeScript + Vite (`src/`)
- **Backend:** Python 3.12 + FastAPI + Uvicorn (`backend/`) inside an isolated `.venv`
  - `backend/main.py`: REST API (`/api/health`, `/api/parse-file`, `/api/chunk`, `/api/chat`, `/api/notes-proof`, `/api/quiz`) + static `dist/` serving
  - `backend/retrieval.py`: Heading-aware passage chunker, BM25 + TF-IDF cosine hybrid scorer, and local extractive fallback
  - `backend/gemini_client.py`: Async `httpx` client for Gemini free-tier models with structured JSON citation grounding

## Information Architecture & Views
1. **Chat Mode (`chat`)**: Centered ChatGPT thread layout with starter prompts, markdown/code formatting with copy buttons, and bottom composer pill.
2. **Notes Proof Mode (`notes-proof`)**:
   - **Left Pane (Source Reader)**: Note switcher, `.md`/`.txt`/`.pdf` (`pypdf`) upload + paste notes, in-note search, numbered passages, clickable citation jump/highlight, and optional **Retrieval Inspector** showing BM25 + TF-IDF cosine chunk scores.
   - **Right Pane (Study Q&A & Quiz)**: Answer style switcher (`Simple`, `Exam bullets`), inline citation badges (`[1]`, `[2]`), strict **"Not found in your uploaded notes"** abstention state with optional general-knowledge fallback, **Flashcards**, and **Save for review**.
3. **Saved Review (`saved`)**: Filtered review cards of pinned Q&As paired with their cited note passages.
4. **Settings (`<dialog>`)**: Free Gemini API key setup and model selector (`gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.0-flash`).

## Design System
Strictly follows the extracted ChatGPT design tokens in `src/styles/tokens.css`:
- Palette: `#FFFFFF` (background), `#EDEDED` (surfaces), `#CDCDCD` / `#AFAFAF` (borders/muted), `#0D0D0D` (primary ink), `#63A8F8` (accent), `#B4B4B4` (metadata label).
- Typography: `-apple-system-body` system stack (`12px`, `14px`, `16px`, `18px`, `24px`; weights `400`, `500`, `600`).
- Spacing: `4px` base grid; Radii: `4px`, `6px`, `8px`, `9999px`; Elevation: flat `1px` borders, zero decorative shadows.
- Motion: `0.15s cubic-bezier(0.4, 0, 0.2, 1)` on `opacity` and `color`.
