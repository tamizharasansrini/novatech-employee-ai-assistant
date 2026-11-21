"""Admin-only API for managing the Markdown knowledge base files."""

import logging
import re
import secrets
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Header, HTTPException, UploadFile

from app.config import settings
from app.rag.ingest_service import ReindexInProgressError, reindex

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/documents", tags=["documents"])

# Basenames only: letters, digits, underscore, hyphen and dot.
SAFE_FILENAME = re.compile(r"^[A-Za-z0-9_.-]+$")


def require_admin(
    x_admin_token: str | None = Header(default=None, alias="X-Admin-Token"),
) -> None:
    """Require a matching X-Admin-Token header on every documents endpoint."""
    expected = settings.ADMIN_TOKEN
    provided = x_admin_token or ""

    # compare_digest only accepts ASCII str values, so compare UTF-8 bytes instead.
    if not expected or not secrets.compare_digest(
        provided.encode("utf-8"), expected.encode("utf-8")
    ):
        raise HTTPException(status_code=401, detail="Invalid admin token")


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
    if path.parent != docs_dir:
        raise HTTPException(status_code=400, detail="Invalid file path.")

    return path


@router.get("", dependencies=[Depends(require_admin)])
def list_documents() -> list[dict[str, Any]]:
    """List all Markdown files in DOCS_DIR, sorted by name."""
    paths = sorted(_docs_dir().glob("*.md"), key=lambda path: path.name)
    files: list[dict[str, Any]] = []

    for path in paths:
        stat = path.stat()
        files.append(
            {
                "name": path.name,
                "size_kb": round(stat.st_size / 1024, 1),
                "modified": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
            }
        )

    return files


@router.get("/{filename}", dependencies=[Depends(require_admin)])
def preview_document(filename: str) -> dict[str, str]:
    """Return the UTF-8 content of a single document for preview."""
    path = _safe_path(filename)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Document not found.")

    try:
        content = path.read_text(encoding="utf-8")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="Document is not valid UTF-8.") from exc

    return {"name": path.name, "content": content}


@router.post("/upload", dependencies=[Depends(require_admin)])
async def upload_documents(files: list[UploadFile] = File(...)) -> dict[str, Any]:
    """Save one or more validated .md uploads, overwriting existing files."""
    saved: list[str] = []
    errors: list[dict[str, str]] = []
    max_bytes = settings.MAX_UPLOAD_KB * 1024
    docs_dir = _docs_dir()
    docs_dir.mkdir(parents=True, exist_ok=True)

    for upload in files:
        name = upload.filename or ""

        try:
            path = _safe_path(name)
        except HTTPException as exc:
            errors.append({"name": name, "reason": str(exc.detail)})
            continue

        try:
            data = await upload.read(max_bytes + 1)
        except OSError:
            errors.append({"name": path.name, "reason": "Could not read the uploaded file."})
            continue

        if len(data) > max_bytes:
            errors.append(
                {"name": path.name, "reason": f"File exceeds {settings.MAX_UPLOAD_KB} KB."}
            )
            continue

        try:
            data.decode("utf-8")  # Reject binary or wrongly encoded content.
        except UnicodeDecodeError:
            errors.append({"name": path.name, "reason": "File is not valid UTF-8."})
            continue

        try:
            path.write_bytes(data)
        except OSError:
            logger.exception("Failed to save uploaded document %s", path.name)
            errors.append({"name": path.name, "reason": "Could not save the file."})
            continue

        saved.append(path.name)

    return {"saved": saved, "errors": errors}


@router.delete("/{filename}", dependencies=[Depends(require_admin)])
def delete_document(filename: str) -> dict[str, str]:
    """Delete one document from DOCS_DIR."""
    path = _safe_path(filename)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Document not found.")

    path.unlink()
    return {"status": "deleted", "name": path.name}


@router.post("/reindex", dependencies=[Depends(require_admin)])
def reindex_documents() -> dict[str, Any]:
    """Rebuild the vectorstore from the current files without a server restart."""
    try:
        return reindex()
    except ReindexInProgressError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
