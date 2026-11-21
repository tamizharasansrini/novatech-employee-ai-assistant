"""Offline tests for graph classification, routing and no-document handling."""

import os

# Settings are read at import time; a harmless key keeps tests independent of .env.
os.environ.setdefault("GROQ_API_KEY", "test-key")

import pytest  # noqa: E402

import app.graph.nodes as nodes  # noqa: E402
from app.graph.nodes import classify_node, route_after_classify  # noqa: E402
from app.graph.state import GraphState  # noqa: E402


def make_state(question: str, intent: str = "") -> GraphState:
    """Build a minimal graph state for pure node tests."""
    return {
        "question": question,
        "chat_history": [],
        "standalone_question": question,
        "intent": intent,
        "documents": [],
        "context": "",
        "answer": "",
        "sources": [],
    }


@pytest.mark.parametrize("question", ["hi", "thanks", "hello", "thank you"])
def test_classify_node_detects_smalltalk(question: str) -> None:
    """Greetings and pleasantries are classified as small talk."""
    assert classify_node(make_state(question))["intent"] == "smalltalk"


def test_classify_node_detects_company_question() -> None:
    """Policy questions are classified as company questions."""
    state = make_state("how many leave days do I get?")
    assert classify_node(state)["intent"] == "company"


def test_route_after_classify_routes_smalltalk() -> None:
    """Small talk goes straight to the smalltalk node."""
    assert route_after_classify(make_state("hi", "smalltalk")) == "smalltalk"


def test_route_after_classify_routes_company_questions() -> None:
    """Company questions continue to retrieval."""
    assert route_after_classify(make_state("Leave policy?", "company")) == "retrieve"
    assert route_after_classify(make_state("Leave policy?")) == "retrieve"


def test_retrieve_node_skips_llm_without_documents(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """No relevant chunks produce the fixed answer and end the graph early."""
    monkeypatch.setattr(nodes, "retrieve", lambda question: [])

    state = make_state("Unknown policy?")
    result = nodes.retrieve_node(state)

    assert result["documents"] == []
    assert result["context"] == ""
    assert result["sources"] == []
    assert result["answer"] == (
        "I don't have that information in the company documents. "
        "Please contact HR or your manager."
    )
    assert nodes.route_after_retrieve({**state, **result}) == "end"
