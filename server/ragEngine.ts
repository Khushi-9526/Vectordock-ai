import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import type {
  ExtractedTable,
  IndexedChunk,
  IndexedDocument,
  ParsedPage,
  SearchRequest,
  SearchResponse,
  SearchResultItem,
  SparseTermWeight,
} from '../src/types/rag.ts';

const INDEX_DIR = path.resolve(process.cwd(), 'data');
const INDEX_FILE = path.join(INDEX_DIR, 'week1_index.json');

export const QDRANT_CONFIG = {
  collectionName: 'week1_hybrid_docs',
  denseVectorName: 'dense',
  sparseVectorName: 'bm25',
  distance: 'Cosine',
  chunkSizeTokens: 420,
  chunkOverlapTokens: 50,
  retrievalTopN: 15,
  rerankTopK: 4,
};

export const EMBEDDING_MODEL = 'gemini-embedding-2';
export const PARSER_MODEL = 'gemini-helium';
export const RERANK_MODEL = 'gemini-3.5-flash-lite';
export const TARGET_EMBEDDING_DIM = 768;

export interface StoredIndex {
  documents: IndexedDocument[];
  chunks: IndexedChunk[];
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'any', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new', 'now', 'old',
  'see', 'two', 'way', 'who', 'did', 'its', 'let', 'put', 'say', 'she', 'too', 'use', 'that',
  'this', 'with', 'from', 'they', 'have', 'been', 'will', 'more', 'when', 'what', 'were',
  'your', 'also', 'into', 'than', 'then', 'them', 'some', 'only', 'over', 'such', 'about',
  'which', 'their', 'there', 'these', 'those', 'where', 'while', 'would', 'could', 'should',
  'does', 'being', 'between', 'after', 'before', 'during', 'under', 'above', 'each', 'other',
  'both', 'most', 'very', 'just', 'per',
]);

export function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function loadIndex(): StoredIndex {
  try {
    if (fs.existsSync(INDEX_FILE)) {
      const raw = fs.readFileSync(INDEX_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as StoredIndex;
      if (Array.isArray(parsed.documents) && Array.isArray(parsed.chunks)) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not load persisted index, starting fresh:', err);
  }
  return { documents: [], chunks: [] };
}

export function saveIndex(store: StoredIndex): void {
  if (!fs.existsSync(INDEX_DIR)) {
    fs.mkdirSync(INDEX_DIR, { recursive: true });
  }
  fs.writeFileSync(INDEX_FILE, JSON.stringify(store), 'utf-8');
}

/** Tokenize text while preserving part numbers (hx-4000-b7), formulas (li6ps5cl), codes (e-407), and percentages. */
export function tokenizeForBm25(text: string): string[] {
  const lowered = text.toLowerCase();
  const tokens: string[] = [];
  // Match compound alphanumeric codes like hx-4000-b7, 8842-r3, seal-v4-viton, e-407, li6ps5cl, 48.2%
  const rawTokens = lowered.match(/[a-z0-9]+(?:[-/.][a-z0-9]+)*%?/g) ?? [];
  for (const tok of rawTokens) {
    if (tok.length <= 1) continue;
    if (STOPWORDS.has(tok)) continue;
    tokens.push(tok);
    // Also index hyphenated sub-parts so searching "B7" or "8842" matches "hx-4000-b7" and "8842-r3"
    if (tok.includes('-') || tok.includes('/')) {
      for (const part of tok.split(/[-/]/)) {
        if (part.length >= 2 && !STOPWORDS.has(part)) {
          tokens.push(part);
        }
      }
    }
  }
  return tokens;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.trim().length / 4));
}

