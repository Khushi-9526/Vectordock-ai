# 🚢 VectorDock-ai

**An Agentic Multimodal RAG Platform powered by Google Gemini, LangGraph, and Qdrant.**

VectorDock ingests complex, multi-page PDFs (preserving tables and charts), indexes them using hybrid dense + sparse vector search, and deploys a self-correcting LangGraph agent that answers questions with strict, verifiable page citations.

### ✨ Key Engineering Highlights
- **Multimodal Ingestion:** Parses layouts, tables, and visual elements cleanly with `PyMuPDF4LLM` and `gemini-embedding-2`.
- **Hybrid Retrieval + Re-Ranking:** Combines Qdrant semantic vectors with BM25 keyword search, refined via `FlashRank`.
- **Self-Correcting Agent:** Uses `LangGraph` to grade retrieved context, fall back to web search when data is missing, and prevent hallucinations.
- **Verified Citations:** Enforces Pydantic structured outputs via `Gemini API` to link every claim to an exact filename and page number.
- **Evaluated & Containerized:** Benchmarked with `Ragas` and packaged via `Docker Compose` with a `FastAPI` backend and `Streamlit` UI.

---

## Architecture Overview

```text
Complex PDFs / Manuals / Papers
            │
            ▼
  Layout-Aware Parser (PyMuPDF4LLM / Gemini Multimodal)
  ├── Preserves intact GFM Markdown tables (never splits mid-row)
  └── Retains filename, section title, and exact page metadata
            │
            ▼
  Dual Indexing Pipeline
  ├── Dense Vectors:  gemini-embedding-2 (768-d, Cosine similarity)
  └── Sparse Vectors: BM25 lexical term index (part numbers, codes, formulas)
            │
            ▼
  Two-Stage Hybrid Retrieval
  ├── Stage 1: Reciprocal Rank Fusion (RRF, k=60) ──▶ Top 15 candidates
  └── Stage 2: Cross-Encoder Re-Ranking (FlashRank / Gemini) ──▶ Top 4 chunks
            │
            ▼
  Self-Correcting Agent (Retrieve ──▶ Grade Relevance ──▶ Route)
  ├── Relevant       ──▶ Generate grounded answer with inline [1], [2] citations
  ├── Missing/Public ──▶ Web search fallback with grounded URL citations
  ├── Ambiguous      ──▶ Ask targeted clarifying question
  └── Unsupported    ──▶ Refuse safely (hallucination guardrail)
            │
            ▼
  Split-Screen Streaming UI (SSE) + Automated Evaluation Suite (30 Q&A pairs)
```

---

## Application Views (Web Workbench)

The interactive web application (**vectordock-ai**) runs on React + Vite + Express with server-side Gemini API integration:

1. **Overview (`Pipeline`)** — Live index summary (documents, parsed pages, preserved tables, dense + sparse chunks, golden eval count) and direct navigation across all four stages.
2. **Agent Chat** — Split-screen SSE streaming research chat paired with a live **Cited Source Viewer** and step-by-step **Agent State Execution** trace (`retrieve` → `grade_relevance` → `generate` / `web_search` / `clarify` / `refuse`). Clicking any inline citation opens the exact source page, intact table, and confidence scores.
3. **Documents** — Upload custom `.pdf`, `.md`, `.txt`, or image files (`.png`, `.jpg`, `.webp`) or index the 3 bundled sample documents. Inspect **Parsed Pages** (rendered or raw Markdown), **Extracted Tables**, and **Indexed Chunks** with BM25 sparse term weights and dense vector previews.
4. **Search Lab** — Compare **Hybrid RRF**, **Dense Only**, and **BM25 Only** modes side by side. Tune dense/sparse weight (`α`), Stage 1 candidate pool size (default `15`), Stage 2 final cutoff (default `4`), table-only filtering, and document filters. Inspect rank deltas (`RRF → Final`) across all candidates.
5. **Evaluations** — Run the automated evaluation harness on `8`, `16`, or all `30` golden Q&A pairs comparing **Baseline Dense-Only (Top 4)** against **Hybrid RRF + Re-Ranking (Top 15 → Top 4)** across **Faithfulness**, **Answer Relevance**, **Context Precision**, **Hit@4**, and **Refusal Accuracy**.

---

## Bundled Sample Corpus

Three multi-page sample documents are included so the pipeline can be tested immediately without hunting for files:

| Document | Category | Pages | Tables | Notable Stress Tests |
| --- | --- | ---: | ---: | --- |
| `Apex_Robotics_FY2025_Annual_Report.pdf` | Financial Report | 4 | 3 | `Q4 FY25`, `gross margin 48.2%`, segment backlog, debt covenant `2.1x`, `DRV-7C` |
| `HX-4000_Hydraulic_Controller_Manual.pdf` | Technical Manual | 4 | 3 | `HX-4000-B7`, `P/N 8842-R3`, `SEAL-V4-VITON`, `42.5 ± 0.8 N·m`, fault codes `E-407`, `E-212` |
| `SolidState_Electrolyte_Thermal_Study_2025.pdf` | Research Paper | 4 | 3 | `Li6PS5Cl`, `LLZO`, `LGPS`, conductivity at `60°C`, `R_ct`, thermal onset `T1/T2/T3` |

