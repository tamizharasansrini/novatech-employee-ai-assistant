"""Configures the language model for answer generation."""

from functools import lru_cache

from langchain_groq import ChatGroq

from app.config import settings


@lru_cache(maxsize=1)
def get_llm() -> ChatGroq:
    """Return a cached Groq chat model for grounded answer generation."""
    api_key = (settings.GROQ_API_KEY or "").strip()
    if not api_key:
        raise ValueError(
            "GROQ_API_KEY is empty. Set it in the project-root .env file before asking questions."
        )

    return ChatGroq(
        api_key=api_key,
        model=settings.GROQ_MODEL,
        temperature=0.1,
        max_tokens=1024,
    )
