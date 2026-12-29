import type { Response } from 'express';
import type { GoogleGenAI } from '@google/genai';
import type { AgentTraceStep, CitationItem, SearchResponse } from '../src/types/rag.ts';
import { createGeminiClient, runHybridSearch, type StoredIndex } from './ragEngine.ts';

const GRADER_MODEL = 'gemini-3.5-flash-lite';
const GENERATOR_MODEL = 'gemini-helium';

interface GradeVerdict {
  score: number;
  route: 'documents' | 'web_search' | 'refusal' | 'clarify';
  reason: string;
}

function writeSse(res: Response, event: Record<string, unknown>) {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

async function gradeRelevance(
  query: string,
  searchRes: SearchResponse,
  allowWebFallback: boolean,
  ai: GoogleGenAI,
): Promise<GradeVerdict> {
  const topChunks = searchRes.topResults;
  if (topChunks.length === 0) {
    return {
      score: 0,
      route: allowWebFallback ? 'web_search' : 'refusal',
      reason: 'No indexed document chunks were available to ground the answer.',
    };
  }

  const contextBlock = topChunks
    .map(
      (r, idx) =>
        `[${idx + 1}] ${r.chunk.filename} (Page ${r.chunk.pageNumber}, Section: ${r.chunk.sectionTitle}):\n${r.chunk.content.slice(0, 750)}`,
    )
    .join('\n\n');

  const interaction = await ai.interactions.create({
    model: GRADER_MODEL,
    system_instruction: `You are a strict retrieval relevance grader inside an agentic RAG workflow.
Decide if the retrieved document chunks contain sufficient concrete facts to answer the user query.
Routing rules:
- "documents": The chunks contain clear, direct facts (or numbers/tables) to answer the query. (score 0.65–1.00)
- "refusal": The query asks for specific private/internal facts about Apex Robotics, HX-4000, or the 2025 electrolyte study that are NOT in the chunks (e.g., dividends, phone numbers, executive names, firmware checksums, author patent counts, sodium-ion costs). (score 0.00–0.40)
- "web_search": ${allowWebFallback ? 'The query asks about general/recent real-world or external public information clearly outside the uploaded PDFs (e.g., current stock price, live news, weather, general standards).' : 'Web fallback is disabled; use "refusal" instead.'} (score 0.00–0.45)
- "clarify": The query is extremely vague or underspecified with no clear entity/metric (e.g., "compare them", "what is the number?"). (score 0.20–0.50)`,
    input: `User Query: ${query}\n\nRetrieved Chunks:\n${contextBlock}`,
    generation_config: { thinking_level: 'minimal' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          score: { type: 'number' },
          route: { type: 'string', enum: ['documents', 'web_search', 'refusal', 'clarify'] },
          reason: { type: 'string' },
        },
        required: ['score', 'route', 'reason'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Empty response from relevance grader.');
  }
  const parsed = JSON.parse(raw) as GradeVerdict;
  let route = parsed.route;
  if (!allowWebFallback && route === 'web_search') {
    route = 'refusal';
  }
  return {
    score: Math.max(0, Math.min(1, Number(parsed.score) || 0)),
    route,
    reason: String(parsed.reason || '').slice(0, 180),
  };
}

export async function streamAgentChat(
  store: StoredIndex,
  query: string,
  allowWebFallback: boolean,
  res: Response,
): Promise<void> {
  const startTotal = Date.now();
  const trace: AgentTraceStep[] = [];
  const ai = createGeminiClient();

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(': connected\n\n');

  if (!ai) {
    writeSse(res, {
      type: 'error',
      error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets to run the Week 2 research agent.',
    });
    res.end();
    return;
  }

  try {
    // --- Node 1: Retrieve (Hybrid RRF Top 15 -> Cross-Encoder Top 4) ---
    const retrieveStart = Date.now();
    const searchRes = await runHybridSearch(store, {
      query,
      mode: 'hybrid',
      alpha: 0.5,
      rrfK: 60,
      candidateLimit: 15,
      topK: 4,
      enableRerank: true,
    });
    const retrieveMs = Date.now() - retrieveStart;

    const citations: CitationItem[] = searchRes.topResults.map((item, idx) => ({
      id: item.chunk.id,
      label: `[${idx + 1}]`,
      sourceType: 'document',
      filename: item.chunk.filename,
      pageNumber: item.chunk.pageNumber,
      sectionTitle: item.chunk.sectionTitle,
      hasTable: item.chunk.hasTable,
      excerpt: item.chunk.content.slice(0, 260),
      fullContent: item.chunk.content,
      confidence: item.rerankScore ?? Math.min(1, item.rrfScore * 30),
      rrfScore: item.rrfScore,
      denseScore: item.denseScore,
      sparseScore: item.sparseScore,
      rerankScore: item.rerankScore,
    }));

    const retrieveStep: AgentTraceStep = {
      node: 'retrieve',
      label: 'Retrieve & Re-Rank',
      status: 'completed',
      detail: `Retrieved ${searchRes.results.length} hybrid RRF candidates, re-ranked top ${citations.length}.`,
      durationMs: retrieveMs,
    };
    trace.push(retrieveStep);
    writeSse(res, { type: 'trace', step: retrieveStep });

    // --- Node 2: Grade Relevance (Guardrail Router) ---
    const gradeStart = Date.now();
    const verdict = await gradeRelevance(query, searchRes, allowWebFallback, ai);
    const gradeMs = Date.now() - gradeStart;

    const gradeStep: AgentTraceStep = {
      node: 'grade_relevance',
      label: 'Grade Relevance',
      status: verdict.route === 'documents' ? 'completed' : 'fallback',
      detail: `Score ${verdict.score.toFixed(2)} → route: ${verdict.route}. ${verdict.reason}`,
      durationMs: gradeMs,
    };
    trace.push(gradeStep);
    writeSse(res, { type: 'trace', step: gradeStep });

    writeSse(res, {
      type: 'meta',
      route: verdict.route,
      relevanceScore: verdict.score,
      grounded: verdict.route === 'documents' || verdict.route === 'web_search',
      citations: verdict.route === 'documents' ? citations : citations.slice(0, 2),
      warning: searchRes.warning,
    });

    let firstTokenMs: number | undefined;
    const streamStart = Date.now();

    // --- Node 3A: Grounded Document Generation (SSE Streaming) ---
    if (verdict.route === 'documents') {
      const contextStr = citations
        .map(
          (c) =>
            `${c.label} Source: ${c.filename} | Page ${c.pageNumber} | Section: ${c.sectionTitle}\n${c.fullContent}`,
        )
        .join('\n\n---\n\n');

      const stream = await ai.interactions.create({
        model: GENERATOR_MODEL,
        system_instruction: `You are a grounded research assistant.
Rules:
1. Answer ONLY using facts explicitly supported by the provided source blocks.
2. Put inline bracket citations (e.g. [1], [2]) immediately after every factual claim, figure, or table value.
3. Preserve exact part numbers, dates, percentages, currencies, and Markdown tables cleanly when helpful.
4. Keep the answer concise, structured, and verifiable. Never fabricate unsupported details.`,
        input: `Question: ${query}\n\nVerified Document Sources:\n\n${contextStr}`,
        generation_config: { thinking_level: 'low' },
        stream: true,
        store: false,
      });

      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          if (firstTokenMs === undefined) {
            firstTokenMs = Date.now() - startTotal;
          }
          writeSse(res, { type: 'token', text: event.delta.text });
        }
      }

      const genStep: AgentTraceStep = {
        node: 'generate',
        label: 'Generate Cited Answer',
        status: 'completed',
        detail: `Streamed grounded answer citing ${citations.length} verified source blocks.`,
        durationMs: Date.now() - streamStart,
      };
      trace.push(genStep);
      writeSse(res, { type: 'trace', step: genStep });
    }
    // --- Node 3B: Web Search Fallback (Real Google Search Grounding) ---
    else if (verdict.route === 'web_search') {
      const webStepStart = Date.now();
      const webInteraction = await ai.interactions.create({
        model: GENERATOR_MODEL,
        system_instruction:
          'The indexed local PDFs did not contain the answer, so you are answering via live web search. Start with a brief note stating the answer comes from web search rather than the uploaded documents, then give a concise factual answer.',
        input: query,
        tools: [{ type: 'google_search' }],
        store: false,
      });

      const webSources: Array<{ url: string; title?: string }> = [];
      const seenUrls = new Set<string>();
      for (const step of webInteraction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                  seenUrls.add(ann.url);
                  webSources.push({ url: ann.url, title: ann.title || ann.url });
                }
              }
            }
          }
        }
      }

      const webCitations: CitationItem[] = webSources.map((src, idx) => ({
        id: `web-${idx}`,
        label: `[W${idx + 1}]`,
        sourceType: 'web',
        filename: src.title || src.url,
        url: src.url,
        title: src.title || src.url,
        excerpt: src.url,
        fullContent: `Grounded web reference: ${src.url}`,
        confidence: 0.75,
      }));

      writeSse(res, {
        type: 'web_sources',
        webSources,
        citations: webCitations,
      });

      const webText = webInteraction.output_text?.trim() || 'Web search returned no relevant text.';
      firstTokenMs = Date.now() - startTotal;
      for (const chunk of webText.match(/.{1,48}(?:\s|$)/g) ?? [webText]) {
        writeSse(res, { type: 'token', text: chunk });
      }

      const webStep: AgentTraceStep = {
        node: 'web_search',
        label: 'Web Search Fallback',
        status: 'fallback',
        detail: `Fetched live web results with ${webSources.length} source URL(s).`,
        durationMs: Date.now() - webStepStart,
      };
      trace.push(webStep);
      writeSse(res, { type: 'trace', step: webStep });
    }
    // --- Node 3C: Safe Clarify ---
    else if (verdict.route === 'clarify') {
      const clarifyText = `Your question is a bit broad to verify against the indexed documents. Could you specify which document, metric, part number, or time period you want to inspect? ${verdict.reason ? `(${verdict.reason})` : ''}`;
      firstTokenMs = Date.now() - startTotal;
      writeSse(res, { type: 'token', text: clarifyText });
      const clarifyStep: AgentTraceStep = {
        node: 'clarify',
        label: 'Request Clarification',
        status: 'fallback',
        detail: verdict.reason || 'Query ambiguous; asked user to clarify before generating.',
        durationMs: Date.now() - streamStart,
      };
      trace.push(clarifyStep);
      writeSse(res, { type: 'trace', step: clarifyStep });
    }
    // --- Node 3D: Guardrail Refusal ---
    else {
      const refusalText = `I cannot answer this reliably from the indexed documents. ${verdict.reason || 'The retrieved chunks do not contain supporting evidence for the requested claim.'}\n\nTry uploading a document containing this information, or rephrasing your question to target a specific section or table.`;
      firstTokenMs = Date.now() - startTotal;
      writeSse(res, { type: 'token', text: refusalText });
      const refuseStep: AgentTraceStep = {
        node: 'refuse',
        label: 'Hallucination Guardrail',
        status: 'fallback',
        detail: `Refused to answer (${verdict.score.toFixed(2)} relevance < threshold).`,
        durationMs: Date.now() - streamStart,
      };
      trace.push(refuseStep);
      writeSse(res, { type: 'trace', step: refuseStep });
    }

    writeSse(res, {
      type: 'done',
      latencyMs: Date.now() - startTotal,
      firstTokenMs: firstTokenMs ?? Date.now() - startTotal,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    writeSse(res, { type: 'error', error: `Agent workflow failed: ${msg}` });
  } finally {
    res.end();
  }
}
