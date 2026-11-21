"""Retrieves and filters document chunks using relevance scores."""

import logging

from langchain_core.documents import Document

from app.config import settings
from app.rag.vectorstore import get_vectorstore

logger = logging.getLogger(__name__)

RELEVANCE_SCORE_KEY = "relevance_score"


def retrieve(question: str, k: int | None = None) -> list[Document]:
    """Return up to TOP_K chunks that meet the configured relevance threshold."""
    requested = settings.TOP_K if k is None else k
    limit = max(0, min(settings.TOP_K, requested))

    # The score is logged for every candidate so RELEVANCE_THRESHOLD can be tuned.
    scored_docs = get_vectorstore().similarity_search_with_relevance_scores(
        question, k=limit
    )

    relevant_docs: list[Document] = []
    for doc, raw_score in scored_docs:
        score = float(raw_score)
        source = str(doc.metadata.get("source", "unknown"))
        accepted = score >= settings.RELEVANCE_THRESHOLD
        logger.info(
            "Retrieved chunk source=%s score=%.4f threshold=%.4f accepted=%s",
            source,
            score,
            settings.RELEVANCE_THRESHOLD,
            accepted,
        )
        if accepted:
            doc.metadata[RELEVANCE_SCORE_KEY] = score
            relevant_docs.append(doc)

    return relevant_docs[:limit]


def format_context(docs: list[Document]) -> str:
    """Format retrieved chunks with their source file names for the prompt."""
    return "\n\n".join(
        f"[Source: {doc.metadata.get('source', 'unknown')}]\n{doc.page_content}"
        for doc in docs
    )


def extract_sources(docs: list[Document]) -> list[str]:
    """Return close-to-top display sources ordered by best score.

    Context chunks are untouched; only the displayed source chips are filtered.
    """
    best_scores: dict[str, float] = {}
    order: list[str] = []

    for doc in docs:
        source = str(doc.metadata.get("source", "unknown"))
        score = float(doc.metadata.get(RELEVANCE_SCORE_KEY, 0.0))
        if source not in best_scores:
            best_scores[source] = score
            order.append(source)
        else:
            best_scores[source] = max(best_scores[source], score)

    if not best_scores:
        return []

    cutoff = max(best_scores.values()) - settings.RELATIVE_SCORE_MARGIN
    close_sources = [source for source in order if best_scores[source] >= cutoff]

    # sorted() is stable, so equal scores keep their retrieval order.
    ranked = sorted(close_sources, key=lambda source: best_scores[source], reverse=True)
    return ranked[: max(0, settings.MAX_SOURCES)]
