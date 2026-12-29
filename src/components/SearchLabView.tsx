import { useState } from 'react';
import { Search, Loader2, AlertCircle, SlidersHorizontal, ArrowUp, ArrowDown, Minus } from 'lucide-react';
import type { IndexStatusResponse, SearchMode, SearchResponse, SearchResultItem } from '../types/rag';
import { MarkdownRenderer } from './MarkdownRenderer';

interface SearchLabViewProps {
  status: IndexStatusResponse;
  loadingSamples: boolean;
  onLoadSamples: () => Promise<void>;
}

const PRESET_QUERIES = [
  'HX-4000-B7 flange bolt torque tolerance and P/N 8842-R3',
  'Q4 FY25 gross margin YoY delta and FleetOS ARR',
  'Li6PS5Cl ionic conductivity at 60°C and activation energy',
  'Fault code E-407 trip threshold and remediation',
];

export function SearchLabView({ status, loadingSamples, onLoadSamples }: SearchLabViewProps) {
  const [query, setQuery] = useState(PRESET_QUERIES[0]);
  const [mode, setMode] = useState<SearchMode>('hybrid');
  const [alpha, setAlpha] = useState(0.5);
  const [candidateLimit, setCandidateLimit] = useState(15);
  const [topK, setTopK] = useState(4);
  const [enableRerank, setEnableRerank] = useState(true);
  const [tablesOnly, setTablesOnly] = useState(false);
  const [docFilter, setDocFilter] = useState<string>('all');
  const [showControls, setShowControls] = useState(false);

  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(null);

  const executeSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? query).trim();
    if (!q) return;
    setSearching(true);
    setError(null);
    setInspectedId(null);

    try {
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          mode,
          alpha,
          rrfK: 60,
          candidateLimit,
          topK,
          enableRerank,
          tablesOnly,
          docIds: docFilter === 'all' ? undefined : [docFilter],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Search request failed.');
      }
      setResponse(data as SearchResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  if (status.totalChunks === 0) {
    return (
      <div className="mx-auto max-w-[1200px] px-6 py-16">
        <div className="mx-auto max-w-lg rounded-lg border border-slate-200 bg-white px-8 py-12 text-center">
          <Search className="mx-auto mb-4 h-7 w-7 text-slate-400" />
          <h2 className="text-lg font-semibold text-slate-900">Index documents before searching</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Load the 3 bundled sample PDFs to test Dense Vector search, BM25 Sparse keyword search, Reciprocal Rank Fusion (Top 15), and cross-encoder Re-Ranking (Top 4).
          </p>
          <button
            type="button"
            disabled={loadingSamples}
            onClick={onLoadSamples}
            className="mt-6 inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
          >
            {loadingSamples && <Loader2 className="h-4 w-4 animate-spin" />}
            {loadingSamples ? 'Indexing 3 Sample PDFs…' : 'Index 3 Sample PDFs'}
          </button>
        </div>
      </div>
    );
  }

  const inspectedItem: SearchResultItem | null =
    response?.results.find((r) => r.chunk.id === inspectedId) ?? null;

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 px-6 py-8">
      {/* Query Bar & Controls */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeSearch();
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search exact part numbers, financial metrics, dates, or technical concepts…"
              className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {searching && <Loader2 className="h-4 w-4 animate-spin" />}
            {searching ? 'Retrieving…' : 'Run Search'}
          </button>
          <button
            type="button"
            onClick={() => setShowControls((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3.5 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              showControls
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Parameters
          </button>
        </form>

        {/* Preset Queries */}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
          <span>Try:</span>
          {PRESET_QUERIES.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setQuery(preset);
                executeSearch(preset);
              }}
              className="text-left text-slate-700 underline-offset-2 transition-colors hover:text-blue-700 hover:underline"
            >
              {preset}
            </button>
          ))}
        </div>

        {/* Mode & Inline Quick Filters */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1">
              {([
                ['hybrid', 'Hybrid RRF'],
                ['dense', 'Dense Only'],
                ['sparse', 'BM25 Only'],
              ] as Array<[SearchMode, string]>).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setMode(val)}
                  className={`rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    mode === val
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 select-none">
              <input
                type="checkbox"
                checked={enableRerank}
                onChange={(e) => setEnableRerank(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>Re-rank Top {candidateLimit} → Top {topK}</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 select-none">
              <input
                type="checkbox"
                checked={tablesOnly}
                onChange={(e) => setTablesOnly(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>Tables only</span>
            </label>
          </div>

          <select
            value={docFilter}
            onChange={(e) => setDocFilter(e.target.value)}
            aria-label="Filter by document"
            className="max-w-[260px] truncate rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">All documents ({status.documents.length})</option>
            {status.documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.filename}
              </option>
            ))}
          </select>
        </div>

        {/* Expandable Tuning Parameters */}
        {showControls && (
          <div className="mt-4 grid grid-cols-1 gap-6 border-t border-slate-100 pt-4 sm:grid-cols-3">
            <label className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-slate-700">
                <span>RRF Dense Weight (α)</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {alpha.toFixed(2)} dense / {(1 - alpha).toFixed(2)} BM25
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={alpha}
                disabled={mode !== 'hybrid'}
                onChange={(e) => setAlpha(Number(e.target.value))}
                className="w-full accent-blue-700 disabled:opacity-40"
              />
            </label>

            <label className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-slate-700">
                <span>Stage 1 Candidate Pool</span>
                <span className="font-mono tabular-nums text-slate-900">{candidateLimit} chunks</span>
              </div>
              <input
                type="range"
                min={6}
                max={25}
                step={1}
                value={candidateLimit}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setCandidateLimit(next);
                  if (topK > next) setTopK(next);
                }}
                className="w-full accent-blue-700"
              />
            </label>

            <label className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-slate-700">
                <span>Stage 2 Final Cutoff (Top K)</span>
                <span className="font-mono tabular-nums text-slate-900">{topK} chunks</span>
              </div>
              <input
                type="range"
                min={1}
                max={Math.min(10, candidateLimit)}
                step={1}
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </label>
          </div>
        )}
      </section>

      {error && (
        <div className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {response?.warning && (
        <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>{response.warning}</span>
        </div>
      )}

      {!response && !searching && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-700">
            Select a preset query or enter your own search above to inspect Top 15 → Top 4 retrieval
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Compare dense cosine rank, BM25 sparse rank, RRF fusion score, and cross-encoder re-rank promotions side by side.
          </p>
        </div>
      )}

      {response && (
        <>
          {/* Compact Search Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-3 text-xs text-slate-600 tabular-nums">
            <div className="flex flex-wrap items-center gap-x-2">
              <span className="font-medium text-slate-900">
                Top {response.topResults.length} selected from {response.results.length} candidates
              </span>
              <span aria-hidden="true">·</span>
              <span>Mode: {response.mode.toUpperCase()}</span>
              <span aria-hidden="true">·</span>
              <span>Re-ranker: {response.rerankEngine}</span>
            </div>
            <div className="font-mono text-[11px] text-slate-500">
              embed {response.latencyMs.embed}ms · retrieve {response.latencyMs.retrieve}ms · rerank {response.latencyMs.rerank}ms · total {response.latencyMs.total}ms
            </div>
          </div>

          {/* Rank Comparison Strip for Top K Winners */}
          {response.topResults.length > 0 && (
            <section className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="mb-3 flex items-baseline justify-between gap-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Stage Funnel — Dense vs BM25 vs RRF → Final Top {response.topResults.length}
                </h2>
                <span className="text-xs text-slate-500">Lower rank number is better (#1 = top hit)</span>
              </div>
              <div className="space-y-2.5">
                {response.topResults.map((item) => {
                  const maxRank = Math.max(response.totalIndexedChunks, response.candidateLimit, 10);
                  const toWidth = (r: number | null) =>
                    r === null ? 0 : Math.max(8, Math.round(((maxRank - r + 1) / maxRank) * 100));

                  return (
                    <div
                      key={item.chunk.id}
                      className="grid grid-cols-1 items-center gap-3 border-t border-slate-100 pt-2.5 text-xs md:grid-cols-12"
                    >
                      <div className="min-w-0 md:col-span-4">
                        <p className="truncate font-medium text-slate-900">
                          #{item.finalRank} · {item.chunk.filename}
                        </p>
                        <p className="truncate text-slate-500 tabular-nums">
                          Page {item.chunk.pageNumber} · {item.chunk.sectionTitle}
                        </p>
                      </div>
                      <div className="grid grid-cols-4 gap-3 font-mono text-[11px] tabular-nums md:col-span-8">
                        <div>
                          <div className="mb-1 flex justify-between text-slate-500">
                            <span>Dense</span>
                            <span>{item.denseRank ? `#${item.denseRank}` : '—'}</span>
                          </div>
                          <div className="h-1.5 w-full rounded bg-slate-100">
                            <div
                              className="h-full rounded bg-slate-400"
                              style={{ width: `${toWidth(item.denseRank)}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="mb-1 flex justify-between text-slate-500">
                            <span>BM25</span>
                            <span>{item.sparseRank ? `#${item.sparseRank}` : '—'}</span>
                          </div>
                          <div className="h-1.5 w-full rounded bg-slate-100">
                            <div
                              className="h-full rounded bg-sky-600"
                              style={{ width: `${toWidth(item.sparseRank)}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="mb-1 flex justify-between text-slate-500">
                            <span>RRF</span>
                            <span>#{item.rrfRank}</span>
                          </div>
                          <div className="h-1.5 w-full rounded bg-slate-100">
                            <div
                              className="h-full rounded bg-indigo-500"
                              style={{ width: `${toWidth(item.rrfRank)}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="mb-1 flex justify-between font-semibold text-blue-800">
                            <span>Final</span>
                            <span>#{item.finalRank}</span>
                          </div>
                          <div className="h-1.5 w-full rounded bg-blue-100">
                            <div
                              className="h-full rounded bg-blue-700"
                              style={{ width: `${toWidth(item.finalRank)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Top 4 Re-Ranked Cards */}
          <section className="space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              Top {response.topResults.length} Retrieved Chunks
            </h2>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {response.topResults.map((item) => (
                <article
                  key={item.chunk.id}
                  className="flex flex-col rounded-lg border border-slate-200 bg-white p-5"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-mono text-xs font-semibold text-blue-800 tabular-nums">
                        Rank #{item.finalRank}
                        {response.rerankApplied && (
                          <span className="ml-2 font-normal text-slate-500">
                            (RRF #{item.rrfRank}
                            {item.rankDelta > 0
                              ? ` → ↑${item.rankDelta}`
                              : item.rankDelta < 0
                                ? ` → ↓${Math.abs(item.rankDelta)}`
                                : ' → same'}
                            )
                          </span>
                        )}
                      </p>
                      <p className="truncate text-xs text-slate-600 tabular-nums">
                        {item.chunk.filename} · Page {item.chunk.pageNumber}
                        {item.chunk.hasTable ? ' · Table intact' : ''}
                      </p>
                    </div>

                    <div className="font-mono text-[11px] text-slate-600 tabular-nums">
                      {item.rerankScore !== null ? (
                        <span>re-rank <strong className="text-slate-900">{item.rerankScore.toFixed(3)}</strong></span>
                      ) : (
                        <span>RRF <strong className="text-slate-900">{item.rrfScore.toFixed(4)}</strong></span>
                      )}
                    </div>
                  </div>

                  {item.rerankReason && (
                    <p className="mt-3 text-xs leading-relaxed text-slate-600">
                      <span className="font-medium text-slate-800">Re-rank note:</span> {item.rerankReason}
                    </p>
                  )}

                  <div className="mt-3 flex-1">
                    <MarkdownRenderer content={item.chunk.content} compact />
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500 tabular-nums">
                    <span className="font-mono">
                      dense {item.denseScore !== null ? item.denseScore.toFixed(3) : '—'} · bm25 {item.sparseScore.toFixed(2)} · rrf {item.rrfScore.toFixed(4)}
                    </span>
                    {item.matchedTerms.length > 0 && (
                      <span className="truncate">
                        Matched: {item.matchedTerms.slice(0, 5).join(', ')}
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* Full Candidate Pool Table (Top 15) */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-base font-semibold text-slate-900">
                Stage 1 Candidate Pool ({response.results.length} chunks)
              </h2>
              <span className="text-xs text-slate-500">Click any row to inspect full chunk content</span>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full min-w-[760px] text-left text-xs tabular-nums">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Final</th>
                    <th className="px-4 py-2.5 font-semibold">Source</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Page</th>
                    <th className="px-4 py-2.5 font-semibold">Type</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Dense</th>
                    <th className="px-4 py-2.5 text-right font-semibold">BM25</th>
                    <th className="px-4 py-2.5 text-right font-semibold">RRF (Rank)</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Re-Rank</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Δ</th>
                    <th className="px-4 py-2.5 font-semibold">Cutoff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {response.results.map((item) => {
                    const isInspected = inspectedId === item.chunk.id;
                    return (
                      <tr
                        key={item.chunk.id}
                        onClick={() => setInspectedId(isInspected ? null : item.chunk.id)}
                        className={`cursor-pointer transition-colors ${
                          isInspected
                            ? 'bg-blue-50/80'
                            : item.selected
                              ? 'bg-white hover:bg-slate-50'
                              : 'text-slate-500 hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                          #{item.finalRank}
                        </td>
                        <td className="max-w-[260px] px-4 py-2.5">
                          <p className="truncate font-medium text-slate-900">{item.chunk.filename}</p>
                          <p className="truncate text-[11px] text-slate-500">{item.chunk.sectionTitle}</p>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">{item.chunk.pageNumber}</td>
                        <td className="px-4 py-2.5">{item.chunk.hasTable ? 'Table' : 'Prose'}</td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {item.denseScore !== null ? `${item.denseScore.toFixed(3)} (#${item.denseRank})` : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {item.sparseScore.toFixed(2)} {item.sparseRank ? `(#${item.sparseRank})` : ''}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {item.rrfScore.toFixed(4)} (#{item.rrfRank})
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-medium text-slate-900">
                          {item.rerankScore !== null ? item.rerankScore.toFixed(3) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {response.rerankApplied ? (
                            <span
                              className={`inline-flex items-center gap-0.5 ${
                                item.rankDelta > 0
                                  ? 'text-emerald-700'
                                  : item.rankDelta < 0
                                    ? 'text-amber-700'
                                    : 'text-slate-400'
                              }`}
                            >
                              {item.rankDelta > 0 ? (
                                <ArrowUp className="h-3 w-3" />
                              ) : item.rankDelta < 0 ? (
                                <ArrowDown className="h-3 w-3" />
                              ) : (
                                <Minus className="h-3 w-3" />
                              )}
                              {item.rankDelta === 0 ? '0' : Math.abs(item.rankDelta)}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-medium">
                          <span className={item.selected ? 'text-blue-700' : 'text-slate-400'}>
                            {item.selected ? 'Selected' : 'Filtered'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {inspectedItem && (
              <div className="rounded-lg border border-slate-200 bg-white p-6">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3 text-xs">
                  <span className="font-mono font-semibold text-slate-900">
                    {inspectedItem.chunk.filename} · Page {inspectedItem.chunk.pageNumber} · Chunk {inspectedItem.chunk.chunkIndex + 1}
                  </span>
                  <span className="text-slate-500">
                    {inspectedItem.chunk.tokenCount} tokens · id {inspectedItem.chunk.id}
                  </span>
                </div>
                {inspectedItem.rerankReason && (
                  <p className="mb-3 text-xs text-slate-600">
                    <strong className="text-slate-800">Re-rank reason:</strong> {inspectedItem.rerankReason}
                  </p>
                )}
                <MarkdownRenderer content={inspectedItem.chunk.content} compact />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
