import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MarkdownRendererProps {
  content: string;
  compact?: boolean;
  className?: string;
}

export function MarkdownRenderer({ content, compact = false, className = '' }: MarkdownRendererProps) {
  return (
    <div className={`rag-markdown overflow-x-auto ${compact ? 'rag-markdown-compact' : ''} ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
