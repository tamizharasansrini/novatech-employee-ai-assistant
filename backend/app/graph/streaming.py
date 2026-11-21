"""Streams LangGraph answers token by token for SSE responses."""

from __future__ import annotations

import asyncio
import logging
from typing import Any, AsyncIterator

from langchain_core.messages import BaseMessage

from app.graph.nodes import (
    NO_DOCUMENTS_ANSWER,
    SMALLTALK_PROMPT,
    classify_node,
    retrieve_node,
    rewrite_query_node,
)
from app.graph.state import GraphState
from app.rag.llm import get_llm
from app.rag.prompts import CHAT_PROMPT

logger = logging.getLogger(__name__)

STREAM_ERROR_MESSAGE = "Sorry, something went wrong. Please try again."


def _extract_text(content: Any) -> str:
    """Return only visible string content from a streamed model chunk."""
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict):
                # Ignore reasoning/thinking structures; keep plain text blocks only.
                if item.get("type") == "text" and isinstance(item.get("text"), str):
                    parts.append(item["text"])
        return "".join(parts)
    return ""


async def _stream_llm(prompt: Any, inputs: dict[str, Any]) -> AsyncIterator[str]:
    """Yield visible answer text chunks from a prompt+LLM chain."""
    chain = prompt | get_llm()
    async for chunk in chain.astream(inputs):
        text = _extract_text(getattr(chunk, "content", ""))
        if text:
            yield text


def _initial_state(
    question: str, chat_history: list[BaseMessage] | None
) -> GraphState:
    """Create the minimal state used by the existing graph node functions."""
    return {
        "question": question,
        "chat_history": chat_history or [],
        "standalone_question": "",
        "intent": "",
        "documents": [],
        "context": "",
        "answer": "",
        "sources": [],
    }


async def stream_graph(
    question: str, chat_history: list[BaseMessage] | None = None
) -> AsyncIterator[dict[str, Any]]:
    """Stream the final answer as token events and finish with a done event.

    Reuses the same node logic as the compiled graph: rewrite -> classify -> retrieve
    -> (smalltalk stream | refusal | grounded generate stream).
    """
    try:
        state = _initial_state(question, chat_history)

        # Run blocking sync node logic in a worker thread to keep the loop responsive.
        rewrite = await asyncio.to_thread(rewrite_query_node, state)
        state.update(rewrite)
        classify = await asyncio.to_thread(classify_node, state)
        state.update(classify)

        intent = str(state.get("intent", ""))
        sources: list[str] = []
        answer_parts: list[str] = []

        if intent == "smalltalk":
            async for text in _stream_llm(SMALLTALK_PROMPT, {"question": question}):
                answer_parts.append(text)
                yield {"type": "token", "text": text}
        else:
            retrieve = await asyncio.to_thread(retrieve_node, state)
            state.update(retrieve)
            documents = state.get("documents") or []
            if not documents:
                refusal = NO_DOCUMENTS_ANSWER
                answer_parts.append(refusal)
                yield {"type": "token", "text": refusal}
            else:
                sources = [str(source) for source in state.get("sources", [])]
                async for text in _stream_llm(
                    CHAT_PROMPT,
                    {
                        "context": state.get("context", ""),
                        "question": question,
                        "chat_history": state.get("chat_history", []),
                    },
                ):
                    answer_parts.append(text)
                    yield {"type": "token", "text": text}

        final_answer = "".join(answer_parts)
        if final_answer.startswith("I don't have that information"):
            sources = []

        yield {"type": "done", "sources": sources, "intent": intent}
    except Exception:
        logger.exception("Streaming graph failed")
        yield {"type": "error", "message": STREAM_ERROR_MESSAGE}
