"""Passage chunking and hybrid BM25 + TF-IDF cosine retrieval for Study Mode."""

from __future__ import annotations

import math
import re
from collections import Counter

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "could", "did",
    "do", "does", "explain", "for", "from", "how", "i", "in", "into", "is",
    "it", "its", "me", "my", "of", "on", "or", "our", "please", "should",
    "tell", "that", "the", "their", "them", "then", "there", "these", "they",
    "this", "to", "us", "was", "we", "were", "what", "when", "where", "which",
    "who", "why", "will", "with", "would", "you", "your",
}

BROAD_QUERY_PATTERNS = (
    r"\bsummar(?:ize|y|ies)\b",
    r"\boverview\b",
    r"\brevision\b",
    r"\bcheat\s*sheet\b",
    r"\bkey\s+(?:points|takeaways|concepts|topics|formulas|definitions|terms|steps)\b",
    r"\bimportant\s+(?:questions|topics|concepts|points|formulas|definitions)\b",
    r"\b(?:\d+\s*-?\s*mark(?:er|s)?)\b",
    r"\bpotential\s+questions\b",
    r"\bexam\s+(?:questions|prep|answers|notes)\b",
    r"\bquestion\s*(?:bank|paper|set)\b",
    r"\b(?:generate|make|create|give|list)\b.*\bquestions?\b",
    r"\bflashcards?\b",
    r"\bquiz\b",
    r"\b(?:entire|whole|all)\s+(?:unit|deck|slides?|notes?|chapter|module|topics?|concepts?|sections?|pages?)\b",
    r"\bwhat\s+(?:does|is)\s+(?:this|the)\s+(?:note|pdf|ppt|pptx|deck|document|file)\s+(?:about|cover)\b",
    r"\bsyllabus\b",
    r"\bstudy\s+guide\b",
)

REFERENTIAL_FOLLOWUP_PATTERN = re.compile(
    r"\b(?:it|this|that|above|previous|same|elaborate|simplify|simpler|more\s+detail|example|reformat|convert|rewrite|expand|shorten)\b"
)


def tokenize(text: str) -> list[str]:
    """Tokenize text into lowercase content terms without stopwords."""
    cleaned = re.sub(r"[^a-z0-9\s-]", " ", (text or "").lower())
    return [tok for tok in cleaned.split() if len(tok) > 1 and tok not in STOPWORDS]


def is_broad_study_query(query: str) -> bool:
    """Detect whether a student query asks for unit-wide synthesis, summaries, or exam questions."""
    q = (query or "").lower().strip()
    return any(re.search(pat, q) for pat in BROAD_QUERY_PATTERNS)


def is_referential_followup(query: str) -> bool:
    """Detect short follow-up prompts that refer back to the previous student question."""
    q = (query or "").lower().strip()
    tokens = tokenize(q)
    return len(tokens) <= 5 and bool(REFERENTIAL_FOLLOWUP_PATTERN.search(q))


def sample_substantive_passages(chunks: list[dict], max_passages: int = 16) -> list[dict]:
    """Select an even, representative spread of substantive passages across a deck or document."""
    if not chunks:
        return []
    substantive = [c for c in chunks if len((c.get("text") or "").strip()) >= 60]
    pool = substantive if len(substantive) >= min(4, len(chunks)) else chunks
    if len(pool) <= max_passages:
        return pool

    step = (len(pool) - 1) / (max_passages - 1)
    indices = sorted({round(i * step) for i in range(max_passages)})
    return [pool[i] for i in indices]


def chunk_note_content(raw_text: str) -> list[dict]:
    """Split note text into numbered passages while preserving Markdown headings."""
    normalized = (raw_text or "").replace("\r\n", "\n").strip()
    if not normalized:
        return []

    raw_blocks: list[dict] = []
    current_heading = "General Notes"
    buffer: list[str] = []

    def flush() -> None:
        joined = "\n".join(buffer).strip()
        if joined:
            raw_blocks.append({"heading": current_heading, "text": joined})
        buffer.clear()

    for line in normalized.split("\n"):
        heading_match = re.match(r"^#{1,4}\s+(.+)$", line)
        if heading_match:
            flush()
            current_heading = heading_match[1].strip()
        elif line.strip() == "":
            flush()
        else:
            buffer.append(line)
    flush()

    merged: list[dict] = []
    for block in raw_blocks:
        if (
            merged
            and merged[-1]["heading"] == block["heading"]
            and len(merged[-1]["text"]) < 180
            and len(merged[-1]["text"]) + len(block["text"]) < 620
        ):
            merged[-1]["text"] += f"\n{block['text']}"
            continue

        if len(block["text"]) <= 650:
            merged.append(block)
        else:
            sentences = re.findall(r"[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$", block["text"]) or [block["text"]]
            chunk_buf = ""
            for sentence in sentences:
                if len(chunk_buf + sentence) > 620 and chunk_buf.strip():
                    merged.append({"heading": block["heading"], "text": chunk_buf.strip()})
                    chunk_buf = sentence
                else:
                    chunk_buf += sentence
            if chunk_buf.strip():
                merged.append({"heading": block["heading"], "text": chunk_buf.strip()})

    return [
        {"id": idx + 1, "heading": item["heading"], "text": item["text"]}
        for idx, item in enumerate(merged)
    ]


