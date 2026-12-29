import { useEffect, useState } from 'react';
import { FileText, Trash2, Loader2, Code, Eye } from 'lucide-react';
import type { IndexedChunk, IndexedDocument, IndexStatusResponse } from '../types/rag';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ChunkWithPreview extends IndexedChunk {
  embeddingPreview?: number[];
}

interface DocumentsViewProps {
  status: IndexStatusResponse;
  loadingSamples: boolean;
  onLoadSamples: () => Promise<void>;
  onOpenUpload: () => void;
  onDeleted: (status: IndexStatusResponse) => void;
}

type ViewerTab = 'markdown' | 'tables' | 'chunks';

export function DocumentsView({
  status,
  loadingSamples,
  onLoadSamples,
  onOpenUpload,
  onDeleted,
}: DocumentsViewProps) {
  const [selectedDocId, setSelectedDocId] = useState<string | null>(
    status.documents[0]?.id ?? null,
  );
  const [viewerTab, setViewerTab] = useState<ViewerTab>('markdown');
  const [activePage, setActivePage] = useState<number>(1);
  const [showRawMd, setShowRawMd] = useState(false);
  const [chunks, setChunks] = useState<ChunkWithPreview[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedDocId && status.documents.length > 0) {
      setSelectedDocId(status.documents[0].id);
    } else if (selectedDocId && !status.documents.some((d) => d.id === selectedDocId)) {
      setSelectedDocId(status.documents[0]?.id ?? null);
    }
  }, [status.documents, selectedDocId]);

  const selectedDoc: IndexedDocument | null =
    status.documents.find((d) => d.id === selectedDocId) ?? null;

  useEffect(() => {
    setActivePage(1);
    if (!selectedDocId) {
      setChunks([]);
      return;
    }
    let cancelled = false;
    setLoadingChunks(true);
    fetch(`/api/documents/${encodeURIComponent(selectedDocId)}/chunks`)
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data.chunks)) {
          setChunks(data.chunks);
        }
      })
      .catch(() => {
        if (!cancelled) setChunks([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingChunks(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedDocId]);

  const handleDelete = async (docId: string) => {
    setDeletingId(docId);
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(docId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = await res.json();
        onDeleted(data.status);
      }
    } finally {
      setDeletingId(null);
    }
  };

  if (status.documents.length === 0) {
    return (
      <div className="mx-auto max-w-[1200px] px-6 py-16">
        <div className="mx-auto max-w-lg rounded-lg border border-slate-200 bg-white px-8 py-12 text-center">
          <FileText className="mx-auto mb-4 h-7 w-7 text-slate-400" />
          <h2 className="text-lg font-semibold text-slate-900">No documents indexed yet</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Load the 3 bundled sample PDFs (financial report, hydraulic controller manual, and battery electrolyte paper) or upload your own document to inspect parsed Markdown, preserved tables, and chunk vectors.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={loadingSamples}
              onClick={onLoadSamples}
              className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
            >
              {loadingSamples && <Loader2 className="h-4 w-4 animate-spin" />}
              {loadingSamples ? 'Indexing Samples…' : 'Index 3 Sample PDFs'}
            </button>
            <button
              type="button"
              onClick={onOpenUpload}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              Upload PDF
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentPage =
    selectedDoc?.pages.find((p) => p.pageNumber === activePage) ?? selectedDoc?.pages[0] ?? null;

  return (
    <div className="mx-auto max-w-[1360px] px-6 py-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Document List Rail */}
        <aside className="space-y-3 lg:col-span-4 xl:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Indexed Corpus ({status.documents.length})
            </h2>
            <button
              type="button"
              onClick={onOpenUpload}
              className="text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap"
            >
              Add file
            </button>
          </div>

          <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
            {status.documents.map((doc) => {
              const active = doc.id === selectedDoc?.id;
              return (
                <div
                  key={doc.id}
                  onClick={() => setSelectedDocId(doc.id)}
                  className={`cursor-pointer px-4 py-3.5 transition-colors ${
                    active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs text-slate-500">{doc.category}</p>
                      <p
                        className={`truncate font-mono text-xs font-medium ${
                          active ? 'text-blue-900' : 'text-slate-900'
                        }`}
                        title={doc.filename}
                      >
                        {doc.filename}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {doc.pageCount} pages · {doc.tableCount} tables · {doc.chunkCount} chunks
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(doc.id);
                      }}
                      disabled={deletingId === doc.id}
                      className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-red-700 disabled:opacity-50"
                      aria-label={`Remove ${doc.filename}`}
                    >
                      {deletingId === doc.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Document Inspector Panel */}
        <section className="min-w-0 lg:col-span-8 xl:col-span-9">
          {selectedDoc && (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              {/* Header */}
              <div className="flex flex-col justify-between gap-4 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center">
                <div className="min-w-0 space-y-1">
                  <h3 className="truncate font-mono text-sm font-semibold text-slate-900">
                    {selectedDoc.filename}
                  </h3>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {selectedDoc.parserEngine} · {selectedDoc.hasDenseVectors ? `${selectedDoc.embeddingModel} (${selectedDoc.embeddingDim}-d)` : 'BM25 sparse only'}
                  </p>
                </div>

                {/* Segmented Tabs */}
                <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1 shrink-0">
                  {([
                    ['markdown', 'Parsed Pages'],
                    ['tables', `Tables (${selectedDoc.tableCount})`],
                    ['chunks', `Chunks (${selectedDoc.chunkCount})`],
                  ] as Array<[ViewerTab, string]>).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setViewerTab(key)}
                      className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        viewerTab === key
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Parsed Pages View */}
              {viewerTab === 'markdown' && currentPage && (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-6 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedDoc.pages.map((p) => (
                        <button
                          key={p.pageNumber}
                          type="button"
                          onClick={() => setActivePage(p.pageNumber)}
                          className={`rounded px-2.5 py-1 text-xs font-medium transition-colors tabular-nums whitespace-nowrap ${
                            currentPage.pageNumber === p.pageNumber
                              ? 'bg-slate-900 text-white'
                              : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900'
                          }`}
                        >
                          Page {p.pageNumber}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowRawMd((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition-colors hover:text-slate-900 whitespace-nowrap"
                    >
                      {showRawMd ? <Eye className="h-3.5 w-3.5" /> : <Code className="h-3.5 w-3.5" />}
                      {showRawMd ? 'Rendered Markdown' : 'Raw Markdown'}
                    </button>
                  </div>

                  <div className="p-6">
                    <div className="mb-4 flex items-center justify-between gap-4 border-b border-slate-100 pb-3 text-xs text-slate-500">
                      <span>Section: {currentPage.sectionTitle}</span>
                      <span className="tabular-nums">
                        Page {currentPage.pageNumber} of {selectedDoc.pageCount} · {currentPage.tableCount} table{currentPage.tableCount === 1 ? '' : 's'}
                      </span>
                    </div>

                    {showRawMd ? (
                      <pre className="overflow-x-auto rounded-md border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
                        {currentPage.markdown}
                      </pre>
                    ) : (
                      <MarkdownRenderer content={currentPage.markdown} />
                    )}
                  </div>
                </div>
              )}

              {/* Extracted Tables View */}
              {viewerTab === 'tables' && (
                <div className="divide-y divide-slate-200">
                  {selectedDoc.tables.length === 0 ? (
                    <div className="px-6 py-12 text-center text-sm text-slate-500">
                      No Markdown tables were detected in this document.
                    </div>
                  ) : (
                    selectedDoc.tables.map((tbl) => (
                      <div key={tbl.id} className="space-y-3 p-6">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h4 className="text-sm font-semibold text-slate-900">{tbl.title}</h4>
                          <span className="text-xs text-slate-500 tabular-nums">
                            Page {tbl.pageNumber} · {tbl.headers.length} cols × {tbl.rows.length} rows
                          </span>
                        </div>
                        <MarkdownRenderer content={tbl.markdown} compact />
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Indexed Chunks View */}
              {viewerTab === 'chunks' && (
                <div className="divide-y divide-slate-200">
                  {loadingChunks ? (
                    <div className="flex items-center justify-center gap-2 px-6 py-12 text-sm text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading indexed chunks…
                    </div>
                  ) : (
                    chunks.map((chunk) => (
                      <div key={chunk.id} className="space-y-3 p-6">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                          <span>
                            Chunk {chunk.chunkIndex + 1} · Page {chunk.pageNumber} · {chunk.sectionTitle}
                          </span>
                          <span>
                            {chunk.tokenCount} tok · {chunk.hasTable ? 'Table intact' : 'Prose'} · id {chunk.id}
                          </span>
                        </div>

                        <MarkdownRenderer content={chunk.content} compact />

                        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 text-xs lg:grid-cols-2">
                          <div>
                            <p className="mb-1 text-slate-500">Top BM25 Sparse Terms</p>
                            <p className="font-mono text-[11px] leading-relaxed text-slate-700">
                              {chunk.sparseTerms
                                .slice(0, 8)
                                .map((t) => `${t.term}:${t.weight.toFixed(2)}`)
                                .join('  ·  ')}
                            </p>
                          </div>
                          <div>
                            <p className="mb-1 text-slate-500">
                              Dense Vector ({chunk.embeddingDim ? `${chunk.embeddingDim}-d ${chunk.embeddingModel}` : 'Not embedded'})
                            </p>
                            <p className="truncate font-mono text-[11px] leading-relaxed text-slate-700 tabular-nums">
                              {chunk.embeddingPreview
                                ? `[${chunk.embeddingPreview.join(', ')}, …]`
                                : 'No dense vector stored'}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
