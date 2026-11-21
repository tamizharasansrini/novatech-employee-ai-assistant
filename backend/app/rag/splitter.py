"""Splits documents into smaller text chunks."""

import logging

from langchain_core.documents import Document
from langchain_text_splitters import MarkdownHeaderTextSplitter, RecursiveCharacterTextSplitter

from app.config import settings

logger = logging.getLogger(__name__)

# Split on the three main Markdown heading levels; header text is kept in metadata.
HEADERS_TO_SPLIT_ON = [("#", "h1"), ("##", "h2"), ("###", "h3")]


def split_documents(docs: list[Document]) -> list[Document]:
    """Split documents by Markdown sections, then into size-limited chunks."""
    markdown_splitter = MarkdownHeaderTextSplitter(headers_to_split_on=HEADERS_TO_SPLIT_ON)
    text_splitter = RecursiveCharacterTextSplitter(
        chunk_size=settings.CHUNK_SIZE,
        chunk_overlap=settings.CHUNK_OVERLAP,
    )

    chunks: list[Document] = []
    for doc in docs:
        sections = markdown_splitter.split_text(doc.page_content)
        if not sections:
            # Documents without Markdown headings still need to be chunked.
            sections = [Document(page_content=doc.page_content, metadata={})]

        for section in sections:
            headings = [
                section.metadata[key]
                for key in ("h1", "h2", "h3")
                if section.metadata.get(key)
            ]
            section_prefix = " > ".join(headings)

            # Preserve the original file details on every derived chunk.
            section.metadata["source"] = doc.metadata.get("source", "unknown")
            if "path" in doc.metadata:
                section.metadata["path"] = doc.metadata["path"]

            for chunk in text_splitter.split_documents([section]):
                text = chunk.page_content.strip()
                chunk.page_content = f"{section_prefix}: {text}" if section_prefix else text
                chunks.append(chunk)

    logger.info("Created %d chunk(s) from %d document(s)", len(chunks), len(docs))
    return chunks
