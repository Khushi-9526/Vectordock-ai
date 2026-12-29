import { useEffect, useState } from 'react';
import { Loader2, AlertCircle } from 'lucide-react';
import type { IndexStatusResponse } from './types/rag';
import { PipelineView, type TabKey } from './components/PipelineView';
import { AgentChatView } from './components/AgentChatView';
import { DocumentsView } from './components/DocumentsView';
import { SearchLabView } from './components/SearchLabView';
import { EvaluationsView } from './components/EvaluationsView';
import { UploadDialog } from './components/UploadDialog';

const NAV_ITEMS: Array<{ key: TabKey; label: string }> = [
  { key: 'chat', label: 'Agent Chat' },
  { key: 'documents', label: 'Documents' },
  { key: 'search', label: 'Search Lab' },
  { key: 'evals', label: 'Evaluations' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('pipeline');
  const [status, setStatus] = useState<IndexStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingSamples, setLoadingSamples] = useState(false);
  const [bannerWarning, setBannerWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  const fetchStatus = async () => {
    setError(null);
    try {
      const res = await fetch('/api/index');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load index status.');
      setStatus(data as IndexStatusResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach backend server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleLoadSamples = async () => {
    setLoadingSamples(true);
    setError(null);
    setBannerWarning(null);
    try {
      const res = await fetch('/api/samples/ingest', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sample ingestion failed.');
      setStatus(data.status as IndexStatusResponse);
      if (data.warning) {
        setBannerWarning(data.warning);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sample ingestion failed.');
    } finally {
      setLoadingSamples(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Strict 3-Zone Top Bar Contract (brand — 5 concise nav links — 1 primary CTA) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between gap-8 px-6">
          <a
            href="#pipeline"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('pipeline');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            vectordock-ai
          </a>

          <nav className="flex items-center gap-6 overflow-x-auto text-sm font-medium">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`relative py-4 transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-blue-700" />
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Upload PDF
          </button>
        </div>
      </header>

      {(error || bannerWarning) && (
        <div className="mx-auto max-w-[1400px] px-6 pt-4">
          {error && (
            <div className="flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                className="font-medium text-red-700 hover:underline whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          )}
          {bannerWarning && (
            <div className="flex items-start justify-between gap-3 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>{bannerWarning}</span>
              </div>
              <button
                type="button"
                onClick={() => setBannerWarning(null)}
                className="font-medium text-amber-800 hover:underline whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      )}

      <main>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading workspace…</span>
          </div>
        ) : status ? (
          <>
            {activeTab === 'pipeline' && (
              <PipelineView
                status={status}
                loadingSamples={loadingSamples}
                onLoadSamples={handleLoadSamples}
                onNavigate={setActiveTab}
                onOpenUpload={() => setUploadOpen(true)}
              />
            )}
            {activeTab === 'chat' && (
              <AgentChatView
                status={status}
                loadingSamples={loadingSamples}
                onLoadSamples={handleLoadSamples}
              />
            )}
            {activeTab === 'documents' && (
              <DocumentsView
                status={status}
                loadingSamples={loadingSamples}
                onLoadSamples={handleLoadSamples}
                onOpenUpload={() => setUploadOpen(true)}
                onDeleted={(nextStatus) => setStatus(nextStatus)}
              />
            )}
            {activeTab === 'search' && (
              <SearchLabView
                status={status}
                loadingSamples={loadingSamples}
                onLoadSamples={handleLoadSamples}
              />
            )}
            {activeTab === 'evals' && (
              <EvaluationsView
                status={status}
                loadingSamples={loadingSamples}
                onLoadSamples={handleLoadSamples}
              />
            )}
          </>
        ) : null}
      </main>

      <UploadDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onIngested={(nextStatus, warning) => {
          setStatus(nextStatus);
          if (warning) setBannerWarning(warning);
          setActiveTab('documents');
        }}
        onLoadSamples={handleLoadSamples}
        loadingSamples={loadingSamples}
      />
    </div>
  );
}
