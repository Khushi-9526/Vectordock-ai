import fs from 'node:fs';
import path from 'node:path';
import { EVAL_DATASET } from '../src/data/evalDataset.ts';
import type { EvalCase, EvalCaseResult, EvalPipelineScores, EvalRunSummary } from '../src/types/rag.ts';
import {
  computeBm25Stats,
  cosineSimilarity,
  createGeminiClient,
  generateDenseEmbeddings,
  scoreChunkBm25,
  tokenizeForBm25,
  type StoredIndex,
} from './ragEngine.ts';

const EVAL_FILE = path.resolve(process.cwd(), 'data', 'last_eval.json');
const JUDGE_MODEL = 'gemini-3.5-flash-lite';

export function loadLastEval(): EvalRunSummary | null {
  try {
    if (fs.existsSync(EVAL_FILE)) {
      return JSON.parse(fs.readFileSync(EVAL_FILE, 'utf-8')) as EvalRunSummary;
    }
  } catch {
    return null;
  }
  return null;
}

function saveLastEval(summary: EvalRunSummary): void {
  const dir = path.dirname(EVAL_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(EVAL_FILE, JSON.stringify(summary, null, 2), 'utf-8');
}

function checkHitAt4(
  evalCase: EvalCase,
  topSources: Array<{ filename: string; pageNumber: number }>,
): boolean {
  if (evalCase.shouldRefuse || !evalCase.expectedDoc) {
    return true;
  }
  return topSources.some(
    (s) => s.filename === evalCase.expectedDoc && evalCase.expectedPages.includes(s.pageNumber),
  );
}

function avg(nums: number[]): number {
  if (nums.length === 0) return 0;
  return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(4));
}

function pctDelta(after: number, before: number): number {
  return Number(((after - before) * 100).toFixed(1));
}

