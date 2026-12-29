"""Stage 2a: Hybrid search combining Qdrant dense + BM25 sparse via RRF."""

from __future__ import annotations

from dataclasses import dataclass
from qdrant_client import QdrantClient, models

from src.config import settings
from src.ingestion.embedder import HybridEmbedder
from src.ingestion.indexer import QdrantHybridIndexer


@dataclass(slots=True)
class RetrievedChunk:
    id: str
    filename: str
    page_number: int
    section_title: str
    text: str
    has_table: bool
    rrf_score: float
    rerank_score: float | None = None


class HybridSearcher:
    def __init__(self, embedder: HybridEmbedder) -> None:
        self.embedder = embedder
        self.client = QdrantClient(
            url=settings.qdrant_url,
            api_key=settings.qdrant_api_key or None,
        )
        self.collection_name = settings.qdrant_collection

    def search(
        self,
        query: str,
        top_n: int = settings.retrieval_top_n,
        filename_filter: str | None = None,
        tables_only: bool = False,
    ) -> list[RetrievedChunk]:
        """Run parallel dense + BM25 prefetch queries and fuse via RRF."""
        dense_q, sparse_q = self.embedder.embed_query(query)

        must_conditions: list[models.Condition] = []
        if filename_filter:
            must_conditions.append(
                models.FieldCondition(
                    key="filename",
                    match=models.MatchValue(value=filename_filter),
                )
            )
        if tables_only:
            must_conditions.append(
                models.FieldCondition(
                    key="has_table",
                    match=models.MatchValue(value=True),
                )
            )
        query_filter = models.Filter(must=must_conditions) if must_conditions else None

        response = self.client.query_points(
            collection_name=self.collection_name,
            prefetch=[
                models.Prefetch(
                    query=dense_q,
                    using=QdrantHybridIndexer.DENSE_NAME,
                    limit=top_n * 2,
                    filter=query_filter,
                ),
                models.Prefetch(
                    query=models.SparseVector(
                        indices=sparse_q.indices,
                        values=sparse_q.values,
                    ),
                    using=QdrantHybridIndexer.SPARSE_NAME,
                    limit=top_n * 2,
                    filter=query_filter,
                ),
            ],
            query=models.FusionQuery(fusion=models.Fusion.RRF),
            limit=top_n,
            with_payload=True,
        )

        results: list[RetrievedChunk] = []
        for point in response.points:
            payload = point.payload or {}
            results.append(
                RetrievedChunk(
                    id=str(point.id),
                    filename=str(payload.get("filename", "")),
                    page_number=int(payload.get("page_number", 0)),
                    section_title=str(payload.get("section_title", "")),
                    text=str(payload.get("text", "")),
                    has_table=bool(payload.get("has_table", False)),
                    rrf_score=float(point.score),
                )
            )
        return results
