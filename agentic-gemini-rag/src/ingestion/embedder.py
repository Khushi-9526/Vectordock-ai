"""Stage 1b: Dual embedding generation (Dense Gemini + Sparse BM25)."""

from __future__ import annotations

from dataclasses import dataclass
from google import genai
from google.genai import types
from fastembed import SparseTextEmbedding

from src.config import settings


@dataclass(slots=True)
class SparseVectorData:
    indices: list[int]
    values: list[float]


class HybridEmbedder:
    """Produces dense semantic vectors and sparse lexical BM25 vectors."""

    def __init__(self) -> None:
        if not settings.gemini_api_key:
            raise ValueError("GEMINI_API_KEY is not set. Add it to your .env file.")
        self.client = genai.Client(api_key=settings.gemini_api_key)
        self.dense_model = settings.embedding_model
        self.dense_dim = settings.embedding_dim
        self.sparse_model = SparseTextEmbedding(model_name="Qdrant/bm25")

    def embed_dense(self, texts: list[str], task_type: str = "RETRIEVAL_DOCUMENT") -> list[list[float]]:
        """Generate one dense embedding per chunk using gemini-embedding-2."""
        vectors: list[list[float]] = []
        for text in texts:
            response = self.client.models.embed_content(
                model=self.dense_model,
                contents=text,
                config=types.EmbedContentConfig(
                    task_type=task_type,
                    output_dimensionality=self.dense_dim,
                ),
            )
            vectors.append(list(response.embeddings[0].values))
        return vectors

    def embed_sparse(self, texts: list[str]) -> list[SparseVectorData]:
        """Generate BM25 sparse term vectors for exact keyword & part-number matching."""
        sparse_outputs = list(self.sparse_model.embed(texts))
        return [
            SparseVectorData(
                indices=vec.indices.tolist(),
                values=vec.values.tolist(),
            )
            for vec in sparse_outputs
        ]

    def embed_query(self, query: str) -> tuple[list[float], SparseVectorData]:
        dense = self.embed_dense([query], task_type="RETRIEVAL_QUERY")[0]
        sparse = list(self.sparse_model.query_embed([query]))[0]
        return dense, SparseVectorData(
            indices=sparse.indices.tolist(),
            values=sparse.values.tolist(),
        )