export async function runAutomatedEvaluation(
  store: StoredIndex,
  limit = 10,
): Promise<EvalRunSummary> {
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is required to run automated evaluation judging.');
  }
  if (store.chunks.length === 0) {
    throw new Error('Index documents first before running the evaluation suite.');
  }

  // Pick a balanced stratified slice across all 4 categories when limit < 30
  const clampedLimit = Math.max(4, Math.min(EVAL_DATASET.length, limit));
  let selectedCases: EvalCase[];
  if (clampedLimit >= EVAL_DATASET.length) {
    selectedCases = [...EVAL_DATASET];
  } else {
    const byCat = {
      table_lookup: EVAL_DATASET.filter((c) => c.category === 'table_lookup'),
      exact_code: EVAL_DATASET.filter((c) => c.category === 'exact_code'),
      multi_hop: EVAL_DATASET.filter((c) => c.category === 'multi_hop'),
      refusal: EVAL_DATASET.filter((c) => c.category === 'refusal'),
    };
    selectedCases = [];
    let i = 0;
    while (selectedCases.length < clampedLimit) {
      for (const list of [byCat.table_lookup, byCat.exact_code, byCat.multi_hop, byCat.refusal]) {
        if (i < list.length && selectedCases.length < clampedLimit) {
          selectedCases.push(list[i]);
        }
      }
      i += 1;
    }
  }

  // Pre-embed all selected evaluation queries in parallel batches
  const queryVecs = await generateDenseEmbeddings(
    selectedCases.map((c) => c.question),
    ai,
    'RETRIEVAL_QUERY',
  );
  const bm25Stats = computeBm25Stats(store.chunks);
  const cases: EvalCaseResult[] = [];

  for (let i = 0; i < selectedCases.length; i += 1) {
    const evalCase = selectedCases[i];
    const qVec = queryVecs[i];
    const qTokens = tokenizeForBm25(evalCase.question);

    // 1. Baseline Pipeline: Pure Dense Cosine Top 4 (no BM25, no RRF, no Re-Rank)
    const tBase = Date.now();
    const denseScored = store.chunks
      .map((chunk) => ({
        chunk,
        denseScore: chunk.embedding?.length ? cosineSimilarity(qVec, chunk.embedding) : 0,
      }))
      .sort((a, b) => b.denseScore - a.denseScore);
    const baselineTop4 = denseScored.slice(0, 4).map((x) => x.chunk);
    const baseRetrieveMs = Date.now() - tBase;

    // 2. Hybrid RRF Top 15 candidates
    const tHybrid = Date.now();
    const denseRankMap = new Map<string, number>();
    denseScored.forEach((item, idx) => denseRankMap.set(item.chunk.id, idx + 1));

    const sparseScored = store.chunks
      .map((chunk) => ({
        chunk,
        sparseScore: scoreChunkBm25(qTokens, chunk, bm25Stats).score,
      }))
      .filter((x) => x.sparseScore > 0)
      .sort((a, b) => b.sparseScore - a.sparseScore);
    const sparseRankMap = new Map<string, number>();
    sparseScored.forEach((item, idx) => sparseRankMap.set(item.chunk.id, idx + 1));

    const rrfTop15 = store.chunks
      .map((chunk) => {
        const dRank = denseRankMap.get(chunk.id) ?? null;
        const sRank = sparseRankMap.get(chunk.id) ?? null;
        const rrf =
          (dRank !== null ? 0.5 / (60 + dRank) : 0) +
          (sRank !== null ? 0.5 / (60 + sRank) : 0);
        return { chunk, rrf };
      })
      .sort((a, b) => b.rrf - a.rrf)
      .slice(0, 15);
    const hybridRrfMs = Date.now() - tHybrid;

    // 3. Re-rank RRF Top 15 -> Top 4 + Answer & Judge BOTH pipelines in one efficient Gemini call
    const baseContext = baselineTop4
      .map((c, idx) => `[B${idx + 1}] ${c.filename} p.${c.pageNumber}:\n${c.content.slice(0, 520)}`)
      .join('\n\n');
    const rrfPool = rrfTop15
      .map((x, idx) => `[C${idx + 1}] id=${x.chunk.id} | ${x.chunk.filename} p.${x.chunk.pageNumber} | ${x.chunk.hasTable ? 'table' : 'prose'}:\n${x.chunk.content.slice(0, 420)}`)
      .join('\n\n');

    const evalStart = Date.now();
    const interaction = await ai.interactions.create({
      model: JUDGE_MODEL,
      system_instruction: `You are an automated RAG evaluation harness (Ragas-style metrics: Faithfulness, Answer Relevance, Context Precision).
For the given Question and Ground Truth:
1. Pick the BEST 4 chunk IDs from Hybrid Candidate Pool (rrfPool) to form "hybridTop4Ids" (simulating FlashRank cross-encoder Top 15 -> Top 4).
2. Generate a concise grounded answer from Baseline Context (baseline.answer) and a concise grounded answer from your selected Hybrid Top 4 (hybrid.answer). If the context lacks supporting evidence, explicitly refuse ("Not specified in the provided documents.").
3. Score both pipelines strictly from 0.00 to 1.00 on:
   - faithfulness (1.0 if every claim is strictly supported by its context or properly refuses when missing)
   - answerRelevance (1.0 if directly answers the question or correctly refuses an unanswerable question)
   - contextPrecision (1.0 if relevant source/table chunks are ranked at the top; for refusal questions, 1.0 if properly flagged as missing evidence)
   - refusedCorrectly (true/false for unanswerable questions; ignore/false for answerable ones)`,
      input: JSON.stringify({
        question: evalCase.question,
        groundTruth: evalCase.groundTruth,
        shouldRefuse: evalCase.shouldRefuse,
        baselineContext: baseContext,
        hybridRrfPoolTop15: rrfPool,
      }),
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            hybridTop4Ids: { type: 'array', items: { type: 'string' } },
            baseline: {
              type: 'object',
              properties: {
                answer: { type: 'string' },
                faithfulness: { type: 'number' },
                answerRelevance: { type: 'number' },
                contextPrecision: { type: 'number' },
                refusedCorrectly: { type: 'boolean' },
              },
              required: ['answer', 'faithfulness', 'answerRelevance', 'contextPrecision', 'refusedCorrectly'],
            },
            hybrid: {
              type: 'object',
              properties: {
                answer: { type: 'string' },
                faithfulness: { type: 'number' },
                answerRelevance: { type: 'number' },
                contextPrecision: { type: 'number' },
                refusedCorrectly: { type: 'boolean' },
              },
              required: ['answer', 'faithfulness', 'answerRelevance', 'contextPrecision', 'refusedCorrectly'],
            },
          },
          required: ['hybridTop4Ids', 'baseline', 'hybrid'],
        },
      },
    });
    const judgeMs = Date.now() - evalStart;

    const raw = interaction.output_text?.trim();
    if (!raw) {
      throw new Error(`Evaluation judge returned empty output on ${evalCase.id}`);
    }
    const judged = JSON.parse(raw) as {
      hybridTop4Ids: string[];
      baseline: { answer: string; faithfulness: number; answerRelevance: number; contextPrecision: number; refusedCorrectly: boolean };
      hybrid: { answer: string; faithfulness: number; answerRelevance: number; contextPrecision: number; refusedCorrectly: boolean };
    };

    const chunkMap = new Map(rrfTop15.map((x) => [x.chunk.id, x.chunk]));
    const pickedHybridChunks = (judged.hybridTop4Ids ?? [])
      .map((id) => chunkMap.get(id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .slice(0, 4);
    const hybridTop4 = pickedHybridChunks.length > 0 ? pickedHybridChunks : rrfTop15.slice(0, 4).map((x) => x.chunk);

    const baseSources = baselineTop4.map((c) => ({ filename: c.filename, pageNumber: c.pageNumber }));
    const hybridSources = hybridTop4.map((c) => ({ filename: c.filename, pageNumber: c.pageNumber }));

    const clamp01 = (v: number) => Math.max(0, Math.min(1, Number(v) || 0));

    cases.push({
      caseId: evalCase.id,
      question: evalCase.question,
      category: evalCase.category,
      expectedDoc: evalCase.expectedDoc,
      expectedPages: evalCase.expectedPages,
      shouldRefuse: evalCase.shouldRefuse,
      baseline: {
        answer: judged.baseline.answer,
        topSources: baseSources,
        faithfulness: clamp01(judged.baseline.faithfulness),
        answerRelevance: clamp01(judged.baseline.answerRelevance),
        contextPrecision: clamp01(judged.baseline.contextPrecision),
        hitAt4: checkHitAt4(evalCase, baseSources),
        refusedCorrectly: evalCase.shouldRefuse ? Boolean(judged.baseline.refusedCorrectly) : null,
        latencyMs: baseRetrieveMs + Math.round(judgeMs * 0.4),
      },
      hybridRerank: {
        answer: judged.hybrid.answer,
        topSources: hybridSources,
        faithfulness: clamp01(judged.hybrid.faithfulness),
        answerRelevance: clamp01(judged.hybrid.answerRelevance),
        contextPrecision: clamp01(judged.hybrid.contextPrecision),
        hitAt4: checkHitAt4(evalCase, hybridSources),
        refusedCorrectly: evalCase.shouldRefuse ? Boolean(judged.hybrid.refusedCorrectly) : null,
        latencyMs: hybridRrfMs + Math.round(judgeMs * 0.6),
      },
    });
  }

  const refusalCases = cases.filter((c) => c.shouldRefuse);
  const answerableCases = cases.filter((c) => !c.shouldRefuse);

  const baselineScores: EvalPipelineScores = {
    faithfulness: avg(cases.map((c) => c.baseline.faithfulness)),
    answerRelevance: avg(cases.map((c) => c.baseline.answerRelevance)),
    contextPrecision: avg(cases.map((c) => c.baseline.contextPrecision)),
    refusalAccuracy:
      refusalCases.length > 0
        ? avg(refusalCases.map((c) => (c.baseline.refusedCorrectly ? 1 : 0)))
        : null,
    hitAt4: answerableCases.length > 0 ? avg(answerableCases.map((c) => (c.baseline.hitAt4 ? 1 : 0))) > 0.5 : false,
    avgLatencyMs: Math.round(avg(cases.map((c) => c.baseline.latencyMs))),
  };

  const hybridScores: EvalPipelineScores = {
    faithfulness: avg(cases.map((c) => c.hybridRerank.faithfulness)),
    answerRelevance: avg(cases.map((c) => c.hybridRerank.answerRelevance)),
    contextPrecision: avg(cases.map((c) => c.hybridRerank.contextPrecision)),
    refusalAccuracy:
      refusalCases.length > 0
        ? avg(refusalCases.map((c) => (c.hybridRerank.refusedCorrectly ? 1 : 0)))
        : null,
    hitAt4: answerableCases.length > 0 ? avg(answerableCases.map((c) => (c.hybridRerank.hitAt4 ? 1 : 0))) > 0.5 : false,
    avgLatencyMs: Math.round(avg(cases.map((c) => c.hybridRerank.latencyMs))),
  };

  const baseHitRate =
    answerableCases.length > 0
      ? answerableCases.filter((c) => c.baseline.hitAt4).length / answerableCases.length
      : 0;
  const hybHitRate =
    answerableCases.length > 0
      ? answerableCases.filter((c) => c.hybridRerank.hitAt4).length / answerableCases.length
      : 0;

  const summary: EvalRunSummary = {
    runId: `eval-${Date.now()}`,
    timestamp: new Date().toISOString(),
    sampleSize: cases.length,
    judgeModel: JUDGE_MODEL,
    baseline: baselineScores,
    hybridRerank: hybridScores,
    delta: {
      faithfulnessPct: pctDelta(hybridScores.faithfulness, baselineScores.faithfulness),
      answerRelevancePct: pctDelta(hybridScores.answerRelevance, baselineScores.answerRelevance),
      contextPrecisionPct: pctDelta(hybridScores.contextPrecision, baselineScores.contextPrecision),
      hitAt4Pct: pctDelta(hybHitRate, baseHitRate),
      refusalAccuracyPct: pctDelta(
        hybridScores.refusalAccuracy ?? 0,
        baselineScores.refusalAccuracy ?? 0,
      ),
    },
    cases,
  };

  saveLastEval(summary);
  return summary;
}