export function extractMarkdownTables(markdown: string, pageNumber: number, docId: string): ExtractedTable[] {
  const tables: ExtractedTable[] = [];
  const tableRegex = /(?:^\|.*\|\s*\n)(?:^\|[\s:\-|]+\|\s*\n)(?:^\|.*\|\s*(?:\n|$))+/gm;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tableRegex.exec(markdown)) !== null) {
    const rawTable = match[0].trim();
    const lines = rawTable.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length < 3) continue;

    const parseRow = (line: string) =>
      line
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim());

    const headers = parseRow(lines[0]);
    const rows = lines.slice(2).map(parseRow);

    // Look backward slightly for nearest markdown heading to name the table
    const preceding = markdown.slice(Math.max(0, match.index - 180), match.index);
    const headings = [...preceding.matchAll(/^#{1,4}\s+(.+)$/gm)];
    const title = headings.length > 0
      ? headings[headings.length - 1][1].replace(/\*\*/g, '').trim()
      : `Table ${idx + 1} (Page ${pageNumber})`;

    tables.push({
      id: `${docId}-p${pageNumber}-t${idx + 1}`,
      pageNumber,
      title,
      headers,
      rows,
      markdown: rawTable,
    });
    idx += 1;
  }

  return tables;
}

function splitPreservingTables(markdown: string): Array<{ text: string; isTable: boolean }> {
  const tableRegex = /(?:^\|.*\|\s*\n)(?:^\|[\s:\-|]+\|\s*\n)(?:^\|.*\|\s*(?:\n|$))+/gm;
  const segments: Array<{ text: string; isTable: boolean }> = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tableRegex.exec(markdown)) !== null) {
    if (match.index > cursor) {
      const prose = markdown.slice(cursor, match.index).trim();
      if (prose) {
        // Further split long prose into paragraphs
        const paras = prose.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
        for (const p of paras) {
          segments.push({ text: p, isTable: false });
        }
      }
    }
    const tableBlock = match[0].trim();
    if (tableBlock) {
      segments.push({ text: tableBlock, isTable: true });
    }
    cursor = match.index + match[0].length;
  }

  const tail = markdown.slice(cursor).trim();
  if (tail) {
    const paras = tail.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    for (const p of paras) {
      segments.push({ text: p, isTable: false });
    }
  }

  return segments;
}

