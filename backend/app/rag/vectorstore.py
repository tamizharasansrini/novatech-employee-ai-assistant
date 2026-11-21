"""Manages the Chroma vector store."""

import logging
import threading
from pathlib import Path

from langchain_chroma import Chroma
from langchain_core.documents import Document

from app.config import settings
from app.rag.embeddings import get_embeddings

logger = logging.getLogger(__name__)

# One shared reader instance is reused between requests; it is replaced after a rebuild
# so no request can keep reading a deleted (stale) collection.
_vectorstore: Chroma | None = None
_vectorstore_lock = threading.Lock()


def _create_vectorstore() -> Chroma:
    """Create a brand-new Chroma client/collection handle for the configured store."""
    persist_directory = Path(settings.CHROMA_DIR)
    persist_directory.mkdir(parents=True, exist_ok=True)

    return Chroma(
        collection_name=settings.COLLECTION_NAME,
        embedding_function=get_embeddings(),
        persist_directory=str(persist_directory),
    )


def get_vectorstore() -> Chroma:
    """Return the shared Chroma store, creating it on first use."""
    global _vectorstore

    with _vectorstore_lock:
        if _vectorstore is None:
            _vectorstore = _create_vectorstore()
        return _vectorstore


def clear_vectorstore_cache() -> None:
    """Drop the cached handle so the next get_vectorstore() reopens fresh state."""
    global _vectorstore

    with _vectorstore_lock:
        _vectorstore = None


def rebuild_vectorstore(chunks: list[Document]) -> int:
    """Delete the existing collection, index the new chunks, and return the count."""
    # delete_collection() invalidates the collection reference held by a Chroma
    # instance, so both the delete and the following write use fresh handles.
    _create_vectorstore().delete_collection()

    vectorstore = _create_vectorstore()
    if chunks:
        vectorstore.add_documents(chunks)

    # The running server has no restart: swap the shared handle immediately.
    clear_vectorstore_cache()

    logger.info("Indexed %d chunk(s) into %s", len(chunks), settings.CHROMA_DIR)
    return len(chunks)
