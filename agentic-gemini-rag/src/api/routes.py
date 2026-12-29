"""Stage 4b: FastAPI routes for ingestion and streaming agent chat."""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from typing import AsyncGenerator

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from src.agent.graph import rag_agent
from src.api.schemas import ChatRequest
from src.config import settings
from src.ingestion.embedder import HybridEmbedder
from src.ingestion.indexer import QdrantHybridIndexer
from src.ingestion.parser import parse_pdf

router = APIRouter()


@router.post("/ingest")
async def ingest_pdf(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")
    settings.raw_pdf_dir.mkdir(parents=True, exist_ok=True)
    dest = settings.raw_pdf_dir / Path(file.filename).name
    with dest.open("wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    chunks = parse_pdf(dest)
    embedder = HybridEmbedder()
    indexer = QdrantHybridIndexer(embedder)
    count = indexer.upsert_chunks(chunks)
    return {"filename": dest.name, "chunks_indexed": count}


@router.post("/chat")
async def chat_stream(req: ChatRequest):
    async def event_stream() -> AsyncGenerator[str, None]:
        result = rag_agent.invoke({"query": req.query})
        meta = {
            "type": "meta",
            "route": result.get("route"),
            "relevance_score": result.get("relevance_score", 0.0),
            "citations": result.get("citations", []),
            "web_results": result.get("web_results", []),
        }
        yield f"data: {json.dumps(meta)}\n\n"
        answer = result.get("answer", "")
        for token in answer.split(" "):
            yield f"data: {json.dumps({'type': 'token', 'text': token + ' '})}\n\n"
        yield f"data: {json.dumps({'type': 'done'})}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")
