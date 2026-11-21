"""Application configuration and environment settings."""

from pathlib import Path

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# backend/app/config.py -> parents[2] is the project root.
PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Settings loaded from the environment and the project-root .env file."""

    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    GROQ_API_KEY: str
    GROQ_MODEL: str = "llama-3.3-70b-versatile"
    EMBEDDING_MODEL: str = "BAAI/bge-small-en-v1.5"
    FASTEMBED_CACHE_DIR: str = ".cache/fastembed"
    CHROMA_DIR: str = "vectorstore"
    DOCS_DIR: str = "data/company_docs"
    CHUNK_SIZE: int = 800
    CHUNK_OVERLAP: int = 120
    TOP_K: int = 4
    RELEVANCE_THRESHOLD: float = 0.35
    RELATIVE_SCORE_MARGIN: float = 0.08
    MAX_SOURCES: int = 2
    COLLECTION_NAME: str = "company_docs"
    # Empty ADMIN_TOKEN disables every /api/documents endpoint.
    ADMIN_TOKEN: str = ""
    MAX_UPLOAD_KB: int = 1024

    @model_validator(mode="after")
    def resolve_directories(self) -> "Settings":
        """Resolve cache and data directories to absolute project-relative paths."""
        self.FASTEMBED_CACHE_DIR = str(
            (PROJECT_ROOT / self.FASTEMBED_CACHE_DIR).resolve()
        )
        self.CHROMA_DIR = str((PROJECT_ROOT / self.CHROMA_DIR).resolve())
        self.DOCS_DIR = str((PROJECT_ROOT / self.DOCS_DIR).resolve())
        return self


settings = Settings()
