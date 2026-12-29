import { useRef, useState } from 'react';
import { FileUp, X, Loader2, AlertCircle } from 'lucide-react';
import type { IndexStatusResponse } from '../types/rag';

interface UploadDialogProps {
  open: boolean;
  onClose: () => void;
  onIngested: (status: IndexStatusResponse, warning?: string) => void;
  onLoadSamples: () => Promise<void>;
  loadingSamples: boolean;
}

export function UploadDialog({
  open,
  onClose,
  onIngested,
  onLoadSamples,
  loadingSamples,
}: UploadDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleFilePick = (file: File | null) => {
    setError(null);
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setError('File exceeds the 15 MB limit for inline parsing.');
      return;
    }
    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setSubmitting(true);
    setError(null);

    try {
      const lower = selectedFile.name.toLowerCase();
      const isPlainText = lower.endsWith('.md') || lower.endsWith('.txt') || selectedFile.type.startsWith('text/');

      let payload: Record<string, string>;
      if (isPlainText) {
        const textContent = await selectedFile.text();
        payload = {
          filename: selectedFile.name,
          mimeType: selectedFile.type || 'text/markdown',
          textContent,
        };
      } else {
        const arrayBuf = await selectedFile.arrayBuffer();
        const bytes = new Uint8Array(arrayBuf);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        const base64Data = btoa(binary);
        payload = {
          filename: selectedFile.name,
          mimeType: selectedFile.type || (lower.endsWith('.pdf') ? 'application/pdf' : 'image/png'),
          base64Data,
        };
      }

      const res = await fetch('/api/documents/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Document ingestion failed.');
      }

      setSelectedFile(null);
      onIngested(data.status, data.warning);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">Ingest Document</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <p className="text-sm leading-relaxed text-slate-600">
            Upload a complex PDF, scanned page image, or Markdown file. Tables and page numbers are preserved intact before indexing dense Gemini vectors and BM25 sparse terms.
          </p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0] ?? null;
              handleFilePick(file);
            }}
            onClick={() => inputRef.current?.click()}
            className={`cursor-pointer rounded-md border border-dashed px-6 py-8 text-center transition-colors ${
              dragging
                ? 'border-blue-600 bg-blue-50/50'
                : 'border-slate-300 bg-slate-50 hover:border-slate-400 hover:bg-slate-100/70'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.md,.txt,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => handleFilePick(e.target.files?.[0] ?? null)}
            />
            <FileUp className="mx-auto mb-3 h-6 w-6 text-slate-500" />
            {selectedFile ? (
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-900">{selectedFile.name}</p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {(selectedFile.size / 1024).toFixed(1)} KB · Click to replace
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-800">
                  Drop a PDF, image, or Markdown file here
                </p>
                <p className="text-xs text-slate-500">
                  Supports .pdf, .md, .txt, .png, .jpg up to 15 MB
                </p>
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              disabled={submitting || loadingSamples}
              onClick={async () => {
                await onLoadSamples();
                onClose();
              }}
              className="text-xs font-medium text-blue-700 transition-colors hover:text-blue-900 hover:underline disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {loadingSamples ? 'Indexing sample corpus…' : 'Load 3 sample PDFs instead'}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedFile || submitting}
                onClick={handleUpload}
                className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {submitting ? 'Parsing & Indexing…' : 'Parse & Index'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
