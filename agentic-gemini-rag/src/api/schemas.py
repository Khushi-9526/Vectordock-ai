"""Stage 4a: Pydantic schemas for FastAPI endpoints."""

from pydantic import BaseModel, Field


class CitationOut(BaseModel):
    label: str
    filename: str
    page_number: int
    score: float
    excerpt: str


class ChatRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    allow_web_fallback: bool = True


class ChatResponse(BaseModel):
    answer: str
    route: str
    relevance_score: float
    citations: list[CitationOut]