---

## Automated Evaluation Dataset

The golden benchmark (`src/data/evalDataset.ts` and `agentic-gemini-rag/data/eval_dataset.json`) contains **30 curated Q&A pairs**:

- **Table Lookup (8)** — Multi-column P&L figures, variant matrices, EIS conductivity, and cycling stability tables.
- **Exact Codes & Acronyms (8)** — Part numbers (`P/N 8842-R3`, `P/N 5509-T1`), fault codes (`E-407`, `E-212`, `E-601`), board revisions, and dry-room tolerances.
- **Multi-Hop Reasoning (8)** — Cross-page calculations and comparisons requiring synthesis across multiple sections.
- **Out-of-Scope Refusals (6)** — Unanswerable private queries (dividends, phone numbers, executive names, checksums, patent counts) designed to verify hallucination guardrails.

Run the benchmark directly from the **Evaluations** tab in the web app or via `agentic-gemini-rag/evals/run_ragas.py` in Python. Results from the web app are persisted to `data/last_eval.json`.

---

## Tech Stack

| Layer | Web Workbench (Root App) | Python / Docker Stack (`agentic-gemini-rag/`) |
| --- | --- | --- |
| **Document Parsing** | Gemini Multimodal Layout Parser (`gemini-helium`) + Table-Safe Chunker | `PyMuPDF4LLM` (`table_strategy="lines_strict"`) |
| **Dense Embeddings** | `gemini-embedding-2` (768-d, cosine) | `gemini-embedding-2` (`google-genai`) |
| **Sparse Retrieval** | Custom BM25 tokenizer preserving codes, formulas & hyphenated sub-parts | `fastembed` (`Qdrant/bm25`) |
| **Vector Store** | Persistent local JSON index (`data/week1_index.json`) | `Qdrant` (named dense + sparse vectors, IDF modifier) |
| **Re-Ranking** | Cross-encoder scoring (`gemini-3.5-flash-lite`, Top 15 → Top 4) | `FlashRank` (`ms-marco-MiniLM-L-12-v2`) |
| **Agent Orchestration** | State machine (`retrieve` → `grade_relevance` → route → SSE stream) | `LangGraph` + `Pydantic` structured outputs |
| **Web Fallback** | Gemini Google Search grounding (`url_citation` annotations) | Gemini Google Search / Tavily |
| **Evaluation** | Live judge (`Faithfulness`, `Answer Relevance`, `Context Precision`, `Hit@4`, `Refusal`) | `Ragas` (`evals/run_ragas.py`) |
| **Backend & UI** | `Express` + `React 19` + `Vite` + `Tailwind CSS v4` | `FastAPI` (SSE) + `Streamlit` split-screen UI |
| **Deployment** | Node.js (`npm run build && npm start`) | `Dockerfile` + `docker-compose.yml` |

---

## Repository Structure

```text
.
├── server.ts                       # Express API server + Vite middleware
├── server/
│   ├── ragEngine.ts                # Parsing, table-safe chunking, BM25, Gemini embeddings & RRF hybrid search
│   ├── agentEngine.ts              # Agent workflow, relevance grader, web fallback, guardrails & SSE stream
│   └── evalEngine.ts               # Automated Baseline vs. Hybrid+Re-Rank benchmark runner
├── src/
│   ├── App.tsx                     # Top navigation shell (Agent Chat, Documents, Search Lab, Evaluations)
│   ├── index.css                   # Tailwind CSS v4 theme & GFM Markdown table styles
│   ├── types/rag.ts                # Shared TypeScript interfaces
│   ├── data/
│   │   ├── sampleDocs.ts           # 3 bundled multi-page sample documents
│   │   └── evalDataset.ts          # 30 golden Q&A evaluation pairs
│   └── components/
│       ├── PipelineView.tsx        # Overview & live index summary
│       ├── AgentChatView.tsx       # Split-screen streaming chat + cited source viewer + trace
│       ├── DocumentsView.tsx       # Corpus browser, page viewer, table explorer & chunk vectors
│       ├── SearchLabView.tsx       # Interactive Hybrid RRF vs. Dense vs. BM25 retrieval lab
│       ├── EvaluationsView.tsx     # Benchmark runner, metric comparisons & 30-case explorer
│       ├── UploadDialog.tsx        # Drag-and-drop PDF / image / Markdown ingestion modal
│       └── MarkdownRenderer.tsx    # Safe GFM Markdown & table renderer
├── agentic-gemini-rag/             # Standalone Python / FastAPI / LangGraph / Qdrant / Streamlit stack
│   ├── Dockerfile
│   ├── docker-compose.yml
│   ├── pyproject.toml
│   ├── data/
│   │   ├── raw_pdfs/
│   │   └── eval_dataset.json
│   ├── src/
│   │   ├── config.py
│   │   ├── ingestion/              # parser.py, embedder.py, indexer.py
│   │   ├── retrieval/              # hybrid_search.py, reranker.py
│   │   ├── agent/                  # state.py, prompts.py, nodes.py, graph.py
│   │   └── api/                    # main.py, routes.py, schemas.py
│   ├── ui/app.py                   # Streamlit split-screen chat + source viewer
│   ├── evals/run_ragas.py          # Ragas evaluation script
│   ├── scripts/run_week1.py        # CLI ingestion & hybrid retrieval demo
│   └── tests/                      # test_parser.py, test_agent.py
├── .env.example
├── .gitignore                      # Ignores .env*, data/week1_index.json, data/last_eval.json
├── LICENSE                         # Apache License 2.0
├── README.md
└── package.json
```

