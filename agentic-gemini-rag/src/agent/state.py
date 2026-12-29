"""Stage 3a: LangGraph state schema for agentic RAG workflow."""

from __future__ import annotations

from typing import Literal, TypedDict
from src.retrieval.hybrid_search import RetrievedChunk


class AgentState(TypedDict, total=False):
    query: str
    documents: list[RetrievedChunk]
    relevance_score: float
    is_relevant: bool
    route: Literal["documents", "web_search", "refuse", "clarify"]
    web_results: list[dict[str, str]]
    answer: str
    citations: list[dict[str, object]]
    refusal_reason: str | None
