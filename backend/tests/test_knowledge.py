"""Offline tests for the public knowledge-browse API."""

import os
from pathlib import Path

# Settings are read at import time; a harmless key keeps tests independent of .env.
os.environ.setdefault("GROQ_API_KEY", "test-key")

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import app.api.knowledge as knowledge  # noqa: E402
from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


@pytest.fixture
def docs_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Point the API at a temporary docs directory for each test."""
    path = tmp_path / "docs"
    path.mkdir()
    monkeypatch.setattr(settings, "DOCS_DIR", str(path))
    return path


def test_list_knowledge_is_sorted_by_title_with_titles_and_summaries(
    docs_dir: Path,
) -> None:
    """Only .md files are listed, ordered by title, with derived summaries."""
    (docs_dir / "z_leave.md").write_text(
        "# Leave Policy\nUse **bold** words. Another sentence follows.", encoding="utf-8"
    )
    (docs_dir / "a_intro.md").write_text("# Intro\nHello there. More here.", encoding="utf-8")
    (docs_dir / "plain.md").write_text("Just text without a heading. More here.", encoding="utf-8")
    (docs_dir / "notes.txt").write_text("# Ignored\nNot a document.", encoding="utf-8")

    response = client.get("/api/knowledge")

    assert response.status_code == 200
    items = response.json()
    assert [item["name"] for item in items] == ["a_intro.md", "z_leave.md", "plain.md"]
    assert items[0] == {"name": "a_intro.md", "title": "Intro", "summary": "Hello there."}
    assert items[1] == {
        "name": "z_leave.md",
        "title": "Leave Policy",
        "summary": "Use bold words.",
    }
    assert items[2]["title"] == "plain"
    assert items[2]["summary"] == "Just text without a heading."


def test_summary_is_capped_at_160_characters(docs_dir: Path) -> None:
    """Long first sentences are truncated to the documented summary limit."""
    (docs_dir / "long.md").write_text(f"# Long\n{'Word ' * 60}", encoding="utf-8")

    summary = client.get("/api/knowledge").json()[0]["summary"]

    assert len(summary) <= 160
    assert summary.endswith("\u2026")


def test_read_knowledge_returns_content_and_extensionless_title(docs_dir: Path) -> None:
    """A valid name returns content plus a heading title or extensionless fallback."""
    (docs_dir / "leave.md").write_text("# Leave\nAnnual leave is 12 days.", encoding="utf-8")
    (docs_dir / "plain.md").write_text("No heading here.", encoding="utf-8")

    response = client.get("/api/knowledge/leave.md")

    assert response.status_code == 200
    assert response.json() == {
        "name": "leave.md",
        "title": "Leave",
        "content": "# Leave\nAnnual leave is 12 days.",
    }
    assert client.get("/api/knowledge/plain.md").json()["title"] == "plain"


def test_missing_file_returns_404(docs_dir: Path) -> None:
    """A well-formed name that does not exist returns 404."""
    response = client.get("/api/knowledge/missing.md")
    assert response.status_code == 404


def test_traversal_and_invalid_names_are_rejected(docs_dir: Path) -> None:
    """Traversal and non-Markdown names are rejected with 400 and never read files."""
    secret = docs_dir.parent / "secret.md"
    secret.write_text("# Secret", encoding="utf-8")

    for name in ("../secret.md", "a.txt", "sub/a.md", "..", ""):
        with pytest.raises(HTTPException) as exc_info:
            knowledge._safe_path(name)
        assert exc_info.value.status_code == 400

    assert client.get("/api/knowledge/a.txt").status_code == 400
    traversal = client.get("/api/knowledge/..%2Fsecret.md")
    assert traversal.status_code in (400, 404)
    assert "# Secret" not in traversal.text
