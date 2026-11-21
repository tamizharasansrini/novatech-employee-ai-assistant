"""Offline tests for the admin documents API."""

import os
from pathlib import Path
from typing import Any

# Settings are read at import time; a harmless key keeps tests independent of .env.
os.environ.setdefault("GROQ_API_KEY", "test-key")

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import app.api.documents as documents  # noqa: E402
from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402

ADMIN_TOKEN = "test-admin-token"
HEADERS = {"X-Admin-Token": ADMIN_TOKEN}

client = TestClient(app)


@pytest.fixture
def docs_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Point the API at a temporary docs directory and stub re-indexing."""
    path = tmp_path / "docs"
    path.mkdir()
    monkeypatch.setattr(settings, "DOCS_DIR", str(path))
    monkeypatch.setattr(settings, "ADMIN_TOKEN", ADMIN_TOKEN)
    monkeypatch.setattr(documents, "reindex", lambda: {"files": 2, "chunks": 7})
    return path


def test_all_endpoints_require_admin_token(docs_dir: Path) -> None:
    """Every documents endpoint rejects missing or incorrect admin tokens."""
    cases: list[tuple[str, str, dict[str, Any]]] = [
        ("get", "/api/documents", {}),
        ("get", "/api/documents/note.md", {}),
        ("delete", "/api/documents/note.md", {}),
        ("post", "/api/documents/reindex", {}),
        (
            "post",
            "/api/documents/upload",
            {"files": {"files": ("note.md", b"# Note", "text/markdown")}},
        ),
    ]

    for method, path, kwargs in cases:
        missing = getattr(client, method)(path, **kwargs)
        assert missing.status_code == 401
        assert missing.json()["detail"] == "Invalid admin token"

        wrong = getattr(client, method)(path, headers={"X-Admin-Token": "wrong"}, **kwargs)
        assert wrong.status_code == 401


def test_empty_admin_token_disables_api(
    docs_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """An empty configured token cannot be matched, even by an empty header."""
    monkeypatch.setattr(settings, "ADMIN_TOKEN", "")
    response = client.get("/api/documents", headers={"X-Admin-Token": ""})
    assert response.status_code == 401


def test_list_documents_returns_md_files_sorted(docs_dir: Path) -> None:
    """Only Markdown files are listed, in name order, with metadata."""
    (docs_dir / "b.md").write_text("# B", encoding="utf-8")
    (docs_dir / "a.md").write_text("# A", encoding="utf-8")
    (docs_dir / "notes.txt").write_text("ignored", encoding="utf-8")

    response = client.get("/api/documents", headers=HEADERS)

    assert response.status_code == 200
    files = response.json()
    assert [item["name"] for item in files] == ["a.md", "b.md"]
    assert all(item["size_kb"] >= 0 and "T" in item["modified"] for item in files)


def test_upload_accepts_md_overwrites_and_rejects_exe(docs_dir: Path) -> None:
    """Valid .md files are saved; other extensions are reported as errors."""
    response = client.post(
        "/api/documents/upload",
        headers=HEADERS,
        files=[
            ("files", ("good.md", b"# Good", "text/markdown")),
            ("files", ("bad.exe", b"MZ", "application/octet-stream")),
        ],
    )

    assert response.status_code == 200
    data = response.json()
    assert data["saved"] == ["good.md"]
    assert [item["name"] for item in data["errors"]] == ["bad.exe"]
    assert (docs_dir / "good.md").read_text(encoding="utf-8") == "# Good"
    assert not (docs_dir / "bad.exe").exists()

    overwrite = client.post(
        "/api/documents/upload",
        headers=HEADERS,
        files={"files": ("good.md", b"# New", "text/markdown")},
    )
    assert overwrite.json()["saved"] == ["good.md"]
    assert (docs_dir / "good.md").read_text(encoding="utf-8") == "# New"


def test_path_traversal_is_rejected(docs_dir: Path) -> None:
    """A traversal filename is neither uploaded nor accepted by the path helper."""
    response = client.post(
        "/api/documents/upload",
        headers=HEADERS,
        files={"files": ("../escape.md", b"# Escape", "text/markdown")},
    )

    data = response.json()
    assert data["saved"] == []
    assert [item["name"] for item in data["errors"]] == ["../escape.md"]
    assert not (docs_dir.parent / "escape.md").exists()

    with pytest.raises(HTTPException) as exc_info:
        documents._safe_path("../x.md")
    assert exc_info.value.status_code == 400


def test_preview_returns_plain_content(docs_dir: Path) -> None:
    """Preview returns the file name and its exact UTF-8 content."""
    (docs_dir / "note.md").write_text("# Note\nContent", encoding="utf-8")

    response = client.get("/api/documents/note.md", headers=HEADERS)

    assert response.status_code == 200
    assert response.json() == {"name": "note.md", "content": "# Note\nContent"}
    assert client.get("/api/documents/missing.md", headers=HEADERS).status_code == 404


def test_delete_document(docs_dir: Path) -> None:
    """Deleting removes the file and a second delete returns 404."""
    (docs_dir / "gone.md").write_text("# Gone", encoding="utf-8")

    response = client.delete("/api/documents/gone.md", headers=HEADERS)

    assert response.status_code == 200
    assert response.json()["name"] == "gone.md"
    assert not (docs_dir / "gone.md").exists()
    assert client.delete("/api/documents/gone.md", headers=HEADERS).status_code == 404


def test_reindex_endpoint_uses_service(docs_dir: Path) -> None:
    """The re-index endpoint returns the stubbed file and chunk counts."""
    response = client.post("/api/documents/reindex", headers=HEADERS)

    assert response.status_code == 200
    assert response.json() == {"files": 2, "chunks": 7}