export function buildChunksForPages(
  docId: string,
  filename: string,
  pages: ParsedPage[],
  maxTokens = 180,
): { chunks: IndexedChunk[]; tables: ExtractedTable[] } {
  const chunks: IndexedChunk[] = [];
  const tables: ExtractedTable[] = [];

  for (const page of pages) {
    const pageTables = extractMarkdownTables(page.markdown, page.pageNumber, docId);
    tables.push(...pageTables);

    const segments = splitPreservingTables(page.markdown);
    let currentSection = page.sectionTitle || `Page ${page.pageNumber}`;
    let buffer: string[] = [];
    let bufferTokens = 0;
    let bufferHasTable = false;

    const flush = () => {
      if (buffer.length === 0) return;
      const content = buffer.join('\n\n').trim();
      if (!content) return;
      const terms = tokenizeForBm25(content);
      const tfMap = new Map<string, number>();
      for (const t of terms) {
        tfMap.set(t, (tfMap.get(t) ?? 0) + 1);
      }
      const sparseTerms: SparseTermWeight[] = [...tfMap.entries()]
        .map(([term, tf]) => ({ term, tf, weight: Number((1 + Math.log(tf)).toFixed(3)) }))
        .sort((a, b) => b.tf - a.tf)
        .slice(0, 18);

      const chunkIndex = chunks.length;
      const id = crypto.createHash('sha1').update(`${docId}:p${page.pageNumber}:c${chunkIndex}`).digest('hex').slice(0, 12);

      chunks.push({
        id,
        docId,
        filename,
        pageNumber: page.pageNumber,
        chunkIndex,
        sectionTitle: currentSection,
        content,
        hasTable: bufferHasTable,
        tokenCount: estimateTokens(content),
        charCount: content.length,
        sparseTerms,
        docLength: terms.length,
      });

      buffer = [];
      bufferTokens = 0;
      bufferHasTable = false;
    };

    for (const seg of segments) {
      if (!seg.isTable) {
        const headingMatches = [...seg.text.matchAll(/^#{1,3}\s+(.+)$/gm)];
        if (headingMatches.length > 0) {
          currentSection = headingMatches[headingMatches.length - 1][1].replace(/\*\*/g, '').trim();
        }
      }

      const segTokens = estimateTokens(seg.text);

      // Keep every table intact inside a dedicated chunk (or with its immediate heading) so rows never split.
      if (seg.isTable) {
        if (buffer.length > 0 && bufferTokens + segTokens > maxTokens) {
          flush();
        }
        buffer.push(seg.text);
        bufferTokens += segTokens;
        bufferHasTable = true;
        flush();
        continue;
      }

      if (buffer.length > 0 && bufferTokens + segTokens > maxTokens) {
        flush();
      }

      buffer.push(seg.text);
      bufferTokens += segTokens;
    }

    flush();
  }

  return { chunks, tables };
}

export async function generateDenseEmbeddings(
  texts: string[],
  ai: GoogleGenAI,
  taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY' = 'RETRIEVAL_DOCUMENT',
): Promise<number[][]> {
  if (texts.length === 0) return [];
  const allVectors: number[][] = [];
  const concurrency = 6;

  // gemini-embedding-2 treats an array of plain strings in `contents` as a single multimodal prompt,
  // returning 1 combined embedding. Call embedContent per chunk in small parallel batches for 1:1 vectors.
  for (let i = 0; i < texts.length; i += concurrency) {
    const batch = texts.slice(i, i + concurrency);
    const batchResults = await Promise.all(
      batch.map(async (text) => {
        const response = await ai.models.embedContent({
          model: EMBEDDING_MODEL,
          contents: text,
          config: {
            taskType,
            outputDimensionality: TARGET_EMBEDDING_DIM,
          },
        });
        const values = response.embeddings?.[0]?.values;
        if (!values || values.length === 0) {
          throw new Error(`Received empty embedding vector from ${EMBEDDING_MODEL}.`);
        }
        return values;
      }),
    );
    allVectors.push(...batchResults);
  }

  return allVectors;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export async function parseUploadedFileWithGemini(
  filename: string,
  mimeType: string,
  base64Data: string,
  ai: GoogleGenAI,
): Promise<ParsedPage[]> {
  const isImage = mimeType.startsWith('image/');
  const prompt = `You are a layout-aware document parser (equivalent to PyMuPDF4LLM / Docling).
Extract every page of the attached ${isImage ? 'image' : 'PDF document'} "${filename}" into clean Markdown.
Rules:
1. Preserve exact page numbers starting at 1.
2. Convert EVERY table into valid GitHub-Flavored Markdown tables (| Col | Col | / | --- | --- | / | Val | Val |). Never flatten or scramble table columns.
3. Preserve all part numbers, fault codes, numbers, percentages, currencies, units, dates, and chemical formulas verbatim.
4. Provide a concise sectionTitle for each page.`;

  const contentBlock = isImage
    ? { type: 'image' as const, mime_type: mimeType, data: base64Data }
    : { type: 'document' as const, mime_type: mimeType, data: base64Data };

  const interaction = await ai.interactions.create({
    model: PARSER_MODEL,
    input: [
      contentBlock,
      { type: 'text', text: prompt },
    ],
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          pages: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                pageNumber: { type: 'integer' },
                sectionTitle: { type: 'string' },
                markdown: { type: 'string' },
              },
              required: ['pageNumber', 'sectionTitle', 'markdown'],
            },
          },
        },
        required: ['pages'],
      },
    },
  });

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    throw new Error(`No structured Markdown output returned by ${PARSER_MODEL} while parsing "${filename}".`);
  }

  const parsed = JSON.parse(rawJson) as {
    pages: Array<{ pageNumber: number; sectionTitle: string; markdown: string }>;
  };

  if (!Array.isArray(parsed.pages) || parsed.pages.length === 0) {
    throw new Error(`Parser returned zero pages for "${filename}".`);
  }

  return parsed.pages.map((p, idx) => {
    const md = String(p.markdown ?? '').trim();
    const tableMatches = md.match(/(?:^\|.*\|\s*\n)(?:^\|[\s:\-|]+\|\s*\n)(?:^\|.*\|\s*(?:\n|$))+/gm);
    return {
      pageNumber: Number(p.pageNumber) || idx + 1,
      sectionTitle: String(p.sectionTitle || `Page ${idx + 1}`).trim(),
      markdown: md,
      tableCount: tableMatches ? tableMatches.length : 0,
    };
  });
}

