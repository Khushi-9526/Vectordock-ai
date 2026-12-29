"""Week 1 end-to-end runner: ingest PDFs -> hybrid search (15) -> FlashRank (4)."""

from __future__ import annotations

import argparse
from rich.console import Console
from rich.table import Table

from src.config import settings
from src.ingestion.embedder import HybridEmbedder
from src.ingestion.indexer import QdrantHybridIndexer
from src.ingestion.parser import parse_pdf
from src.retrieval.hybrid_search import HybridSearcher
from src.retrieval.reranker import FlashRankReranker

console = Console()


def ingest_all() -> None:
    pdf_files = sorted(settings.raw_pdf_dir.glob("*.pdf"))
    if not pdf_files:
        console.print(f"[yellow]No PDFs found in {settings.raw_pdf_dir}. Add 3–5 PDFs first.[/yellow]")
        return

    embedder = HybridEmbedder()
    indexer = QdrantHybridIndexer(embedder)

    total_chunks = 0
    for pdf in pdf_files:
        chunks = parse_pdf(pdf)
        count = indexer.upsert_chunks(chunks)
        total_chunks += count
        table_chunks = sum(1 for c in chunks if c.has_table)
        console.print(f"[green]Indexed[/green] {pdf.name}: {count} chunks ({table_chunks} with tables)")

    console.print(f"[bold]Done.[/bold] Total chunks upserted into Qdrant: {total_chunks}")


def run_query(query: str) -> None:
    embedder = HybridEmbedder()
    searcher = HybridSearcher(embedder)
    reranker = FlashRankReranker()

    candidates = searcher.search(query, top_n=settings.retrieval_top_n)
    top4 = reranker.rerank(query, candidates, top_k=settings.rerank_top_k)

    table = Table(title=f"Top {len(top4)} Re-Ranked Chunks (from {len(candidates)} RRF candidates)")
    table.add_column("Rank", justify="right")
    table.add_column("Source")
    table.add_column("Page", justify="right")
    table.add_column("Table")
    table.add_column("RRF", justify="right")
    table.add_column("FlashRank", justify="right")
    table.add_column("Snippet")

    for i, item in enumerate(top4, start=1):
        table.add_row(
            str(i),
            item.filename,
            str(item.page_number),
            "Yes" if item.has_table else "No",
            f"{item.rrf_score:.4f}",
            f"{(item.rerank_score or 0.0):.4f}",
            item.text[:100].replace("\n", " ") + "…",
        )
    console.print(table)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Week 1 RAG Ingestion & Hybrid Retrieval")
    parser.add_argument("--ingest", action="store_true", help="Parse and upsert all PDFs in data/raw_pdfs/")
    parser.add_argument("--query", type=str, help="Run hybrid search + FlashRank re-ranking")
    args = parser.parse_args()

    if args.ingest:
        ingest_all()
    if args.query:
        run_query(args.query)
    if not args.ingest and not args.query:
        parser.print_help()
