"""Stage 2b: Cross-encoder re-ranking via FlashRank (Top 15 -> Top 4)."""

from __future__ import annotations

from flashrank import Ranker, RerankRequest

from src.config import settings
from src.retrieval.hybrid_search import RetrievedChunk


class FlashRankReranker:
    """Lightweight local CPU cross-encoder that promotes exact factual matches."""

    def __init__(self, model_name: str = settings.flashrank_model) -> None:
        self.ranker = Ranker(model_name=model_name, cache_dir="/tmp/flashrank_cache")

    def rerank(
        self,
        query: str,
        candidates: list[RetrievedChunk],
        top_k: int = settings.rerank_top_k,
    ) -> list[RetrievedChunk]:
        if not candidates:
            return []

        passages = [
            {
                "id": item.id,
                "text": f"[{item.filename} | Page {item.page_number} | {item.section_title}]\n{item.text}",
                "meta": {"orig": item},
            }
            for item in candidates
        ]

        request = RerankRequest(query=query, passages=passages)
        ranked = self.ranker.rerank(request)

        output: list[RetrievedChunk] = []
        for entry in ranked[:top_k]:
            orig: RetrievedChunk = entry["meta"]["orig"]
            orig.rerank_score = float(entry["score"])
            output.append(orig)
        return output
