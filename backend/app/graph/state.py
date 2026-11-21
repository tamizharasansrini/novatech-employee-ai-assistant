"""Defines the graph state model."""

from typing import TypedDict

from langchain_core.documents import Document
from langchain_core.messages import BaseMessage


class GraphState(TypedDict):
    """Conversation state shared by all nodes in the LangGraph workflow."""

    question: str
    chat_history: list[BaseMessage]
    standalone_question: str
    intent: str
    documents: list[Document]
    context: str
    answer: str
    sources: list[str]
