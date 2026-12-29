"""Stage 3c: LangGraph node implementations with Gemini + structured outputs."""

from __future__ import annotations

import json
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from src.agent.prompts import GENERATION_SYSTEM_PROMPT, GRADER_SYSTEM_PROMPT
from src.agent.state import AgentState
from src.config import settings
from src.ingestion.embedder import HybridEmbedder
from src.retrieval.hybrid_search import HybridSearcher
from src.retrieval.reranker import FlashRankReranker


class RelevanceVerdict(BaseModel):
    score: float = Field(ge=0.0, le=1.0)
    is_relevant: bool
    route: str
    reason: str


class CitedResponse(BaseModel):
    answer: str
    grounded: bool
    cited_ids: list[str]


_embedder = HybridEmbedder()
_searcher = HybridSearcher(_embedder)
_reranker = FlashRankReranker()
_client = genai.Client(api_key=settings.gemini_api_key)


def retrieve_node(state: AgentState) -> AgentState:
    query = state["query"]
    candidates = _searcher.search(query, top_n=settings.retrieval_top_n)
    top4 = _reranker.rerank(query, candidates, top_k=settings.rerank_top_k)
    return {"documents": top4}


def grade_relevance_node(state: AgentState) -> AgentState:
    docs = state.get("documents", [])
    if not docs:
        return {"relevance_score": 0.0, "is_relevant": False, "route": "refuse"}

    context = "\n\n".join(
        f"[{i}] {d.filename} (Page {d.page_number}):\n{d.text}"
        for i, d in enumerate(docs, start=1)
    )
    resp = _client.models.generate_content(
        model="gemini-2.5-flash",
        contents=f"Query: {state['query']}\n\nContext:\n{context}",
        config=types.GenerateContentConfig(
            system_instruction=GRADER_SYSTEM_PROMPT,
            response_mime_type="application/json",
            response_schema=RelevanceVerdict,
        ),
    )
    verdict = RelevanceVerdict.model_validate_json(resp.text)
    route = verdict.route if verdict.route in {"documents", "web_search", "refuse"} else "refuse"
    return {
        "relevance_score": verdict.score,
        "is_relevant": verdict.is_relevant,
        "route": route,
    }


def web_search_node(state: AgentState) -> AgentState:
    """Fallback web search via Gemini Google Search grounding."""
    resp = _client.models.generate_content(
        model="gemini-2.5-flash",
        contents=state["query"],
        config=types.GenerateContentConfig(
            tools=[types.Tool(google_search=types.GoogleSearch())],
        ),
    )
    web_results: list[dict[str, str]] = []
    grounding = resp.candidates[0].grounding_metadata if resp.candidates else None
    if grounding and grounding.grounding_chunks:
        for ch in grounding.grounding_chunks:
            if ch.web and ch.web.uri:
                web_results.append({"title": ch.web.title or ch.web.uri, "url": ch.web.uri})
    return {"web_results": web_results, "answer": resp.text or ""}


def generate_node(state: AgentState) -> AgentState:
    docs = state.get("documents", [])
    context = "\n\n".join(
        f"[{i}] {d.filename} (Page {d.page_number}, {d.section_title}):\n{d.text}"
        for i, d in enumerate(docs, start=1)
    )
    resp = _client.models.generate_content(
        model="gemini-2.5-flash",
        contents=f"Question: {state['query']}\n\nVerified Context:\n{context}",
        config=types.GenerateContentConfig(
            system_instruction=GENERATION_SYSTEM_PROMPT,
            response_mime_type="application/json",
            response_schema=CitedResponse,
        ),
    )
    parsed = CitedResponse.model_validate(json.loads(resp.text))
    citations = [
        {
            "label": f"[{i}]",
            "filename": d.filename,
            "page_number": d.page_number,
            "score": d.rerank_score or d.rrf_score,
            "excerpt": d.text[:260],
        }
        for i, d in enumerate(docs, start=1)
    ]
    return {"answer": parsed.answer, "citations": citations}


def refuse_node(state: AgentState) -> AgentState:
    return {
        "answer": "I cannot answer this reliably because the indexed documents do not contain supporting evidence for this request.",
        "citations": [],
        "refusal_reason": "Insufficient relevance after grade_relevance guardrail check.",
    }
