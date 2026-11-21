"""Public, read-only API for browsing the Markdown knowledge base."""

import re
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException

from app.config import settings

router = APIRouter(prefix="/api/knowledge", tags=["knowledge"])

# Basenames only: letters, digits, underscore, hyphen and dot.
SAFE_FILENAME = re.compile(r"^[A-Za-z0-9_.-]+$")
SUMMARY_LIMIT = 160


def _docs_dir() -> Path:
    """Resolve the configured documents directory to an absolute path."""
    return Path(settings.DOCS_DIR).resolve()


def _safe_path(filename: str) -> Path:
    """Validate a bare .md filename and resolve it inside DOCS_DIR."""
    name = (filename or "").strip()
    if (
        not name
        or "/" in name
        or "\\" in name
        or name in {".", ".."}
        or not SAFE_FILENAME.fullmatch(name)
        or not name.lower().endswith(".md")
    ):
        raise HTTPException(status_code=400, detail="Invalid file name.")

    docs_dir = _docs_dir()
    path = (docs_dir / Path(name).name).resolve()
    # resolve() follows symlinks, so this also rejects links leaving DOCS_DIR.
    if path.parent != docs_dir or not path.is_relative_to(docs_dir):
        raise HTTPException(status_code=400, detail="Invalid file path.")

    return path


def _title(content: str, fallback: str) -> str:
    """Use the first '# ' heading as the title, or the extensionless file name."""
    for line in content.splitlines():
        stripped = line.strip()
        if stripped.startswith("# "):
            return stripped[2:].strip() or Path(fallback).stem
    return Path(fallback).stem


def _summary(content: str) -> str:
    """Return the first non-heading sentence, capped at SUMMARY_LIMIT chars."""
    for line in content.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue

        # Remove light Markdown decoration so the one-line summary reads cleanly.
        text = re.sub(r"^[-*]\s+", "", stripped)
        text = re.sub(r"\*\*([^*]+)\*\*", r"\1", text)
        text = re.sub(r"`([^`]+)`", r"\1", text)
        text = re.sub(r"\s+", " ", text).strip()
        if not text:
            continue

        sentence = re.search(r"[.!?](?=\s|$)", text)
        if sentence:
            text = text[: sentence.end()]
        if len(text) > SUMMARY_LIMIT:
            text = text[: SUMMARY_LIMIT - 1].rstrip() + "\u2026"
        return text
    return ""


@router.get("")
def list_knowledge() -> list[dict[str, Any]]:
    """List .md files with a display title and a short derived summary."""
    docs_dir = _docs_dir()
    paths = list(docs_dir.glob("*.md")) if docs_dir.is_dir() else []

    files: list[dict[str, Any]] = []
    for path in paths:
        try:
            content = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            content = ""

        files.append(
            {
                "name": path.name,
                "title": _title(content, path.name),
                "summary": _summary(content),
            }
        )

    # Display order follows the human-readable title, with file name as a tiebreaker.
    return sorted(files, key=lambda item: (item["title"].lower(), item["name"].lower()))


@router.get("/{filename}")
def read_knowledge(filename: str) -> dict[str, str]:
    """Return the exact UTF-8 content of one knowledge document."""
    path = _safe_path(filename)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Document not found.")

    try:
        content = path.read_text(encoding="utf-8")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="Document is not valid UTF-8.") from exc

    return {"name": path.name, "title": _title(content, path.name), "content": content}
