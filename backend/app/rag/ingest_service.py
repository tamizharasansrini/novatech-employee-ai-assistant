"""Shared re-indexing service used by the API and the ingest script."""

import logging
import threading
from typing import Any

from app.memory import get_rss_mb
from app.rag.loader import load_documents
from app.rag.splitter import split_documents
from app.rag.vectorstore import rebuild_vectorstore

logger = logging.getLogger(__name__)

# Only one re-index may rebuild the collection at a time.
_reindex_lock = threading.Lock()


class ReindexInProgressError(RuntimeError):
    """Raised when a second re-index is requested while one is already running."""


def reindex() -> dict[str, Any]:
    """Reload, split and index all documents; return file and chunk counts."""
    if not _reindex_lock.acquire(blocking=False):
        raise ReindexInProgressError("A re-index is already running. Please try again shortly.")

    try:
        documents = load_documents()
        chunks = split_documents(documents)
        indexed = rebuild_vectorstore(chunks)
        result = {"files": len(documents), "chunks": indexed}
        logger.info("Re-indexed %d file(s) into %d chunk(s).", result["files"], indexed)
        return result
    finally:
        _reindex_lock.release()
        logger.info("Indexing finished RSS_MB=%.1f", get_rss_mb())
