"""Stage 1a: Layout-aware PDF parsing and table-preserving chunking."""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from pathlib import Path

import pymupdf4llm
import tiktoken

from src.config import settings


@dataclass(slots=True)
class DocumentChunk:
    id: str
    filename: str
    page_number: int
    chunk_index: int
    section_title: str
    text: str
    has_table: bool
    token_count: int


TABLE_BLOCK_RE = re.compile(
    r"(?:^\|.*\|\s*\n)(?:^\|[\s:\-|]+\|\s*\n)(?:^\|.*\|\s*(?:\n|$))+",
    re.MULTILINE,
)
HEADING_RE = re.compile(r"^#{1,3}\s+(.+)$", re.MULTILINE)


def _token_len(text: str, enc: tiktoken.Encoding) -> int:
    return len(enc.encode(text))


def _split_preserving_tables(markdown: str) -> list[tuple[str, bool]]:
    """Split a page into alternating prose blocks and intact Markdown tables."""
    segments: list[tuple[str, bool]] = []
    cursor = 0
    for match in TABLE_BLOCK_RE.finditer(markdown):
        if match.start() > cursor:
            prose = markdown[cursor : match.start()].strip()
            if prose:
                segments.append((prose, False))
        table = match.group(0).strip()
        if table:
            segments.append((table, True))
        cursor = match.end()

    tail = markdown[cursor:].strip()
    if tail:
        segments.append((tail, False))
    return segments


def chunk_page_markdown(
    markdown: str,
    filename: str,
    page_number: int,
    max_tokens: int = settings.chunk_size_tokens,
    overlap_tokens: int = settings.chunk_overlap_tokens,
) -> list[DocumentChunk]:
    """Chunk page Markdown while keeping Markdown tables intact inside a single chunk."""
    enc = tiktoken.get_encoding("cl100k_base")
    heading_match = HEADING_RE.search(markdown)
    current_section = heading_match.group(1).strip() if heading_match else f"Page {page_number}"

    segments = _split_preserving_tables(markdown)
    chunks: list[DocumentChunk] = []
    buffer: list[str] = []
    buffer_tokens = 0
    buffer_has_table = False

    def flush() -> None:
        nonlocal buffer, buffer_tokens, buffer_has_table
        if not buffer:
            return
        content = "\n\n".join(buffer).strip()
        if content:
            chunks.append(
                DocumentChunk(
                    id=str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{filename}:p{page_number}:c{len(chunks)}")),
                    filename=filename,
                    page_number=page_number,
                    chunk_index=len(chunks),
                    section_title=current_section,
                    text=content,
                    has_table=buffer_has_table,
                    token_count=_token_len(content, enc),
                )
            )
        buffer = []
        buffer_tokens = 0
        buffer_has_table = False

    for block, is_table in segments:
        if not is_table:
            h_matches = HEADING_RE.findall(block)
            if h_matches:
                current_section = h_matches[-1].strip()

        block_tokens = _token_len(block, enc)
        if buffer and (buffer_tokens + block_tokens > max_tokens):
            tail_prose = buffer[-1] if not buffer_has_table else ""
            flush()
            if tail_prose and overlap_tokens > 0 and _token_len(tail_prose, enc) <= overlap_tokens:
                buffer.append(tail_prose)
                buffer_tokens = _token_len(tail_prose, enc)

        if is_table and block_tokens > max_tokens:
            flush()
            buffer = [block]
            buffer_tokens = block_tokens
            buffer_has_table = True
            flush()
        else:
            buffer.append(block)
            buffer_tokens += block_tokens
            buffer_has_table = buffer_has_table or is_table

    flush()
    return chunks


def parse_pdf(pdf_path: Path) -> list[DocumentChunk]:
    """Parse a PDF using PyMuPDF4LLM with page_chunks=True to preserve page metadata."""
    page_docs = pymupdf4llm.to_markdown(
        str(pdf_path),
        page_chunks=True,
        write_images=False,
        table_strategy="lines_strict",
    )

    all_chunks: list[DocumentChunk] = []
    for page in page_docs:
        page_num = int(page.get("metadata", {}).get("page", 0)) + 1
        md_text = page.get("text", "").strip()
        if not md_text:
            continue
        all_chunks.extend(
            chunk_page_markdown(
                markdown=md_text,
                filename=pdf_path.name,
                page_number=page_num,
            )
        )
    return all_chunks
