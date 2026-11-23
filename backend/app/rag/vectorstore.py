"""Manages the Chroma vector store."""

import gc
import logging
import threading
from pathlib import Path

import chromadb
from langchain_chroma import Chroma
from langchain_core.documents import Document

from app.config import settings
from app.rag.embeddings import get_embeddings

logger = logging.getLogger(__name__)

INDEX_BATCH_SIZE = 16
DELETE_BATCH_SIZE = 16

_chroma_client: chromadb.ClientAPI | None = None
_vectorstore: Chroma | None = None
_store_lock = threading.RLock()


def get_chroma_client() -> chromadb.ClientAPI:
    """Return the single persistent Chroma client used by the process."""
    global _chroma_client

    with _store_lock:
        if _chroma_client is None:
            persist_directory = Path(settings.CHROMA_DIR)
            persist_directory.mkdir(parents=True, exist_ok=True)
            _chroma_client = chromadb.PersistentClient(path=str(persist_directory))
        return _chroma_client


def get_vectorstore() -> Chroma:
    """Return the single Chroma store, loading embeddings on first use."""
    global _vectorstore

    with _store_lock:
        if _vectorstore is None:
            _vectorstore = Chroma(
                collection_name=settings.COLLECTION_NAME,
                embedding_function=get_embeddings(),
                client=get_chroma_client(),
            )
        return _vectorstore


def count_indexed_chunks() -> int:
    """Count indexed chunks without loading the embedding model."""
    client = get_chroma_client()
    if settings.COLLECTION_NAME not in [item.name for item in client.list_collections()]:
        return 0
    return client.get_collection(settings.COLLECTION_NAME).count()


def _clear_collection(vectorstore: Chroma) -> None:
    """Remove existing records from the shared collection."""
    collection = vectorstore._collection
    while True:
        ids = collection.get(limit=DELETE_BATCH_SIZE, include=[])["ids"]
        if not ids:
            return
        collection.delete(ids=ids)
        gc.collect()


def rebuild_vectorstore(chunks: list[Document]) -> int:
    """Rebuild the shared collection in small batches and return the chunk count."""
    vectorstore = get_vectorstore()
    _clear_collection(vectorstore)

    for start in range(0, len(chunks), INDEX_BATCH_SIZE):
        vectorstore.add_documents(chunks[start : start + INDEX_BATCH_SIZE])
        gc.collect()

    logger.info("Indexed %d chunk(s) into %s", len(chunks), settings.CHROMA_DIR)
    return len(chunks)
