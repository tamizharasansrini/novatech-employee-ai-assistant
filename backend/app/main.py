"""FastAPI application entry point."""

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
from app.rag.embeddings import get_embeddings
from app.rag.vectorstore import get_vectorstore

logger = logging.getLogger(__name__)

# backend/app/main.py -> parents[2] is the project root.
FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Load the cached embedding model and vectorstore once at startup."""
    try:
        get_embeddings()
        get_vectorstore()
        logger.info("RAG components warmed up successfully.")
    except Exception:
        logger.exception("RAG warm-up failed; components will load on first use.")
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
