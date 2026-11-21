"""Builds and compiles the LangGraph workflow."""

from functools import lru_cache
from typing import Any

from langchain_core.messages import BaseMessage
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph

from app.graph.nodes import (
    classify_node,
    generate_node,
    retrieve_node,
    rewrite_query_node,
    route_after_classify,
    route_after_retrieve,
    smalltalk_node,
)
from app.graph.state import GraphState


@lru_cache(maxsize=1)
def _build_graph() -> CompiledStateGraph[GraphState, None, GraphState, GraphState]:
    """Build and compile the conversation graph once."""
    builder = StateGraph(GraphState)
    builder.add_node("rewrite_query", rewrite_query_node)
    builder.add_node("classify", classify_node)
    builder.add_node("smalltalk", smalltalk_node)
    builder.add_node("retrieve", retrieve_node)
    builder.add_node("generate", generate_node)

    builder.add_edge(START, "rewrite_query")
    builder.add_edge("rewrite_query", "classify")
    builder.add_conditional_edges(
        "classify",
        route_after_classify,
        {"smalltalk": "smalltalk", "retrieve": "retrieve"},
    )
    builder.add_conditional_edges(
        "retrieve",
        route_after_retrieve,
        {"generate": "generate", "end": END},
    )
    builder.add_edge("generate", END)
    builder.add_edge("smalltalk", END)

    return builder.compile()


def run_graph(
    question: str, chat_history: list[BaseMessage] | None = None
) -> dict[str, Any]:
    """Run the graph for one question and return answer, sources and intent."""
    result = _build_graph().invoke(
        {
            "question": question,
            "chat_history": chat_history or [],
            "standalone_question": "",
            "intent": "",
            "documents": [],
            "context": "",
            "answer": "",
            "sources": [],
        }
    )
    return {
        "answer": result["answer"],
        "sources": result["sources"],
        "intent": result["intent"],
    }
