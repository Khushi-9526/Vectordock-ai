import { useRef, useState } from 'react';
import { Send, Loader2, ExternalLink, AlertCircle, Globe, FileText } from 'lucide-react';
import type { AgentChatMessage, AgentTraceStep, CitationItem, IndexStatusResponse } from '../types/rag';
import { MarkdownRenderer } from './MarkdownRenderer';

interface AgentChatViewProps {
  status: IndexStatusResponse;
  loadingSamples: boolean;
  onLoadSamples: () => Promise<void>;
}

const EXAMPLE_PROMPTS = [
  {
    label: 'Table lookup',
    query: 'What is the torque tolerance and threadlocker for P/N 8842-R3 on the HX-4000-B7?',
  },
  {
    label: 'Multi-hop',
    query: 'How much did FleetOS Cloud grow from FY2024 to FY2025, and what share of total revenue did it represent?',
  },
  {
    label: 'Refusal test',
    query: 'What was Apex Robotics dividend per share paid in Q3 FY25?',
  },
  {
    label: 'Web fallback',
    query: 'What is the current latest stable release version of Qdrant?',
  },
];

export function AgentChatView({ status, loadingSamples, onLoadSamples }: AgentChatViewProps) {
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [allowWebFallback, setAllowWebFallback] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCitationId, setSelectedCitationId] = useState<string | null>(null);
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const activeAssistantMessage =
    messages.find((m) => m.id === activeMessageId && m.role === 'assistant') ??
    [...messages].reverse().find((m) => m.role === 'assistant') ??
    null;

  const displayedCitations: CitationItem[] = activeAssistantMessage?.citations ?? [];
  const displayedTrace: AgentTraceStep[] = activeAssistantMessage?.trace ?? [];
  const selectedCitation =
    displayedCitations.find((c) => c.id === selectedCitationId) ??
    displayedCitations[0] ??
    null;

  const sendMessage = async (overrideQuery?: string) => {
    const query = (overrideQuery ?? input).trim();
    if (!query || streaming) return;

    setInput('');
    setError(null);

    const userMsg: AgentChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: query,
      createdAt: new Date().toISOString(),
    };
    const assistantId = `a-${Date.now() + 1}`;
    const assistantPlaceholder: AgentChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
      citations: [],
      trace: [],
      streaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setActiveMessageId(assistantId);
    setSelectedCitationId(null);
    setStreaming(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, allowWebFallback }),
      });

      if (!res.ok || !res.body) {
        const errBody = await res.json().catch(() => ({ error: 'Streaming request failed.' }));
        throw new Error(errBody.error || 'Streaming request failed.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';

        for (const chunk of parts) {
          const line = chunk.trim();
          if (!line.startsWith('data: ')) continue;
          const event = JSON.parse(line.slice(6));

          if (event.type === 'trace') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, trace: [...(m.trace ?? []), event.step as AgentTraceStep] }
                  : m,
              ),
            );
          } else if (event.type === 'meta') {
            const incomingCitations = (event.citations ?? []) as CitationItem[];
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      route: event.route,
                      relevanceScore: event.relevanceScore,
                      grounded: event.grounded,
                      citations: incomingCitations,
                      warning: event.warning,
                    }
                  : m,
              ),
            );
            if (incomingCitations[0]) {
              setSelectedCitationId(incomingCitations[0].id);
            }
          } else if (event.type === 'web_sources') {
            const incomingCitations = (event.citations ?? []) as CitationItem[];
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      webSources: event.webSources,
                      citations: incomingCitations,
                    }
                  : m,
              ),
            );
            if (incomingCitations[0]) {
              setSelectedCitationId(incomingCitations[0].id);
            }
          } else if (event.type === 'token') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + String(event.text ?? '') }
                  : m,
              ),
            );
            bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
          } else if (event.type === 'done') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      streaming: false,
                      latencyMs: event.latencyMs,
                      firstTokenMs: event.firstTokenMs,
                    }
                  : m,
              ),
            );
          } else if (event.type === 'error') {
            setError(String(event.error || 'Agent execution error.'));
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m)),
            );
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete agent request.');
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m)),
      );
    } finally {
      setStreaming(false);
    }
  };

  const routeLabel = (route?: AgentChatMessage['route']) => {
    switch (route) {
      case 'documents':
        return 'Grounded in PDFs';
      case 'web_search':
        return 'Web Search Fallback';
      case 'refusal':
        return 'Refused (Guardrail)';
      case 'clarify':
        return 'Clarification Needed';
      default:
        return 'Routing…';
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-6">
      <div className="grid min-h-[calc(100vh-8.5rem)] grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Pane: Streaming Agent Chat */}
        <section className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h1 className="text-sm font-semibold text-slate-900">Research Agent Chat</h1>
              <p className="text-xs text-slate-500">
                Retrieve → Grade Relevance → Generate with inline citations or safe fallback
              </p>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 select-none">
              <input
                type="checkbox"
                checked={allowWebFallback}
                onChange={(e) => setAllowWebFallback(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>Web fallback</span>
            </label>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
            {status.totalChunks === 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                <p className="font-medium">No PDFs indexed yet.</p>
                <p className="mt-1">Load the 3 bundled sample PDFs so the agent can retrieve grounded citations.</p>
                <button
                  type="button"
                  disabled={loadingSamples}
                  onClick={onLoadSamples}
                  className="mt-3 inline-flex items-center gap-2 rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {loadingSamples && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {loadingSamples ? 'Indexing…' : 'Index 3 Sample PDFs'}
                </button>
              </div>
            )}

            {messages.length === 0 && (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-slate-800">
                  Test every Week 2 agent route live
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Try a table lookup, multi-hop question, hallucination refusal check, or live web fallback.
                </p>
                <div className="mx-auto mt-6 grid max-w-xl grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
                  {EXAMPLE_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => sendMessage(item.query)}
                      className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-3 transition-colors hover:border-blue-300 hover:bg-blue-50/40"
                    >
                      <span className="block text-[11px] font-medium text-slate-500">{item.label}</span>
                      <span className="mt-1 block text-xs leading-snug text-slate-800">{item.query}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[82%] rounded-lg bg-slate-900 px-4 py-2.5 text-sm leading-relaxed text-white">
                      {msg.content}
                    </div>
                  </div>
                );
              }

              const isSelected = activeAssistantMessage?.id === msg.id;
              return (
                <div
                  key={msg.id}
                  onClick={() => {
                    setActiveMessageId(msg.id);
                    if (msg.citations?.[0]) setSelectedCitationId(msg.citations[0].id);
                  }}
                  className={`cursor-pointer rounded-lg border px-4 py-3.5 transition-colors ${
                    isSelected
                      ? 'border-blue-200 bg-blue-50/25'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 text-xs text-slate-500 tabular-nums">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span
                        className={`font-medium ${
                          msg.route === 'refusal'
                            ? 'text-amber-700'
                            : msg.route === 'web_search'
                              ? 'text-sky-700'
                              : msg.route === 'documents'
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                        }`}
                      >
                        {routeLabel(msg.route)}
                      </span>
                      {typeof msg.relevanceScore === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>relevance {msg.relevanceScore.toFixed(2)}</span>
                        </>
                      )}
                    </div>
                    {msg.latencyMs ? (
                      <span className="font-mono text-[11px] text-slate-500">
                        TTFT {((msg.firstTokenMs ?? 0) / 1000).toFixed(1)}s · total {(msg.latencyMs / 1000).toFixed(1)}s
                      </span>
                    ) : msg.streaming ? (
                      <span className="inline-flex items-center gap-1 text-xs text-blue-700">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Running graph…
                      </span>
                    ) : null}
                  </div>

                  {msg.content ? (
                    <MarkdownRenderer content={msg.content} compact />
                  ) : msg.streaming ? (
                    <p className="text-xs text-slate-500">Retrieving & grading candidate chunks…</p>
                  ) : null}

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-slate-100 pt-2.5 text-xs">
                      <span className="text-slate-500">Sources:</span>
                      {msg.citations.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMessageId(msg.id);
                            setSelectedCitationId(c.id);
                          }}
                          className={`font-mono text-[11px] transition-colors hover:underline ${
                            selectedCitationId === c.id && isSelected
                              ? 'font-semibold text-blue-800 underline'
                              : 'text-blue-700'
                          }`}
                        >
                          {c.label} {c.sourceType === 'web' ? c.title : `${c.filename.replace(/\.pdf$/i, '')} p.${c.pageNumber}`}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>

          {error && (
            <div className="mx-5 mb-3 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-center gap-2 border-t border-slate-200 bg-slate-50/70 p-4"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={streaming}
              placeholder="Ask about tables, part numbers, multi-hop comparisons, or external facts…"
              className="flex-1 rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {streaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Send
            </button>
          </form>
        </section>

        {/* Right Pane: Cited PDF Page Viewer & Execution Trace (Week 4 Split-Screen) */}
        <aside className="flex flex-col gap-5 lg:col-span-5">
          {/* Execution Trace */}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Agent State Execution</h2>
              <span className="text-xs text-slate-500">LangGraph routing flow</span>
            </div>

            {displayedTrace.length === 0 ? (
              <p className="text-xs text-slate-500">
                Ask a question to inspect each node executed (`retrieve → grade_relevance → generate / web_search / refuse`).
              </p>
            ) : (
              <ol className="divide-y divide-slate-100 text-xs">
                {displayedTrace.map((step, idx) => (
                  <li key={`${step.node}-${idx}`} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium text-slate-900">
                        {idx + 1}. {step.label}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {(step.durationMs / 1000).toFixed(2)}s
                      </span>
                    </div>
                    <p className="mt-0.5 leading-relaxed text-slate-600">{step.detail}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {/* Cited Source Viewer */}
          <div className="flex-1 overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">Cited Source Viewer</h2>
              {displayedCitations.length > 0 && (
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {displayedCitations.length} source{displayedCitations.length === 1 ? '' : 's'}
                </span>
              )}
            </div>

            {displayedCitations.length === 0 ? (
              <div className="px-5 py-12 text-center text-xs text-slate-500">
                Cited PDF pages, intact tables, web links, and confidence scores will appear here.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                <div className="flex flex-wrap gap-1.5 bg-slate-50 px-5 py-2.5">
                  {displayedCitations.map((c) => {
                    const active = selectedCitation?.id === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCitationId(c.id)}
                        className={`rounded px-2.5 py-1 font-mono text-xs transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-slate-900 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {c.label} {c.sourceType === 'web' ? 'Web' : `p.${c.pageNumber}`}
                      </button>
                    );
                  })}
                </div>

                {selectedCitation && (
                  <div className="space-y-4 p-5">
                    <div className="space-y-1 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        {selectedCitation.sourceType === 'web' ? (
                          <Globe className="h-3.5 w-3.5 text-sky-600" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 text-slate-500" />
                        )}
                        <span className="truncate font-mono font-medium text-slate-900">
                          {selectedCitation.filename}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {selectedCitation.sourceType === 'web' ? (
                          'Live grounded web citation'
                        ) : (
                          <>
                            Page {selectedCitation.pageNumber} · {selectedCitation.sectionTitle}
                            {selectedCitation.hasTable ? ' · Table intact' : ''}
                          </>
                        )}
                      </p>
                      <p className="font-mono text-[11px] text-slate-600 tabular-nums">
                        confidence {(selectedCitation.confidence * 100).toFixed(0)}%
                        {typeof selectedCitation.denseScore === 'number' && ` · dense ${selectedCitation.denseScore.toFixed(3)}`}
                        {typeof selectedCitation.sparseScore === 'number' && ` · bm25 ${selectedCitation.sparseScore.toFixed(2)}`}
                        {typeof selectedCitation.rrfScore === 'number' && ` · rrf ${selectedCitation.rrfScore.toFixed(4)}`}
                      </p>
                    </div>

                    {selectedCitation.sourceType === 'web' && selectedCitation.url ? (
                      <a
                        href={selectedCitation.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
                      >
                        {selectedCitation.url}
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      </a>
                    ) : (
                      <MarkdownRenderer content={selectedCitation.fullContent} compact />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