export function parsePlainTextIntoPages(filename: string, textContent: string): ParsedPage[] {
  const rawPages = textContent
    .split(/\n\s*(?:<!--\s*page\s*\d*\s*-->|---PAGE---|\f)\s*\n/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks = rawPages.length > 0 ? rawPages : [textContent.trim()];
  return chunks.map((md, idx) => {
    const headingMatch = md.match(/^#{1,3}\s+(.+)$/m);
    const tableMatches = md.match(/(?:^\|.*\|\s*\n)(?:^\|[\s:\-|]+\|\s*\n)(?:^\|.*\|\s*(?:\n|$))+/gm);
    return {
      pageNumber: idx + 1,
      sectionTitle: headingMatch ? headingMatch[1].replace(/\*\*/g, '').trim() : `${filename} — Page ${idx + 1}`,
      markdown: md,
      tableCount: tableMatches ? tableMatches.length : 0,
    };
  });
}

export function computeBm25Stats(chunks: IndexedChunk[]) {
  const docFreq = new Map<string, number>();
  let totalLength = 0;

  for (const chunk of chunks) {
    const tokens = new Set(tokenizeForBm25(`${chunk.sectionTitle} ${chunk.content}`));
    for (const tok of tokens) {
      docFreq.set(tok, (docFreq.get(tok) ?? 0) + 1);
    }
    totalLength += chunk.docLength || 1;
  }

  return {
    docFreq,
    avgDocLen: chunks.length > 0 ? totalLength / chunks.length : 1,
    totalDocs: chunks.length,
    vocabSize: docFreq.size,
  };
}

export function scoreChunkBm25(
  queryTokens: string[],
  chunk: IndexedChunk,
  stats: ReturnType<typeof computeBm25Stats>,
): { score: number; matchedTerms: string[] } {
  const k1 = 1.5;
  const b = 0.75;
  const docTokens = tokenizeForBm25(`${chunk.sectionTitle} ${chunk.content}`);
  const tfMap = new Map<string, number>();
  for (const tok of docTokens) {
    tfMap.set(tok, (tfMap.get(tok) ?? 0) + 1);
  }

  const dl = Math.max(1, docTokens.length);
  const uniqueQuery = [...new Set(queryTokens)];
  let score = 0;
  const matchedTerms: string[] = [];

  for (const term of uniqueQuery) {
    const tf = tfMap.get(term) ?? 0;
    if (tf === 0) continue;
    matchedTerms.push(term);
    const df = stats.docFreq.get(term) ?? 0;
    const idf = Math.log(1 + (stats.totalDocs - df + 0.5) / (df + 0.5));
    const num = tf * (k1 + 1);
    const den = tf + k1 * (1 - b + b * (dl / stats.avgDocLen));
    score += idf * (num / den);
  }

  return { score: Number(score.toFixed(4)), matchedTerms };
}

async function rerankWithGemini(
  query: string,
  candidates: SearchResultItem[],
  ai: GoogleGenAI,
): Promise<Map<string, { score: number; reason: string }>> {
  const passageList = candidates.map((item, idx) => ({
    candidateIndex: idx,
    chunkId: item.chunk.id,
    source: `${item.chunk.filename} (Page ${item.chunk.pageNumber}${item.chunk.hasTable ? ', Table' : ''})`,
    section: item.chunk.sectionTitle,
    content: item.chunk.content.slice(0, 900),
  }));

  const interaction = await ai.interactions.create({
    model: RERANK_MODEL,
    system_instruction:
      'You are a precision cross-encoder re-ranker (equivalent to FlashRank ms-marco-MiniLM-L-12-v2). Score every candidate passage from 0.00 to 1.00 for how directly and completely it answers the user query. Heavily reward exact part numbers, formulas, dates, metrics, and intact table rows containing the answer. Penalize tangentially related prose.',
    input: JSON.stringify({ query, candidates: passageList }),
    generation_config: { thinking_level: 'minimal' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          scores: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                chunkId: { type: 'string' },
                score: { type: 'number' },
                reason: { type: 'string' },
              },
              required: ['chunkId', 'score', 'reason'],
            },
          },
        },
        required: ['scores'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Empty response from Gemini re-ranker.');
  }
  const parsed = JSON.parse(raw) as { scores: Array<{ chunkId: string; score: number; reason: string }> };
  const map = new Map<string, { score: number; reason: string }>();
  for (const entry of parsed.scores ?? []) {
    map.set(entry.chunkId, {
      score: Math.max(0, Math.min(1, Number(entry.score) || 0)),
      reason: String(entry.reason || '').slice(0, 140),
    });
  }
  return map;
}

export async function runHybridSearch(store: StoredIndex, req: SearchRequest): Promise<SearchResponse> {
  const startTotal = Date.now();
  const query = req.query.trim();
  const candidateLimit = Math.max(4, Math.min(30, req.candidateLimit || QDRANT_CONFIG.retrievalTopN));
  const topK = Math.max(1, Math.min(candidateLimit, req.topK || QDRANT_CONFIG.rerankTopK));
  const rrfK = Math.max(1, Math.min(200, req.rrfK || 60));
  const alpha = Math.max(0, Math.min(1, req.alpha ?? 0.5));

  const filteredChunks = store.chunks.filter((c) => {
    if (req.docIds && req.docIds.length > 0 && !req.docIds.includes(c.docId)) return false;
    if (req.tablesOnly && !c.hasTable) return false;
    return true;
  });

  if (filteredChunks.length === 0) {
    return {
      query,
      mode: req.mode,
      alpha,
      rrfK,
      candidateLimit,
      topK,
      rerankApplied: false,
      rerankEngine: 'None',
      denseAvailable: false,
      totalIndexedChunks: store.chunks.length,
      latencyMs: { embed: 0, retrieve: 0, rerank: 0, total: Date.now() - startTotal },
      results: [],
      topResults: [],
    };
  }

  const ai = createGeminiClient();
  const chunksWithDense = filteredChunks.filter((c) => Array.isArray(c.embedding) && c.embedding.length > 0);
  let queryVector: number[] | null = null;
  let warning: string | undefined;
  let embedMs = 0;

  if ((req.mode === 'hybrid' || req.mode === 'dense') && chunksWithDense.length > 0) {
    if (!ai) {
      warning = 'GEMINI_API_KEY is not configured; falling back to BM25 sparse retrieval only.';
    } else {
      try {
        const t0 = Date.now();
        const vecs = await generateDenseEmbeddings([query], ai, 'RETRIEVAL_QUERY');
        queryVector = vecs[0] ?? null;
        embedMs = Date.now() - t0;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        warning = `Dense embedding failed (${msg}); showing BM25 sparse scores.`;
      }
    }
  } else if (req.mode === 'dense' && chunksWithDense.length === 0) {
    warning = 'No dense vectors are stored for the filtered chunks yet. Re-index documents with Gemini embeddings enabled.';
  }

  const retrieveStart = Date.now();
  const bm25Stats = computeBm25Stats(store.chunks);
  const queryTokens = tokenizeForBm25(query);

  const scoredRaw = filteredChunks.map((chunk) => {
    const denseScore =
      queryVector && chunk.embedding ? Number(cosineSimilarity(queryVector, chunk.embedding).toFixed(4)) : null;
    const { score: sparseScore, matchedTerms } = scoreChunkBm25(queryTokens, chunk, bm25Stats);
    return { chunk, denseScore, sparseScore, matchedTerms };
  });

  // Compute dense ranks
  const denseRankMap = new Map<string, number>();
  if (queryVector) {
    const byDense = [...scoredRaw]
      .filter((s) => s.denseScore !== null)
      .sort((a, b) => (b.denseScore ?? -1) - (a.denseScore ?? -1));
    byDense.forEach((s, i) => denseRankMap.set(s.chunk.id, i + 1));
  }

  // Compute sparse BM25 ranks (only assign rank if score > 0, else leave null for RRF clarity)
  const sparseRankMap = new Map<string, number>();
  const bySparse = [...scoredRaw]
    .filter((s) => s.sparseScore > 0)
    .sort((a, b) => b.sparseScore - a.sparseScore);
  bySparse.forEach((s, i) => sparseRankMap.set(s.chunk.id, i + 1));

  // Fuse via weighted Reciprocal Rank Fusion (RRF)
  const denseWeight = req.mode === 'dense' ? 1 : req.mode === 'sparse' ? 0 : queryVector ? alpha : 0;
  const sparseWeight = req.mode === 'dense' ? 0 : req.mode === 'sparse' ? 1 : queryVector ? 1 - alpha : 1;

  const candidates: SearchResultItem[] = scoredRaw
    .map((s) => {
      const denseRank = denseRankMap.get(s.chunk.id) ?? null;
      const sparseRank = sparseRankMap.get(s.chunk.id) ?? null;
      const denseTerm = denseRank !== null ? denseWeight * (1 / (rrfK + denseRank)) : 0;
      const sparseTerm = sparseRank !== null ? sparseWeight * (1 / (rrfK + sparseRank)) : 0;
      const rrfScore = Number((denseTerm + sparseTerm).toFixed(6));

      return {
        chunk: { ...s.chunk, embedding: undefined }, // Omit bulky raw vector arrays from search response payload
        denseScore: s.denseScore,
        denseRank,
        sparseScore: s.sparseScore,
        sparseRank,
        rrfScore,
        rrfRank: 0,
        rerankScore: null,
        rerankRank: null,
        rerankReason: null,
        finalRank: 0,
        rankDelta: 0,
        selected: false,
        matchedTerms: s.matchedTerms,
      };
    })
    .sort((a, b) => {
      if (b.rrfScore !== a.rrfScore) return b.rrfScore - a.rrfScore;
      if ((b.denseScore ?? -1) !== (a.denseScore ?? -1)) return (b.denseScore ?? -1) - (a.denseScore ?? -1);
      return b.sparseScore - a.sparseScore;
    })
    .slice(0, candidateLimit);

  candidates.forEach((item, idx) => {
    item.rrfRank = idx + 1;
    item.finalRank = idx + 1;
  });

  const retrieveMs = Date.now() - retrieveStart;

  // Stage 2: Re-rank top N candidates down to top K using Gemini cross-encoder scoring
  let rerankApplied = false;
  let rerankEngine = 'Disabled (RRF order only)';
  let rerankMs = 0;

  if (req.enableRerank && candidates.length > 0) {
    if (!ai) {
      rerankEngine = 'Unavailable (GEMINI_API_KEY missing)';
      warning = warning ?? 'Add GEMINI_API_KEY to enable Stage 2 cross-encoder re-ranking.';
    } else {
      try {
        const t0 = Date.now();
        const scoreMap = await rerankWithGemini(query, candidates, ai);
        rerankMs = Date.now() - t0;
        rerankApplied = true;
        rerankEngine = `${RERANK_MODEL} cross-encoder`;

        for (const item of candidates) {
          const hit = scoreMap.get(item.chunk.id);
          item.rerankScore = hit ? Number(hit.score.toFixed(4)) : 0;
          item.rerankReason = hit ? hit.reason : 'No score returned for candidate.';
        }

        candidates.sort((a, b) => {
          const diff = (b.rerankScore ?? 0) - (a.rerankScore ?? 0);
          if (Math.abs(diff) > 0.0001) return diff;
          return a.rrfRank - b.rrfRank;
        });

        candidates.forEach((item, idx) => {
          item.rerankRank = idx + 1;
          item.finalRank = idx + 1;
          item.rankDelta = item.rrfRank - item.finalRank;
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        rerankEngine = 'Re-ranking error (showing RRF order)';
        warning = warning ? `${warning} Re-ranker error: ${msg}` : `Re-ranker error: ${msg}`;
      }
    }
  }

  candidates.forEach((item, idx) => {
    item.selected = idx < topK;
  });

  return {
    query,
    mode: req.mode,
    alpha,
    rrfK,
    candidateLimit,
    topK,
    rerankApplied,
    rerankEngine,
    denseAvailable: queryVector !== null,
    totalIndexedChunks: store.chunks.length,
    latencyMs: {
      embed: embedMs,
      retrieve: retrieveMs,
      rerank: rerankMs,
      total: Date.now() - startTotal,
    },
    results: candidates,
    topResults: candidates.slice(0, topK),
    warning,
  };
}
