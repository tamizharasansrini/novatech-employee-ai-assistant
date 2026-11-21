"""Defines the nodes used in the conversation graph."""

import logging
import re

from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate, MessagesPlaceholder

from app.graph.state import GraphState
from app.rag.llm import get_llm
from app.rag.prompts import CHAT_PROMPT
from app.rag.retriever import extract_sources, format_context, retrieve

logger = logging.getLogger(__name__)

ERROR_MESSAGE = (
    "Sorry, the assistant service is unavailable right now. Please try again shortly."
)
NO_DOCUMENTS_ANSWER = (
    "I don't have that information in the company documents. "
    "Please contact HR or your manager."
)

# Short greetings are matched as whole words; phrases are matched as substrings.
SMALLTALK_KEYWORDS = (
    "hi",
    "hello",
    "hey",
    "thanks",
    "thank you",
    "bye",
    "good morning",
    "vanakkam",
)

REWRITE_PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "Rewrite the latest user question as a complete standalone question using "
            "the conversation history. Keep the original language and reply with only "
            "the rewritten question.",
        ),
        MessagesPlaceholder(variable_name="chat_history"),
        ("human", "{question}"),
    ]
)

SMALLTALK_PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You are a friendly NovaTech Solutions assistant. Reply briefly and politely, and "
            "mention that you can help with HR, leave, IT and company questions.",
        ),
        ("human", "{question}"),
    ]
)


def rewrite_query_node(state: GraphState) -> dict:
    """Rewrite a follow-up question using recent history, or keep it as-is."""
    question = state["question"]
    history = state.get("chat_history", [])
    if not history:
        return {"standalone_question": question}

    try:
        chain = REWRITE_PROMPT | get_llm() | StrOutputParser()
        rewritten = chain.invoke(
            {"question": question, "chat_history": history[-6:]}
        ).strip()
        return {"standalone_question": rewritten or question}
    except Exception as exc:
        logger.error("Query rewrite failed: %s", exc)
        return {"standalone_question": question}


def classify_node(state: GraphState) -> dict:
    """Classify the question as small talk or a company question via keywords."""
    text = state["question"].strip().lower()
    words = set(re.findall(r"[a-z]+", text))
    is_smalltalk = any(
        phrase in text if " " in phrase else phrase in words
        for phrase in SMALLTALK_KEYWORDS
    )
    return {"intent": "smalltalk" if is_smalltalk else "company"}


def smalltalk_node(state: GraphState) -> dict:
    """Answer a greeting or pleasantry without retrieving documents."""
    try:
        chain = SMALLTALK_PROMPT | get_llm() | StrOutputParser()
        answer = chain.invoke({"question": state["question"]})
    except Exception as exc:
        logger.error("Small talk generation failed: %s", exc)
        answer = ERROR_MESSAGE
    return {"answer": answer, "sources": []}


def retrieve_node(state: GraphState) -> dict:
    """Retrieve relevant chunks for the standalone question and format context."""
    docs = retrieve(state.get("standalone_question") or state["question"])
    if not docs:
        # No usable chunks: answer deterministically and skip the LLM in the graph.
        return {
            "documents": [],
            "context": "",
            "answer": NO_DOCUMENTS_ANSWER,
            "sources": [],
        }
    return {
        "documents": docs,
        "context": format_context(docs),
        "sources": extract_sources(docs),
    }


def generate_node(state: GraphState) -> dict:
    """Generate a grounded answer from the context and the original question."""
    if not state.get("documents"):
        return {"answer": NO_DOCUMENTS_ANSWER}
    try:
        chain = CHAT_PROMPT | get_llm() | StrOutputParser()
        answer = chain.invoke(
            {
                "context": state.get("context", ""),
                "question": state["question"],
                "chat_history": state.get("chat_history", []),
            }
        )
    except Exception as exc:
        logger.error("Answer generation failed: %s", exc)
        answer = ERROR_MESSAGE
    return {"answer": answer}


def route_after_classify(state: GraphState) -> str:
    """Choose the next node based on the classified intent."""
    return "smalltalk" if state.get("intent") == "smalltalk" else "retrieve"


def route_after_retrieve(state: GraphState) -> str:
    """Skip generation when no document passed the relevance threshold."""
    return "end" if not state.get("documents") else "generate"