---

## Quick Start

### 1. Run the Interactive Web Workbench

**Prerequisites:** Node.js 20+ and a Gemini API key.

```bash
# Install dependencies
npm install

# Configure environment variables
cp .env.example .env
# Set GEMINI_API_KEY in .env

# Start development server (Express + Vite on http://localhost:3000)
npm run dev
```

For production:

```bash
npm run build
npm start
```

### 2. Run the Standalone Python + Docker Stack (`agentic-gemini-rag/`)

```bash
cd agentic-gemini-rag
cp .env.example .env
# Add GEMINI_API_KEY to .env

# Start Qdrant, FastAPI, and Streamlit together
docker compose up --build
```

Services:
- **FastAPI Docs:** `http://localhost:8000/docs`
- **Streamlit UI:** `http://localhost:8501`
- **Qdrant Dashboard:** `http://localhost:6333/dashboard`

Run Python tests and Ragas evaluation locally:

```bash
uv venv && source .venv/bin/activate
uv pip install -e ".[dev]"
pytest tests/ -v
python evals/run_ragas.py --dataset data/eval_dataset.json
```

---

## Environment Variables

Configure these in `.env` (never commit secrets — `.env*` and local runtime files `data/week1_index.json` / `data/last_eval.json` are ignored via `.gitignore`):

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes | Server-side key for document parsing, `gemini-embedding-2`, re-ranking, agent generation, and evaluation judging. |
| `APP_URL` | Optional | Public URL where the web app is hosted. |
| `TAVILY_API_KEY` | Optional (Python stack) | Optional Tavily API key for web search fallback in `agentic-gemini-rag/`. |
| `QDRANT_URL` | Python stack | Qdrant server URL (default `http://localhost:6333`). |
| `QDRANT_API_KEY` | Optional | API key for managed Qdrant Cloud instances. |
| `QDRANT_COLLECTION` | Optional | Qdrant collection name (default `week1_hybrid_docs`). |

---

## Web Workbench API Reference

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/index` | Returns corpus stats, indexed documents, sample catalog, and index config. |
| `POST` | `/api/samples/ingest` | Parses, chunks, and indexes the 3 bundled sample documents with dense + BM25 vectors. |
| `POST` | `/api/documents/upload` | Accepts `{ filename, mimeType, base64Data \| textContent }`, parses, embeds, and indexes. |
| `GET` | `/api/documents/:id/chunks` | Returns chunks, sparse term weights, and dense vector previews for a document. |
| `DELETE` | `/api/documents/:id` | Removes a document and its indexed chunks. |
| `POST` | `/api/search` | Executes `hybrid`, `dense`, or `sparse` retrieval with configurable `alpha`, `rrfK`, `candidateLimit`, `topK`, and re-ranking. |
| `POST` | `/api/chat` | SSE streaming endpoint running `retrieve` → `grade_relevance` → `generate` / `web_search` / `clarify` / `refuse`. |
| `GET` | `/api/eval/dataset` | Returns all 30 golden Q&A evaluation cases. |
| `GET` | `/api/eval/latest` | Returns the most recent persisted evaluation summary. |
| `POST` | `/api/eval/run` | Runs Baseline Dense vs. Hybrid RRF + Re-Rank evaluation (`{ limit: 8 \| 16 \| 30 }`). |

---

## Verification

```bash
# Type-check and build the web app
npm run lint
npm run build

# Syntax-check the Python modules
python3 -m py_compile \
  agentic-gemini-rag/src/config.py \
  agentic-gemini-rag/src/ingestion/*.py \
  agentic-gemini-rag/src/retrieval/*.py \
  agentic-gemini-rag/src/agent/*.py \
  agentic-gemini-rag/src/api/*.py \
  agentic-gemini-rag/ui/app.py \
  agentic-gemini-rag/evals/run_ragas.py \
  agentic-gemini-rag/tests/*.py
```

---

## License

Licensed under the [Apache License 2.0](./LICENSE).