def rank_passages(query: str, chunks: list[dict], top_k: int = 8) -> tuple[list[dict], bool]:
    """Score chunks using BM25 + TF-IDF cosine similarity for transparent retrieval."""
    if not chunks:
        return [], False

    query_terms = tokenize(query)
    if not query_terms:
        return [], False

    docs = []
    df: Counter[str] = Counter()
    for chunk in chunks:
        body_terms = tokenize(chunk.get("text", ""))
        heading_terms = tokenize(chunk.get("heading", ""))
        all_terms = body_terms + heading_terms + heading_terms
        tf = Counter(all_terms)
        for term in tf:
            df[term] += 1
        docs.append({
            "chunk": chunk,
            "len": max(1, len(all_terms)),
            "tf": tf,
            "heading_set": set(heading_terms),
        })

    num_docs = len(docs)
    avg_len = sum(d["len"] for d in docs) / num_docs

    def idf(term: str) -> float:
        n = df.get(term, 0)
        return math.log(1.0 + (num_docs - n + 0.5) / (n + 0.5))

    unique_query = list(dict.fromkeys(query_terms))
    query_norm = math.sqrt(sum(idf(t) ** 2 for t in unique_query)) or 1.0
    k1 = 1.4
    b = 0.75

    scored: list[dict] = []
    for doc in docs:
        dl = doc["len"]
        tf = doc["tf"]
        doc_norm = math.sqrt(sum((count * idf(term)) ** 2 for term, count in tf.items())) or 1.0

        bm25 = 0.0
        dot = 0.0
        matched_terms: list[str] = []

        for q_term in unique_query:
            freq = tf.get(q_term, 0)
            if freq > 0:
                matched_terms.append(q_term)
                term_idf = idf(q_term)
                bm25 += term_idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * dl) / avg_len)))
                dot += term_idf * (freq * term_idf)

        if not matched_terms:
            continue

        cosine = dot / (query_norm * doc_norm)
        coverage = len(matched_terms) / len(unique_query)
        heading_bonus = 0.15 if any(t in doc["heading_set"] for t in unique_query) else 0.0
        combined = round(bm25 * 0.55 + cosine * 2.2 + coverage * 0.9 + heading_bonus, 3)

        scored.append({
            **doc["chunk"],
            "bm25Score": round(bm25, 3),
            "cosineScore": round(cosine, 3),
            "coverage": round(coverage, 2),
            "combinedScore": combined,
            "matchedTerms": matched_terms,
        })

    scored.sort(key=lambda item: item["combinedScore"], reverse=True)
    ranked = scored[:top_k]
    top = ranked[0] if ranked else None
    has_strong = bool(
        top and (top["coverage"] >= 0.34 or len(top["matchedTerms"]) >= 2 or top["combinedScore"] >= 0.9)
    )
    return ranked, has_strong


def select_study_passages(
    query: str,
    chunks: list[dict],
    top_k: int = 8,
    broad_k: int = 18,
) -> tuple[list[dict], bool, bool]:
    """Select passages for either targeted lookup or unit-wide exam prep/summarization."""
    ranked, has_strong = rank_passages(query, chunks, top_k=top_k)
    broad = is_broad_study_query(query)

    if not broad:
        return ranked, has_strong, False

    sampled = sample_substantive_passages(chunks, max_passages=broad_k)
    by_id: dict[int, dict] = {}

    for item in ranked[:6]:
        by_id[item["id"]] = item

    for chunk in sampled:
        if chunk["id"] not in by_id:
            by_id[chunk["id"]] = {
                **chunk,
                "bm25Score": 0.0,
                "cosineScore": 0.0,
                "coverage": 1.0,
                "combinedScore": 0.5,
                "matchedTerms": ["unit-overview"],
            }

    combined_passages = sorted(by_id.values(), key=lambda c: c["id"])[:broad_k]
    return combined_passages, bool(combined_passages), True


