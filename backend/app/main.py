"""FastAPI application entry point."""

import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.documents import router as documents_router
from app.api.knowledge import router as knowledge_router
from app.api.routes import router
from app.memory import get_rss_mb
from app.rag.indexing import set_indexing
from app.rag.ingest_service import reindex
from app.rag.vectorstore import count_indexed_chunks

logger = logging.getLogger(__name__)

# backend/app/main.py -> parents[2] is the project root.
FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"
STARTUP_INDEX_DELAY_SECONDS = 5.0


async def _index_if_empty() -> None:
    """Build the initial knowledge base in a worker thread after startup."""
    await asyncio.sleep(STARTUP_INDEX_DELAY_SECONDS)
    logger.info("Knowledge base is empty; starting background indexing.")
    try:
        result = await asyncio.to_thread(reindex)
        logger.info("Startup indexing finished: %s", result)
    except Exception:
        logger.exception(
            "Startup indexing failed; re-index from the Documents page to retry."
        )
    finally:
        set_indexing(False)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Serve immediately and index an empty collection once, after startup."""
    app.state.indexing_task = None
    set_indexing(False)

    try:
        documents_indexed = count_indexed_chunks()
        logger.info("RAG store ready; %d chunk(s) indexed.", documents_indexed)
    except Exception:
        logger.exception("Unable to read the vectorstore chunk count; assuming empty store.")
        documents_indexed = 0

    if documents_indexed == 0 and app.state.indexing_task is None:
        set_indexing(True)
        app.state.indexing_task = asyncio.create_task(_index_if_empty())

    logger.info("Startup complete RSS_MB=%.1f", get_rss_mb())
    yield


app = FastAPI(title="Employee AI Assistant", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
app.include_router(documents_router)
app.include_router(knowledge_router)

# Mount last so the catch-all static route never shadows /api endpoints.
if FRONTEND_DIR.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
else:
    logger.warning("Frontend directory not found at %s; static serving disabled.", FRONTEND_DIR)
