import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import { SAMPLE_DOCUMENTS } from './src/data/sampleDocs.ts';
import type { IndexedDocument, IndexStatusResponse, SearchRequest } from './src/types/rag.ts';
import {
  buildChunksForPages,
  computeBm25Stats,
  createGeminiClient,
  EMBEDDING_MODEL,
  generateDenseEmbeddings,
  loadIndex,
  PARSER_MODEL,
  parsePlainTextIntoPages,
  parseUploadedFileWithGemini,
  QDRANT_CONFIG,
  runHybridSearch,
  saveIndex,
  TARGET_EMBEDDING_DIM,
} from './server/ragEngine.ts';
import { streamAgentChat } from './server/agentEngine.ts';
import { loadLastEval, runAutomatedEvaluation } from './server/evalEngine.ts';
import { EVAL_DATASET } from './src/data/evalDataset.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  const store = loadIndex();

  const buildStatus = (): IndexStatusResponse => {
    const denseVectorCount = store.chunks.filter((c) => Array.isArray(c.embedding) && c.embedding.length > 0).length;
    const bm25Stats = computeBm25Stats(store.chunks);
    const totalTokens = store.chunks.reduce((acc, c) => acc + c.tokenCount, 0);
    const firstVec = store.chunks.find((c) => c.embedding?.length)?.embedding;

    return {
      documents: store.documents,
      totalChunks: store.chunks.length,
      totalTables: store.documents.reduce((acc, d) => acc + d.tableCount, 0),
      totalPages: store.documents.reduce((acc, d) => acc + d.pageCount, 0),
      denseVectorCount,
      embeddingModel: EMBEDDING_MODEL,
      embeddingDim: firstVec?.length ?? TARGET_EMBEDDING_DIM,
      bm25VocabSize: bm25Stats.vocabSize,
      avgChunkTokens: store.chunks.length > 0 ? Math.round(totalTokens / store.chunks.length) : 0,
      sampleDocsAvailable: SAMPLE_DOCUMENTS.map((s) => ({
        id: s.id,
        filename: s.filename,
        category: s.category,
        pageCount: s.pages.length,
        tableCount: s.pages.reduce((sum, p) => sum + p.tableCount, 0),
        summary: s.summary,
      })),
      qdrantConfig: QDRANT_CONFIG,
    };
  };

  app.get('/api/index', (_req, res) => {
    res.json(buildStatus());
  });

  app.get('/api/documents/:id/chunks', (req, res) => {
    const docId = req.params.id;
    const doc = store.documents.find((d) => d.id === docId);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    const chunks = store.chunks
      .filter((c) => c.docId === docId)
      .map((c) => ({
        ...c,
        embeddingPreview: c.embedding ? c.embedding.slice(0, 6).map((v) => Number(v.toFixed(4))) : undefined,
        embedding: undefined,
      }));
    res.json({ document: doc, chunks });
  });

  app.post('/api/samples/ingest', async (_req, res) => {
    try {
      const ai = createGeminiClient();
      const warnings: string[] = [];
      let ingestedCount = 0;

      for (const sample of SAMPLE_DOCUMENTS) {
        // Remove prior copy of this sample doc if re-indexing
        store.documents = store.documents.filter((d) => d.id !== sample.id);
        store.chunks = store.chunks.filter((c) => c.docId !== sample.id);

        const { chunks, tables } = buildChunksForPages(sample.id, sample.filename, sample.pages, 190);
        let hasDenseVectors = false;
        let actualDim = TARGET_EMBEDDING_DIM;

        if (ai) {
          try {
            const vectors = await generateDenseEmbeddings(
              chunks.map((c) => `${sample.filename} | Page ${c.pageNumber} | ${c.sectionTitle}\n${c.content}`),
              ai,
              'RETRIEVAL_DOCUMENT',
            );
            chunks.forEach((chunk, idx) => {
              chunk.embedding = vectors[idx];
              chunk.embeddingModel = EMBEDDING_MODEL;
              chunk.embeddingDim = vectors[idx].length;
            });
            hasDenseVectors = true;
            actualDim = vectors[0]?.length ?? TARGET_EMBEDDING_DIM;
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            warnings.push(`Could not generate Gemini dense embeddings for ${sample.filename}: ${msg}`);
          }
        } else {
          warnings.push('GEMINI_API_KEY is missing in environment; indexed BM25 sparse vectors only.');
        }

        const totalBytes = sample.pages.reduce((sum, p) => sum + Buffer.byteLength(p.markdown, 'utf-8'), 0);
        const docRecord: IndexedDocument = {
          id: sample.id,
          filename: sample.filename,
          category: sample.category,
          mimeType: 'application/pdf',
          sizeBytes: totalBytes,
          pageCount: sample.pages.length,
          tableCount: tables.length,
          chunkCount: chunks.length,
          ingestedAt: new Date().toISOString(),
          parserEngine: 'Layout-Aware Markdown (PyMuPDF4LLM schema)',
          embeddingModel: hasDenseVectors ? EMBEDDING_MODEL : 'BM25 sparse only',
          embeddingDim: hasDenseVectors ? actualDim : 0,
          hasDenseVectors,
          pages: sample.pages,
          tables,
        };

        store.documents.push(docRecord);
        store.chunks.push(...chunks);
        ingestedCount += 1;
      }

      saveIndex(store);
      res.json({
        ingestedCount,
        warning: warnings.length > 0 ? [...new Set(warnings)].join(' ') : undefined,
        status: buildStatus(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: `Sample ingestion failed: ${msg}` });
    }
  });

  app.post('/api/documents/upload', async (req, res) => {
    try {
      const { filename, mimeType, base64Data, textContent } = req.body as {
        filename?: string;
        mimeType?: string;
        base64Data?: string;
        textContent?: string;
      };

      if (!filename || (!base64Data && !textContent)) {
        res.status(400).json({ error: 'Provide a filename and file payload (base64Data or textContent).' });
        return;
      }

      const safeFilename = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
      const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const resolvedMime = mimeType || 'application/octet-stream';
      const ai = createGeminiClient();
      const warnings: string[] = [];

      let pages;
      let parserEngine = 'Plain Markdown Parser';

      if (typeof textContent === 'string' && textContent.trim().length > 0) {
        pages = parsePlainTextIntoPages(safeFilename, textContent);
      } else if (base64Data) {
        if (!ai) {
          res.status(400).json({
            error: 'GEMINI_API_KEY is required to parse PDFs or images into layout-aware Markdown. Check Settings > Secrets or upload a .md / .txt file.',
          });
          return;
        }
        pages = await parseUploadedFileWithGemini(safeFilename, resolvedMime, base64Data, ai);
        parserEngine = `${PARSER_MODEL} Multimodal Layout Parser`;
      } else {
        res.status(400).json({ error: 'Unsupported empty upload.' });
        return;
      }

      const { chunks, tables } = buildChunksForPages(docId, safeFilename, pages, 220);
      let hasDenseVectors = false;
      let actualDim = TARGET_EMBEDDING_DIM;

      if (ai && chunks.length > 0) {
        try {
          const vectors = await generateDenseEmbeddings(
            chunks.map((c) => `${safeFilename} | Page ${c.pageNumber} | ${c.sectionTitle}\n${c.content}`),
            ai,
            'RETRIEVAL_DOCUMENT',
          );
          chunks.forEach((chunk, idx) => {
            chunk.embedding = vectors[idx];
            chunk.embeddingModel = EMBEDDING_MODEL;
            chunk.embeddingDim = vectors[idx].length;
          });
          hasDenseVectors = true;
          actualDim = vectors[0]?.length ?? TARGET_EMBEDDING_DIM;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          warnings.push(`Indexed sparse BM25 vectors, but Gemini dense embeddings failed: ${msg}`);
        }
      }

      const sizeBytes = base64Data
        ? Math.floor((base64Data.length * 3) / 4)
        : Buffer.byteLength(textContent ?? '', 'utf-8');

      const docRecord: IndexedDocument = {
        id: docId,
        filename: safeFilename,
        category: 'Uploaded Document',
        mimeType: resolvedMime,
        sizeBytes,
        pageCount: pages.length,
        tableCount: tables.length,
        chunkCount: chunks.length,
        ingestedAt: new Date().toISOString(),
        parserEngine,
        embeddingModel: hasDenseVectors ? EMBEDDING_MODEL : 'BM25 sparse only',
        embeddingDim: hasDenseVectors ? actualDim : 0,
        hasDenseVectors,
        pages,
        tables,
      };

      store.documents.unshift(docRecord);
      store.chunks.push(...chunks);
      saveIndex(store);

      res.json({
        document: docRecord,
        warning: warnings.length > 0 ? warnings.join(' ') : undefined,
        status: buildStatus(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: `Document ingestion failed: ${msg}` });
    }
  });

  app.delete('/api/documents/:id', (req, res) => {
    const docId = req.params.id;
    const before = store.documents.length;
    store.documents = store.documents.filter((d) => d.id !== docId);
    store.chunks = store.chunks.filter((c) => c.docId !== docId);
    if (store.documents.length === before) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    saveIndex(store);
    res.json({ status: buildStatus() });
  });

  app.post('/api/search', async (req, res) => {
    try {
      const payload = req.body as SearchRequest;
      if (!payload || typeof payload.query !== 'string' || !payload.query.trim()) {
        res.status(400).json({ error: 'Query string is required.' });
        return;
      }
      const response = await runHybridSearch(store, payload);
      res.json(response);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: `Search failed: ${msg}` });
    }
  });

  // Week 2 & 4: Agentic RAG SSE streaming endpoint (Retrieve -> Grade -> Route -> Generate)
  app.post('/api/chat', async (req, res) => {
    const { query, allowWebFallback = true } = (req.body ?? {}) as {
      query?: string;
      allowWebFallback?: boolean;
    };
    if (!query || typeof query !== 'string' || !query.trim()) {
      res.status(400).json({ error: 'Query string is required.' });
      return;
    }
    await streamAgentChat(store, query.trim(), Boolean(allowWebFallback), res);
  });

  // Week 3: Automated Evaluation (30 golden Q&A pairs + Ragas-style judge)
  app.get('/api/eval/dataset', (_req, res) => {
    res.json({ total: EVAL_DATASET.length, dataset: EVAL_DATASET });
  });

  app.get('/api/eval/latest', (_req, res) => {
    res.json({ summary: loadLastEval() });
  });

  app.post('/api/eval/run', async (req, res) => {
    try {
      const limit = Number((req.body ?? {}).limit) || 8;
      const summary = await runAutomatedEvaluation(store, limit);
      res.json({ summary });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: `Evaluation run failed: ${msg}` });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`vectordock-ai server listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
