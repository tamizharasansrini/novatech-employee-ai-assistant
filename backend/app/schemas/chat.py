"""Pydantic schemas for chat requests and responses."""

from typing import Literal

from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    """A user message, optionally tied to an existing conversation session."""

    message: str = Field(min_length=1, max_length=1000)
    session_id: str | None = None
    regenerate: bool = False


class FeedbackRequest(BaseModel):
    """A user rating for one generated answer."""

    session_id: str
    message_id: str = Field(max_length=64)
    rating: Literal["up", "down"]
    question: str = Field(max_length=1000)
    answer: str = Field(max_length=4000)
    sources: list[str] = Field(default_factory=list)


class ChatResponse(BaseModel):
    """The assistant answer with provenance, session and intent metadata."""

    answer: str
    sources: list[str]
    session_id: str
    intent: str


class HealthResponse(BaseModel):
    """Basic service status used by the health check endpoint."""

    status: str
    model: str
    documents_indexed: int
    indexing: bool
