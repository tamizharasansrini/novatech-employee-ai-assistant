"""Builds and runs the RAG answer chain."""

import logging
from typing import Any

from langchain_core.messages import BaseMessage
from langchain_core.output_parsers import StrOutputParser

from app.rag.llm import get_llm
from app.rag.prompts import CHAT_PROMPT
from app.rag.retriever import extract_sources, format_context, retrieve

logger = logging.getLogger(__name__)

ERROR_MESSAGE = (
    "Sorry, the assistant service is unavailable right now. Please try again shortly."
)


def answer_question(
    question: str, chat_history: list[BaseMessage] | None = None
) -> dict[str, Any]:
    """Answer a question from retrieved context and return its answer and sources."""
    history = chat_history or []
    docs = retrieve(question)
    sources = extract_sources(docs)
    context = format_context(docs)

    try:
        chain = CHAT_PROMPT | get_llm() | StrOutputParser()
        answer = chain.invoke(
            {"context": context, "question": question, "chat_history": history}
        )
    except Exception as exc:
        logger.error("Groq request failed: %s", exc)
        answer = ERROR_MESSAGE

    return {"answer": answer, "sources": sources}
