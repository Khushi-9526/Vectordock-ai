"""Stage 1c: Qdrant collection bootstrap and hybrid vector upserting."""

from __future__ import annotations

from qdrant_client import QdrantClient, models

from src.config import settings
from src.ingestion.embedder import HybridEmbedder
from src.ingestion.parser import DocumentChunk


class QdrantHybridIndexer:
    DENSE_NAME = "dense"
    SPARSE_NAME = "bm25"

    def __init__(self, embedder: HybridEmbedder) -> None:
        self.embedder = embedder
        self.client = QdrantClient(
            url=settings.qdrant_url,
            api_key=settings.qdrant_api_key or None,
        )
        self.collection_name = settings.qdrant_collection

    def ensure_collection(self) -> None:
        """Create hybrid collection supporting dense cosine + sparse BM25 vectors."""
        if self.client.collection_exists(self.collection_name):
            return

        self.client.create_collection(
            collection_name=self.collection_name,
            vectors_config={
                self.DENSE_NAME: models.VectorParams(
                    size=settings.embedding_dim,
                    distance=models.Distance.COSINE,
                )
            },
            sparse_vectors_config={
                self.SPARSE_NAME: models.SparseVectorParams(
                    modifier=models.Modifier.IDF,
                )
            },
        )
        # Index metadata fields for fast filename & table-only filtering
        self.client.create_payload_index(
            collection_name=self.collection_name,
            field_name="filename",
            field_schema=models.PayloadSchemaType.KEYWORD,
        )
        self.client.create_payload_index(
            collection_name=self.collection_name,
            field_name="has_table",
            field_schema=models.PayloadSchemaType.BOOL,
        )

    def upsert_chunks(self, chunks: list[DocumentChunk]) -> int:
        if not chunks:
            return 0
        self.ensure_collection()

        texts = [c.text for c in chunks]
        dense_vecs = self.embedder.embed_dense(texts, task_type="RETRIEVAL_DOCUMENT")
        sparse_vecs = self.embedder.embed_sparse(texts)

        points = [
            models.PointStruct(
                id=chunk.id,
                vector={
                    self.DENSE_NAME: dense,
                    self.SPARSE_NAME: models.SparseVector(
                        indices=sparse.indices,
                        values=sparse.values,
                    ),
                },
                payload={
                    "filename": chunk.filename,
                    "page_number": chunk.page_number,
                    "chunk_index": chunk.chunk_index,
                    "section_title": chunk.section_title,
                    "has_table": chunk.has_table,
                    "token_count": chunk.token_count,
                    "text": chunk.text,
                },
            )
            for chunk, dense, sparse in zip(chunks, dense_vecs, sparse_vecs, strict=True)
        ]

        self.client.upsert(collection_name=self.collection_name, points=points, wait=True)
        return len(points)
