"""Ingests company documents into the vector store."""

import sys
from pathlib import Path

# Allow "from app...." imports when run as: python backend/scripts/ingest.py
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import logging

from app.config import settings
from app.rag.ingest_service import reindex
from app.rag.vectorstore import get_vectorstore

logger = logging.getLogger(__name__)


def main() -> None:
    """Re-index documents and run a similarity-search sanity check."""
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

    result = reindex()
    print(f"Loaded {result['files']} file(s).")
    print(f"Created {result['chunks']} chunk(s).")
    print(f"Vectorstore location: {settings.CHROMA_DIR}")

    vectorstore = get_vectorstore()
    results = vectorstore.similarity_search("How many days of annual leave?", k=2)
    print("\nSanity check - top 2 results for 'How many days of annual leave?':")
    for rank, item in enumerate(results, start=1):
        source = item.metadata.get("source", "unknown")
        print(f"{rank}. {source}: {item.page_content[:200]}")

    logger.info("Ingestion complete: %d chunk(s) indexed.", result["chunks"])


if __name__ == "__main__":
    main()
