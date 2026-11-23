"""Configures the embedding model for document vectors."""

from functools import lru_cache
from pathlib import Path

from langchain_community.embeddings import FastEmbedEmbeddings

from app.config import settings


@lru_cache(maxsize=1)
def get_embeddings() -> FastEmbedEmbeddings:
    """Return a cached CPU embedding model that produces normalized vectors."""
    cache_dir = Path(settings.FASTEMBED_CACHE_DIR)
    cache_dir.mkdir(parents=True, exist_ok=True)
    return FastEmbedEmbeddings(
        model_name=settings.EMBEDDING_MODEL,
        cache_dir=str(cache_dir),
        threads=1,
        batch_size=8,
    )
