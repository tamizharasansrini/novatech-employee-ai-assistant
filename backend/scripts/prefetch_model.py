"""Pre-download the embedding model into FASTEMBED_CACHE_DIR."""

import logging
import sys
from pathlib import Path

# Allow "from app...." imports when run as: python backend/scripts/prefetch_model.py
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import settings
from app.rag.embeddings import get_embeddings

logger = logging.getLogger(__name__)


def main() -> None:
    """Load the embedding model once so its files are cached on disk."""
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    get_embeddings()
    logger.info(
        "Cached embedding model %s in %s",
        settings.EMBEDDING_MODEL,
        settings.FASTEMBED_CACHE_DIR,
    )


if __name__ == "__main__":
    main()
