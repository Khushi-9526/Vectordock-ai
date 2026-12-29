import { ArrowRight, Loader2, MessageSquare, BarChart3, Search, FileText } from 'lucide-react';
import type { IndexStatusResponse } from '../types/rag';

export type TabKey = 'pipeline' | 'chat' | 'documents' | 'search' | 'evals';

interface PipelineViewProps {
  status: IndexStatusResponse;
  loadingSamples: boolean;
  onLoadSamples: () => Promise<void>;
  onNavigate: (tab: TabKey) => void;
  onOpenUpload: () => void;
}

export function PipelineView({
  status,
  loadingSamples,
  onLoadSamples,
  onNavigate,
  onOpenUpload,
}: PipelineViewProps) {
  const hasDocs = status.documents.length > 0;

  const weeks = [
    {
      index: 'Week 1',
      title: 'Layout-Aware Ingestion & Hybrid Search',
      tool: `${status.embeddingModel} + BM25 + RRF`,
      metric: `${status.totalChunks} chunks · ${status.totalTables} tables`,
      description: 'Extracts PDF tables intact into Markdown, indexes 768-d dense vectors with BM25 sparse terms, and re-ranks Top 15 candidates down to Top 4.',
      actionLabel: 'Open Documents & Search Lab',
      onClick: () => onNavigate('search'),
    },
    {
      index: 'Week 2',
      title: 'Agentic Routing & Citation Guardrails',
      tool: 'Retrieve → Grade → Route → Generate',
      metric: 'Inline [1] citations · refusal guardrail',
      description: 'Grades retrieved chunks before answering, routes out-of-scope public queries to live web search, and refuses unsupported private claims.',
      actionLabel: 'Open Agent Chat',
      onClick: () => onNavigate('chat'),
    },
    {
      index: 'Week 3',
      title: 'Automated Evaluation & Streaming',
      tool: '30 golden Q&A pairs + SSE streaming',
      metric: 'Faithfulness · Relevance · Precision',
      description: 'Benchmarks Baseline Dense-Only vs. Hybrid RRF + Re-Ranking across table lookups, exact part numbers, multi-hop queries, and refusal tests.',
      actionLabel: 'Open Evaluations',
      onClick: () => onNavigate('evals'),
    },
    {
      index: 'Stage 4',
      title: 'Split-Screen Research & Verification',
      tool: 'Live Cited Source Viewer',
      metric: 'Inline page citations & confidence',
      description: 'Pairs streaming research chat with an interactive cited PDF page viewer so every answer can be audited side by side against intact tables.',
      actionLabel: 'Inspect Documents',
      onClick: () => onNavigate('documents'),
    },
  ];

  return (
    <div className="mx-auto max-w-[1200px] space-y-10 px-6 py-10">
      {/* Hero */}
      <section className="flex flex-col justify-between gap-8 border-b border-slate-200 pb-10 lg:flex-row lg:items-end">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-medium text-slate-500">
            vectordock-ai · Multi-Modal Agentic RAG Workbench
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            From layout-aware PDF ingestion to cited streaming chat and automated evaluation
          </h1>
          <p className="text-[15px] leading-relaxed text-slate-600">
            Run the full four-stage retrieval agent interactively in the browser and verify Faithfulness, Answer Relevance, and Context Precision against 30 golden test questions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!hasDocs ? (
            <button
              type="button"
              disabled={loadingSamples}
              onClick={onLoadSamples}
              className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {loadingSamples && <Loader2 className="h-4 w-4 animate-spin" />}
              {loadingSamples ? 'Indexing 3 Sample PDFs…' : 'Index 3 Sample PDFs'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              Open Agent Chat
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenUpload}
            className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Upload Custom PDF
          </button>
        </div>
      </section>

      {/* Live Index Summary Row */}
      <section className="grid grid-cols-2 gap-6 border-b border-slate-200 pb-8 md:grid-cols-4">
        <div>
          <p className="text-xs text-slate-500">Indexed Documents</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {status.documents.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">{status.totalPages} parsed pages</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Tables Preserved</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {status.totalTables}
          </p>
          <p className="mt-1 text-xs text-slate-500">GFM Markdown intact</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Dense + Sparse Chunks</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {status.totalChunks}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {status.denseVectorCount} vectors · {status.bm25VocabSize} BM25 terms
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Golden Eval Suite</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            30
          </p>
          <p className="mt-1 text-xs text-slate-500">Tables, codes, multi-hop & refusals</p>
        </div>
      </section>

      {/* 4-Week Milestone Grid */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-semibold text-slate-900">Complete 4-Week Architecture</h2>
          <span className="text-xs text-slate-500">All stages active and downloadable</span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {weeks.map((week) => (
            <div
              key={week.index}
              className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-6 transition-colors hover:border-slate-300"
            >
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-4 text-xs text-slate-500">
                  <span>{week.index} · {week.tool}</span>
                  <span className="font-mono tabular-nums text-slate-700">{week.metric}</span>
                </div>
                <h3 className="text-base font-semibold text-slate-900">{week.title}</h3>
                <p className="text-sm leading-relaxed text-slate-600">{week.description}</p>
              </div>
              <div className="mt-5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={week.onClick}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 transition-colors hover:text-blue-900"
                >
                  {week.actionLabel}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Quick Navigation Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('chat')}
          className="flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
        >
          <MessageSquare className="h-4 w-4 text-slate-500" />
          Agent Chat
        </button>
        <button
          type="button"
          onClick={() => onNavigate('search')}
          className="flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
        >
          <Search className="h-4 w-4 text-slate-500" />
          Search Lab
        </button>
        <button
          type="button"
          onClick={() => onNavigate('evals')}
          className="flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
        >
          <BarChart3 className="h-4 w-4 text-slate-500" />
          Evaluations
        </button>
        <button
          type="button"
          onClick={() => onNavigate('documents')}
          className="flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
        >
          <FileText className="h-4 w-4 text-slate-500" />
          Documents
        </button>
      </section>
    </div>
  );
}
