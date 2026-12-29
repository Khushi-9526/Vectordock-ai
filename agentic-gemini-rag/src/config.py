"""Central configuration for Week 1 ingestion and hybrid retrieval."""

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # API & Vector Store
    gemini_api_key: str = ""
    qdrant_url: str = "http://localhost:6333"
    qdrant_api_key: str | None = None
    qdrant_collection: str = "week1_hybrid_docs"

    # Embedding & Chunking
    embedding_model: str = "gemini-embedding-2"
    embedding_dim: int = 768
    chunk_size_tokens: int = 450
    chunk_overlap_tokens: int = 60

    # Retrieval & Re-ranking (Week 1: Top 15 -> Top 4)
    retrieval_top_n: int = 15
    rerank_top_k: int = 4
    flashrank_model: str = "ms-marco-MiniLM-L-12-v2"

    # Paths
    raw_pdf_dir: Path = Path("data/raw_pdfs")


settings = Settings()
