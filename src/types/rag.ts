export interface ExtractedTable {
  id: string;
  pageNumber: number;
  title: string;
  headers: string[];
  rows: string[][];
  markdown: string;
}

export interface ParsedPage {
  pageNumber: number;
  sectionTitle: string;
  markdown: string;
  tableCount: number;
}

export interface SparseTermWeight {
  term: string;
  weight: number;
  tf: number;
}

export interface IndexedChunk {
  id: string;
  docId: string;
  filename: string;
  pageNumber: number;
  chunkIndex: number;
  sectionTitle: string;
  content: string;
  hasTable: boolean;
  tokenCount: number;
  charCount: number;
  embedding?: number[];
  embeddingModel?: string;
  embeddingDim?: number;
  sparseTerms: SparseTermWeight[];
  docLength: number;
}

export interface IndexedDocument {
  id: string;
  filename: string;
  category: 'Financial Report' | 'Technical Manual' | 'Research Paper' | 'Uploaded Document';
  mimeType: string;
  sizeBytes: number;
  pageCount: number;
  tableCount: number;
  chunkCount: number;
  ingestedAt: string;
  parserEngine: string;
  embeddingModel: string;
  embeddingDim: number;
  hasDenseVectors: boolean;
  pages: ParsedPage[];
  tables: ExtractedTable[];
}

export type SearchMode = 'hybrid' | 'dense' | 'sparse';

export interface SearchRequest {
  query: string;
  mode: SearchMode;
  alpha: number;
  rrfK: number;
  candidateLimit: number;
  topK: number;
  enableRerank: boolean;
  docIds?: string[];
  tablesOnly?: boolean;
}

export interface SearchResultItem {
  chunk: IndexedChunk;
  denseScore: number | null;
  denseRank: number | null;
  sparseScore: number;
  sparseRank: number | null;
  rrfScore: number;
  rrfRank: number;
  rerankScore: number | null;
  rerankRank: number | null;
  rerankReason: string | null;
  finalRank: number;
  rankDelta: number;
  selected: boolean;
  matchedTerms: string[];
}

export interface SearchResponse {
  query: string;
  mode: SearchMode;
  alpha: number;
  rrfK: number;
  candidateLimit: number;
  topK: number;
  rerankApplied: boolean;
  rerankEngine: string;
  denseAvailable: boolean;
  totalIndexedChunks: number;
  latencyMs: {
    embed: number;
    retrieve: number;
    rerank: number;
    total: number;
  };
  results: SearchResultItem[];
  topResults: SearchResultItem[];
  warning?: string;
}

export interface IndexStatusResponse {
  documents: IndexedDocument[];
  totalChunks: number;
  totalTables: number;
  totalPages: number;
  denseVectorCount: number;
  embeddingModel: string;
  embeddingDim: number;
  bm25VocabSize: number;
  avgChunkTokens: number;
  sampleDocsAvailable: Array<{
    id: string;
    filename: string;
    category: IndexedDocument['category'];
    pageCount: number;
    tableCount: number;
    summary: string;
  }>;
  qdrantConfig: {
    collectionName: string;
    denseVectorName: string;
    sparseVectorName: string;
    distance: string;
    chunkSizeTokens: number;
    chunkOverlapTokens: number;
    retrievalTopN: number;
    rerankTopK: number;
  };
}

export interface RepoFile {
  path: string;
  week?: 1 | 2 | 3 | 4;
  language: 'python' | 'yaml' | 'toml' | 'markdown' | 'env' | 'text' | 'dockerfile' | 'json';
  description: string;
  content: string;
}

// ---------- Week 2: Agentic Workflow, Citations & Guardrails ----------

export interface CitationItem {
  id: string;
  label: string; // e.g., "[1]"
  sourceType: 'document' | 'web';
  filename: string;
  pageNumber?: number;
  sectionTitle?: string;
  hasTable?: boolean;
  excerpt: string;
  fullContent: string;
  confidence: number; // 0..1
  rrfScore?: number;
  denseScore?: number | null;
  sparseScore?: number;
  rerankScore?: number | null;
  url?: string;
  title?: string;
}

export interface AgentTraceStep {
  node: 'retrieve' | 'grade_relevance' | 'web_search' | 'clarify' | 'refuse' | 'generate';
  label: string;
  status: 'completed' | 'fallback' | 'skipped';
  detail: string;
  durationMs: number;
}

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  route?: 'documents' | 'web_search' | 'refusal' | 'clarify';
  grounded?: boolean;
  confidence?: number;
  citations?: CitationItem[];
  webSources?: Array<{ url: string; title?: string }>;
  trace?: AgentTraceStep[];
  latencyMs?: number;
  firstTokenMs?: number;
  relevanceScore?: number;
  warning?: string;
  streaming?: boolean;
}

// ---------- Week 3: Automated Evaluation (Ragas-Style Benchmarks) ----------

export type EvalQuestionType = 'table_lookup' | 'exact_code' | 'multi_hop' | 'refusal';

export interface EvalCase {
  id: string;
  question: string;
  groundTruth: string;
  category: EvalQuestionType;
  expectedDoc: string | null;
  expectedPages: number[];
  shouldRefuse: boolean;
}

export interface EvalPipelineScores {
  faithfulness: number; // 0..1
  answerRelevance: number; // 0..1
  contextPrecision: number; // 0..1
  refusalAccuracy: number | null; // 0..1 for refusal cases
  hitAt4: boolean; // Whether expected doc + page appeared in top 4
  avgLatencyMs: number;
}

export interface EvalCaseResult {
  caseId: string;
  question: string;
  category: EvalQuestionType;
  expectedDoc: string | null;
  expectedPages: number[];
  shouldRefuse: boolean;
  baseline: {
    answer: string;
    topSources: Array<{ filename: string; pageNumber: number }>;
    faithfulness: number;
    answerRelevance: number;
    contextPrecision: number;
    hitAt4: boolean;
    refusedCorrectly: boolean | null;
    latencyMs: number;
  };
  hybridRerank: {
    answer: string;
    topSources: Array<{ filename: string; pageNumber: number }>;
    faithfulness: number;
    answerRelevance: number;
    contextPrecision: number;
    hitAt4: boolean;
    refusedCorrectly: boolean | null;
    latencyMs: number;
  };
}

export interface EvalRunSummary {
  runId: string;
  timestamp: string;
  sampleSize: number;
  judgeModel: string;
  baseline: EvalPipelineScores;
  hybridRerank: EvalPipelineScores;
  delta: {
    faithfulnessPct: number;
    answerRelevancePct: number;
    contextPrecisionPct: number;
    hitAt4Pct: number;
    refusalAccuracyPct: number;
  };
  cases: EvalCaseResult[];
  warning?: string;
}