def _bold_matched_terms(snippet: str, matched_terms: list[str]) -> str:
    """Highlight matched query terms with Markdown bolding for fast scanning."""
    terms = sorted({t for t in matched_terms if t and t != "unit-overview" and len(t) >= 3}, key=len, reverse=True)
    if not terms:
        return snippet
    pattern = re.compile(r"\b(" + "|".join(re.escape(t) for t in terms[:8]) + r")\b", re.IGNORECASE)
    return pattern.sub(lambda m: f"**{m.group(0)}**", snippet)


def build_local_grounded_answer(
    question: str,
    ranked_chunks: list[dict],
    has_strong_evidence: bool,
    style: str = "simple",
    is_broad: bool = False,
) -> dict:
    """Synthesize an extractive grounded reply when no Gemini API key is configured."""
    if not has_strong_evidence or not ranked_chunks:
        return {
            "grounded": False,
            "mode": "local-fallback",
            "answer": "",
            "citations": [],
            "followUps": [],
        }

    limit = 6 if (is_broad or style == "detailed") else (2 if style == "short" else 4)
    top_passages = ranked_chunks[:limit]
    citations = []

    for passage in top_passages:
        clean = re.sub(r"\s+", " ", passage["text"]).strip()
        first_sentence = (re.match(r"^[^.!?]+[.!?]?", clean) or [clean])[0].strip()
        citations.append({"id": passage["id"], "quote": first_sentence[:180]})

    if style == "short":
        lines = []
        for passage in top_passages:
            clean = re.sub(r"\s+", " ", passage["text"]).strip()
            first_sentence = (re.match(r"^[^.!?]+[.!?]?", clean) or [clean])[0].strip()
            highlighted = _bold_matched_terms(first_sentence[:180], passage.get("matchedTerms") or [])
            lines.append(f"- **{passage['heading']}:** {highlighted} [{passage['id']}]")
        body = "**Concise note answer** (local extractive mode):\n\n" + "\n".join(lines)
    elif style == "detailed":
        sections = [f"### Detailed Answer from Your Notes\n*Local extractive mode for \"{question}\" — add a Gemini API key in Settings for full prose synthesis.*"]
        for idx, passage in enumerate(top_passages, start=1):
            clean = re.sub(r"\s+", " ", passage["text"]).strip()
            snippet = f"{clean[:380]}..." if len(clean) > 384 else clean
            highlighted = _bold_matched_terms(snippet, passage.get("matchedTerms") or [])
            sections.append(f"#### {idx}. {passage['heading']}\n{highlighted} [{passage['id']}]")
        body = "\n\n".join(sections)
    else:
        bullets = []
        for passage in top_passages:
            clean = re.sub(r"\s+", " ", passage["text"]).strip()
            snippet = f"{clean[:240]}..." if len(clean) > 244 else clean
            highlighted = _bold_matched_terms(snippet, passage.get("matchedTerms") or [])
            bullets.append(f"- **{passage['heading']}:** {highlighted} [{passage['id']}]")
        intro = (
            f'**Exam revision bullets from your notes** (local extractive mode for *"{question}"*):'
            if style == "exam"
            else "**Directly from your uploaded notes** (local extractive mode — add a Gemini API key in Settings for full synthesis):"
        )
        body = f"{intro}\n\n" + "\n".join(bullets)

    return {
        "grounded": True,
        "mode": "local-fallback",
        "answer": body,
        "citations": citations,
        "followUps": [
            f"Summarize {top_passages[0]['heading']} in simple terms",
            f"Write a 10-mark structured answer on {top_passages[0]['heading']}",
        ],
    }


def build_local_quiz(chunks: list[dict], count: int = 6) -> list[dict]:
    """Generate fallback active-recall flashcards evenly across substantive note chunks."""
    usable = sample_substantive_passages(chunks, max_passages=count)
    cards = []
    for chunk in usable:
        clean = re.sub(r"\s+", " ", chunk["text"]).strip()
        first_sentence = (re.match(r"^[^.!?]+[.!?]?", clean) or [clean])[0].strip()
        cards.append({
            "passageId": chunk["id"],
            "question": f'In "{chunk["heading"]}", what is the key concept covered in passage [{chunk["id"]}]?',
            "hint": f"Matched section: {chunk['heading']}",
            "answer": first_sentence,
        })
    return cards
