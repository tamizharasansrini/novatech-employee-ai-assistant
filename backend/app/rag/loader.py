"""Loads company documents from the data directory."""

import logging
from pathlib import Path

from langchain_core.documents import Document

from app.config import settings

logger = logging.getLogger(__name__)


def load_documents() -> list[Document]:
    """Load every Markdown file in DOCS_DIR as a LangChain Document."""
    docs_dir = Path(settings.DOCS_DIR)
    if not docs_dir.is_dir():
        raise FileNotFoundError(f"Documents directory does not exist: {docs_dir}")

    paths = sorted(docs_dir.glob("*.md"))
    if not paths:
        raise ValueError(f"No .md files found in documents directory: {docs_dir}")

    documents: list[Document] = []
    for path in paths:
        documents.append(
            Document(
                page_content=path.read_text(encoding="utf-8"),
                metadata={"source": path.name, "path": str(path)},
            )
        )
        logger.info("Loaded document: %s", path.name)

    logger.info("Loaded %d document(s) from %s", len(documents), docs_dir)
    return documents
