import { useEffect, useState } from 'react';
import { Play, Loader2, AlertCircle, Check, X } from 'lucide-react';
import type { EvalCase, EvalRunSummary, IndexStatusResponse } from '../types/rag';

interface EvaluationsViewProps {
  status: IndexStatusResponse;
  loadingSamples: boolean;
  onLoadSamples: () => Promise<void>;
}

const CATEGORY_LABELS: Record<EvalCase['category'], string> = {
  table_lookup: 'Table lookup',
  exact_code: 'Exact code',
  multi_hop: 'Multi-hop',
  refusal: 'Refusal test',
};

export function EvaluationsView({ status, loadingSamples, onLoadSamples }: EvaluationsViewProps) {
  const [dataset, setDataset] = useState<EvalCase[]>([]);
  const [summary, setSummary] = useState<EvalRunSummary | null>(null);
  const [limit, setLimit] = useState<number>(8);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | EvalCase['category']>('all');

  useEffect(() => {
    fetch('/api/eval/dataset')
      .then((r) => r.json())
      .then((d) => setDataset(d.dataset ?? []))
      .catch(() => {});

    fetch('/api/eval/latest')
      .then((r) => r.json())
      .then((d) => {
        if (d.summary) setSummary(d.summary);
      })
      .catch(() => {});
  }, []);

  const handleRunEval = async () => {
    setRunning(true);
    setError(null);
    setSelectedCaseId(null);
    try {
      const res = await fetch('/api/eval/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Evaluation run failed.');
      setSummary(data.summary as EvalRunSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation run failed.');
    } finally {
      setRunning(false);
    }
  };

  const filteredDataset =
    categoryFilter === 'all' ? dataset : dataset.filter((d) => d.category === categoryFilter);

  const metricRows = summary
    ? [
        {
          label: 'Faithfulness',
          baseline: summary.baseline.faithfulness,
          hybrid: summary.hybridRerank.faithfulness,
          deltaPct: summary.delta.faithfulnessPct,
        },
        {
          label: 'Answer Relevance',
          baseline: summary.baseline.answerRelevance,
          hybrid: summary.hybridRerank.answerRelevance,
          deltaPct: summary.delta.answerRelevancePct,
        },
        {
          label: 'Context Precision',
          baseline: summary.baseline.contextPrecision,
          hybrid: summary.hybridRerank.contextPrecision,
          deltaPct: summary.delta.contextPrecisionPct,
        },
        {
          label: 'Refusal Accuracy',
          baseline: summary.baseline.refusalAccuracy ?? 0,
          hybrid: summary.hybridRerank.refusalAccuracy ?? 0,
          deltaPct: summary.delta.refusalAccuracyPct,
        },
      ]
    : [];

  return (
    <div className="mx-auto max-w-[1360px] space-y-8 px-6 py-8">
      {/* Header */}
      <section className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end">
        <div className="max-w-2xl space-y-1.5">
          <p className="text-xs font-medium text-slate-500">
            Week 3 Milestone · Automated Ragas-Style Evaluation
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Baseline Dense vs. Hybrid RRF + Re-Ranking
          </h1>
          <p className="text-sm text-slate-600">
            Scores Faithfulness, Answer Relevance, Context Precision, and Refusal Accuracy live against a 30-question golden dataset covering tables, exact part numbers, multi-hop synthesis, and unanswerable guardrail tests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <select
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            disabled={running}
            aria-label="Evaluation subset size"
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value={8}>8 stratified questions</option>
            <option value={16}>16 stratified questions</option>
            <option value={30}>Full 30-question suite</option>
          </select>

          {status.totalChunks === 0 ? (
            <button
              type="button"
              disabled={loadingSamples}
              onClick={onLoadSamples}
              className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
            >
              {loadingSamples && <Loader2 className="h-4 w-4 animate-spin" />}
              Index Samples First
            </button>
          ) : (
            <button
              type="button"
              disabled={running}
              onClick={handleRunEval}
              className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
            >
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {running ? `Evaluating ${limit} cases…` : 'Run Benchmark'}
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Benchmark Results */}
      {summary ? (
        <section className="space-y-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-500 tabular-nums">
            <span>
              Last run: {new Date(summary.timestamp).toLocaleString()} · {summary.sampleSize} evaluated cases · Judge: {summary.judgeModel}
            </span>
            <span className="font-mono">
              Hit@4 Δ: {summary.delta.hitAt4Pct >= 0 ? '+' : ''}{summary.delta.hitAt4Pct.toFixed(1)}%
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {metricRows.map((m) => (
              <div key={m.label} className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xs text-slate-500">{m.label}</p>
                  <span
                    className={`font-mono text-xs font-medium tabular-nums ${
                      m.deltaPct > 0
                        ? 'text-emerald-700'
                        : m.deltaPct < 0
                          ? 'text-amber-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {m.deltaPct >= 0 ? '+' : ''}{m.deltaPct.toFixed(1)} pp
                  </span>
                </div>
                <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {(m.hybrid * 100).toFixed(1)}%
                </p>

                <div className="mt-3 space-y-1.5 text-[11px] font-mono tabular-nums">
                  <div>
                    <div className="mb-0.5 flex justify-between text-slate-500">
                      <span>Baseline Dense</span>
                      <span>{(m.baseline * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-slate-100">
                      <div
                        className="h-full rounded bg-slate-400"
                        style={{ width: `${Math.round(m.baseline * 100)}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="mb-0.5 flex justify-between font-medium text-blue-800">
                      <span>Hybrid + Re-Rank</span>
                      <span>{(m.hybrid * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-blue-100">
                      <div
                        className="h-full rounded bg-blue-700"
                        style={{ width: `${Math.round(m.hybrid * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Per-case Results Table */}
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Per-Question Comparison ({summary.cases.length} evaluated)
            </h2>
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full min-w-[780px] text-left text-xs tabular-nums">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Case</th>
                    <th className="px-4 py-2.5 font-semibold">Question</th>
                    <th className="px-4 py-2.5 font-semibold">Category</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Base Faith.</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Hybrid Faith.</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Base Prec.</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Hybrid Prec.</th>
                    <th className="px-4 py-2.5 text-center font-semibold">Hit@4</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.cases.map((c) => {
                    const expanded = selectedCaseId === c.caseId;
                    return (
                      <tr
                        key={c.caseId}
                        onClick={() => setSelectedCaseId(expanded ? null : c.caseId)}
                        className={`cursor-pointer transition-colors ${
                          expanded ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-4 py-2.5 font-mono text-slate-500">{c.caseId}</td>
                        <td className="max-w-[340px] px-4 py-2.5 font-medium text-slate-900">
                          {c.question}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">{CATEGORY_LABELS[c.category]}</td>
                        <td className="px-4 py-2.5 text-right font-mono">{c.baseline.faithfulness.toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-blue-800">
                          {c.hybridRerank.faithfulness.toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">{c.baseline.contextPrecision.toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-blue-800">
                          {c.hybridRerank.contextPrecision.toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {c.shouldRefuse ? (
                            <span className="font-mono text-[11px] text-slate-600">
                              {c.hybridRerank.refusedCorrectly ? 'Refused OK' : 'Missed'}
                            </span>
                          ) : c.hybridRerank.hitAt4 ? (
                            <Check className="mx-auto h-4 w-4 text-emerald-600" />
                          ) : (
                            <X className="mx-auto h-4 w-4 text-amber-600" />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {selectedCaseId && (() => {
              const c = summary.cases.find((x) => x.caseId === selectedCaseId);
              if (!c) return null;
              return (
                <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-white p-5 md:grid-cols-2">
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-700">Baseline (Pure Dense Top 4)</h3>
                    <p className="text-xs leading-relaxed text-slate-700">{c.baseline.answer}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      Sources: {c.baseline.topSources.map((s) => `${s.filename.replace(/\.pdf$/i, '')} p.${s.pageNumber}`).join(', ')}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-blue-800">Hybrid RRF + Re-Rank (Top 15 → Top 4)</h3>
                    <p className="text-xs leading-relaxed text-slate-800">{c.hybridRerank.answer}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      Sources: {c.hybridRerank.topSources.map((s) => `${s.filename.replace(/\.pdf$/i, '')} p.${s.pageNumber}`).join(', ')}
                    </p>
                  </div>
                </div>
              );
            })()}
          </div>
        </section>
      ) : (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-800">
            No evaluation run saved yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Click “Run Benchmark” to score Baseline Dense vs. Hybrid RRF + Re-Ranking live on real documents.
          </p>
        </div>
      )}

      {/* Golden 30-Question Dataset Explorer */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">
            Golden Evaluation Dataset ({dataset.length} Q&A pairs)
          </h2>
          <div className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1">
            {([
              ['all', 'All (30)'],
              ['table_lookup', 'Tables'],
              ['exact_code', 'Codes'],
              ['multi_hop', 'Multi-hop'],
              ['refusal', 'Refusal'],
            ] as Array<['all' | EvalCase['category'], string]>).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCategoryFilter(key)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  categoryFilter === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-semibold">ID</th>
                <th className="px-4 py-2.5 font-semibold">Question</th>
                <th className="px-4 py-2.5 font-semibold">Type</th>
                <th className="px-4 py-2.5 font-semibold">Expected Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDataset.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono text-slate-500">{row.id}</td>
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-slate-900">{row.question}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">{row.groundTruth}</p>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                    {CATEGORY_LABELS[row.category]}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                    {row.shouldRefuse
                      ? 'Must refuse'
                      : `${row.expectedDoc?.replace(/\.pdf$/i, '')} p.${row.expectedPages.join(',')}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
