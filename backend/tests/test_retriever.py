"""Offline tests for the pure retriever helpers. No models are loaded."""

import os
from typing import Any

# Settings are read at import time; a harmless key keeps tests independent of .env.
os.environ.setdefault("GROQ_API_KEY", "test-key")

import pytest  # noqa: E402
from langchain_core.documents import Document  # noqa: E402

from app.config import settings  # noqa: E402
from app.rag.retriever import extract_sources, format_context  # noqa: E402


def fake_doc(source: str | None, content: str, score: float = 0.0) -> Document:
    """Create a document-like object with metadata but without any model calls."""
    metadata: dict[str, Any] = {"relevance_score": score}
    if source is not None:
        metadata["source"] = source
    return Document(page_content=content, metadata=metadata)


def test_format_context_includes_sources_in_order() -> None:
    """Each chunk is labelled with its source and chunks keep retrieval order."""
    docs = [
        fake_doc("leave_policy.md", "Annual leave is 12 days.", 0.9),
        fake_doc("it_support.md", "Reset your password via the portal.", 0.5),
    ]

    assert format_context(docs) == (
        "[Source: leave_policy.md]\nAnnual leave is 12 days.\n\n"
        "[Source: it_support.md]\nReset your password via the portal."
    )


def test_format_context_handles_empty_and_missing_source() -> None:
    """An empty list yields an empty context and missing sources become unknown."""
    assert format_context([]) == ""
    assert format_context([fake_doc(None, "No source.", 0.1)]) == (
        "[Source: unknown]\nNo source."
    )


def test_extract_sources_orders_by_best_score_and_limits(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Sources are unique, ranked by their best chunk score and capped."""
    monkeypatch.setattr(settings, "MAX_SOURCES", 2)
    monkeypatch.setattr(settings, "RELATIVE_SCORE_MARGIN", 0.2)
    docs = [
        fake_doc("leave_policy.md", "first chunk", 0.4),
        fake_doc("it_support.md", "second chunk", 0.9),
        fake_doc("leave_policy.md", "third chunk", 0.8),
        fake_doc("company_overview.md", "fourth chunk", 0.7),
    ]

    assert extract_sources(docs) == ["it_support.md", "leave_policy.md"]


def test_extract_sources_returns_empty_for_no_documents() -> None:
    """No chunks means there are no source chips to display."""
    assert extract_sources([]) == []
