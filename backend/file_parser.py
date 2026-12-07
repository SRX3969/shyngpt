"""Extract structured text and slide/page markers from PDF, PPTX, DOCX, MD, and TXT files."""

from __future__ import annotations

import io
import posixpath
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

from pypdf import PdfReader

SUPPORTED_TEXT_EXTS = {".txt", ".md", ".markdown", ".csv", ".json", ".py", ".js", ".ts", ".tsx", ".html", ".css"}
SUPPORTED_IMAGE_MIMES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
}


def _resolve_notes_path(archive: zipfile.ZipFile, slide_path: str, slide_idx: int) -> str | None:
    """Resolve the speaker notes XML path for a slide via its .rels file, with index fallback."""
    slide_name = Path(slide_path).name
    rels_path = f"ppt/slides/_rels/{slide_name}.rels"
    names = set(archive.namelist())
    if rels_path in names:
        try:
            rels_root = ET.fromstring(archive.read(rels_path))
            for rel in rels_root.iter():
                rel_type = rel.attrib.get("Type", "")
                target = rel.attrib.get("Target", "")
                if rel_type.endswith("/notesSlide") and target:
                    if target.startswith("/"):
                        normalized = target.lstrip("/")
                    else:
                        normalized = posixpath.normpath(f"ppt/slides/{target}")
                    if normalized in names:
                        return normalized
        except ET.ParseError:
            pass

    fallback = f"ppt/notesSlides/notesSlide{slide_idx}.xml"
    return fallback if fallback in names else None


def extract_pptx_text(raw_bytes: bytes) -> tuple[str, int]:
    """Extract slide-by-slide headings, body text, and speaker notes from a .pptx file."""
    slides_output: list[str] = []
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as archive:
        slide_names = [
            name
            for name in archive.namelist()
            if re.match(r"^ppt/slides/slide\d+\.xml$", name)
        ]
        slide_names.sort(key=lambda p: int(re.search(r"slide(\d+)\.xml$", p).group(1)))

        for idx, slide_path in enumerate(slide_names, start=1):
            xml_data = archive.read(slide_path)
            root = ET.fromstring(xml_data)
            texts = [
                elem.text.strip()
                for elem in root.iter()
                if elem.tag.endswith("}t") and elem.text and elem.text.strip()
            ]
            slide_body = "\n".join(texts).strip()

            notes_path = _resolve_notes_path(archive, slide_path, idx)
            notes_text = ""
            if notes_path:
                notes_root = ET.fromstring(archive.read(notes_path))
                note_parts = [
                    elem.text.strip()
                    for elem in notes_root.iter()
                    if elem.tag.endswith("}t") and elem.text and elem.text.strip()
                ]
                notes_text = " ".join(note_parts).strip()

            if slide_body or notes_text:
                section = f"## Slide {idx}\n{slide_body}"
                if notes_text:
                    section += f"\n\nSpeaker notes: {notes_text}"
                slides_output.append(section.strip())

    return "\n\n".join(slides_output).strip(), len(slide_names)


def extract_docx_text(raw_bytes: bytes) -> str:
    """Extract paragraph text from a .docx file."""
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as archive:
        if "word/document.xml" not in archive.namelist():
            return ""
        root = ET.fromstring(archive.read("word/document.xml"))
        paragraphs: list[str] = []
        for para in root.iter():
            if not para.tag.endswith("}p"):
                continue
            runs = [
                node.text
                for node in para.iter()
                if node.tag.endswith("}t") and node.text
            ]
            joined = "".join(runs).strip()
            if joined:
                paragraphs.append(joined)
        return "\n\n".join(paragraphs).strip()


def extract_document_text(filename: str, raw_bytes: bytes) -> tuple[str, dict]:
    """Extract clean text and metadata for PDF, PPTX, DOCX, and plain text files."""
    ext = Path(filename or "note.txt").suffix.lower()
    meta: dict = {"ext": ext.lstrip(".") or "txt"}

    if ext == ".pdf":
        reader = PdfReader(io.BytesIO(raw_bytes))
        pages = []
        for idx, page in enumerate(reader.pages, start=1):
            page_txt = (page.extract_text() or "").strip()
            if page_txt:
                pages.append(f"## Page {idx}\n{page_txt}")
        meta["pages"] = len(reader.pages)
        return "\n\n".join(pages).replace("\x00", "").strip(), meta

    if ext == ".pptx":
        text, slide_count = extract_pptx_text(raw_bytes)
        meta["slides"] = slide_count
        return text.replace("\x00", "").strip(), meta

    if ext == ".docx":
        text = extract_docx_text(raw_bytes)
        return text.replace("\x00", "").strip(), meta

    if ext in SUPPORTED_TEXT_EXTS:
        text = raw_bytes.decode("utf-8", errors="replace").replace("\x00", "").strip()
        return text, meta

    raise ValueError("Unsupported file type. Upload PDF, PPTX, DOCX, MD, TXT, or images (PNG/JPG/WEBP).")
