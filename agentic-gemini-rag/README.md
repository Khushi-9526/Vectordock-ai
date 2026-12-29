# Agentic Gemini RAG (Weeks 1–4 Complete)

Production-grade **Multi-Modal Agentic RAG** system featuring layout-aware PDF ingestion, hybrid dense + sparse retrieval, FlashRank re-ranking, LangGraph conditional routing with inline citations, Ragas automated evaluation, FastAPI SSE streaming, and a split-screen Streamlit UI.

## Architecture Flow

```text
PDFs / Manuals ──▶ PyMuPDF4LLM (Markdown + intact tables + page metadata)
                         │
                         ▼
       gemini-embedding-2 (dense) + fastembed BM25 (sparse) ──▶ Qdrant
                         │
                         ▼
User Query ──▶ Hybrid RRF (Top 15) ──▶ FlashRank (Top 4)
                         │
                         ▼
           LangGraph: grade_relevance node
            ├── Relevant      ──▶ generate (inline [Doc, p.X] citations)
            └── Not Relevant  ──▶ web_search (Tavily/Google) OR safe refusal
                         │
                         ▼
          FastAPI SSE Streaming (/chat) ──▶ Split-Screen Streamlit UI
```

## Quick Start (Docker Compose)

```bash
cp .env.example .env
# Add GEMINI_API_KEY (and optional TAVILY_API_KEY) to .env
docker compose up --build
```

- **FastAPI Docs:** http://localhost:8000/docs
- **Streamlit UI:** http://localhost:8501
- **Qdrant Dashboard:** http://localhost:6333/dashboard

## Run Automated Evaluation (Week 3)

```bash
python evals/run_ragas.py --dataset data/eval_dataset.json
pytest tests/ -v
```
