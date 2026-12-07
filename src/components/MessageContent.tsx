import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface MessageContentProps {
  text: string;
  activeCitationId?: number | null;
  onCiteClick?: (id: number) => void;
  showCitations?: boolean;
  isStreaming?: boolean;
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function renderInline(
  line: string,
  activeCitationId: number | null | undefined,
  onCiteClick?: (id: number) => void,
  showCitations = false,
  depth = 0
): React.ReactNode[] {
  // Inline tokens: `code`, **bold**, ~~strike~~, *italic*, [label](url), [1] citation
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*\n]+\*|\[[^\]]+\]\([^)]+\)|\[\d+\])/g;
  const parts = line.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={idx}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const inner = part.slice(2, -2);
      return (
        <strong key={idx}>
          {depth < 2
            ? renderInline(inner, activeCitationId, onCiteClick, showCitations, depth + 1)
            : inner}
        </strong>
      );
    }
    if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
      const inner = part.slice(2, -2);
      return (
        <del key={idx}>
          {depth < 2
            ? renderInline(inner, activeCitationId, onCiteClick, showCitations, depth + 1)
            : inner}
        </del>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      const inner = part.slice(1, -1);
      return (
        <em key={idx}>
          {depth < 2
            ? renderInline(inner, activeCitationId, onCiteClick, showCitations, depth + 1)
            : inner}
        </em>
      );
    }

    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const [, label, href] = linkMatch;
      if (isSafeHttpUrl(href)) {
        return (
          <a key={idx} href={href} target="_blank" rel="noopener noreferrer">
            {label}
          </a>
        );
      }
      return <React.Fragment key={idx}>{label}</React.Fragment>;
    }

    const citeMatch = part.match(/^\[(\d+)\]$/);
    if (citeMatch && (onCiteClick || showCitations)) {
      const id = Number(citeMatch[1]);
      if (onCiteClick) {
        return (
          <button
            key={idx}
            type="button"
            className={`cite-badge ${activeCitationId === id ? 'active' : ''}`}
            onClick={() => onCiteClick(id)}
            title={`Jump to passage ${id} in your notes`}
            aria-label={`Jump to source passage ${id}`}
          >
            {id}
          </button>
        );
      }
      return (
        <span key={idx} className="cite-badge">
          {id}
        </span>
      );
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Ignore clipboard denial
    }
  };

  return (
    <div className="code-block-wrap">
      <div className="code-block-header">
        <span className="code-lang">{lang || 'code'}</span>
        <button
          type="button"
          className="msg-action-btn"
          onClick={handleCopy}
          aria-label="Copy code block"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function parseTable(lines: string[]): { headers: string[]; rows: string[][] } | null {
  if (lines.length < 2) return null;
  if (!lines[0].includes('|') || !/^\|?[\s:-]+\|/.test(lines[1].trim())) {
    return null;
  }
  const splitRow = (row: string) =>
    row
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());

  const headers = splitRow(lines[0]);
  const rows = lines.slice(2).map(splitRow);
  return { headers, rows };
}

function renderHeading(level: number, key: string, content: React.ReactNode[]) {
  if (level === 1) return <h1 key={key}>{content}</h1>;
  if (level === 2) return <h2 key={key}>{content}</h2>;
  if (level === 3) return <h3 key={key}>{content}</h3>;
  return <h4 key={key}>{content}</h4>;
}

export function MessageContent({
  text,
  activeCitationId,
  onCiteClick,
  showCitations = false,
  isStreaming,
}: MessageContentProps) {
  const segments = (text || '').split(/(```[\s\S]*?(?:```|$))/g);
  const inline = (line: string) =>
    renderInline(line, activeCitationId, onCiteClick, showCitations);

  return (
    <div className={`markdown-body ${isStreaming ? 'streaming' : ''}`}>
      {segments.map((segment, segIdx) => {
        if (!segment) return null;

        if (segment.startsWith('```')) {
          const withoutOpen = segment.slice(3);
          const closed = withoutOpen.endsWith('```');
          const inner = closed ? withoutOpen.slice(0, -3) : withoutOpen;
          const firstNewline = inner.indexOf('\n');
          const lang = firstNewline >= 0 ? inner.slice(0, firstNewline).trim() : '';
          const code = (firstNewline >= 0 ? inner.slice(firstNewline + 1) : inner).trimEnd();
          return <CodeBlock key={segIdx} code={code} lang={lang} />;
        }

        const blocks = segment.split(/\n\s*\n/);
        return blocks.map((block, blockIdx) => {
          const lines = block
            .split('\n')
            .map((l) => l.trimEnd())
            .filter((l) => l.trim().length > 0);
          if (lines.length === 0) return null;

          const key = `${segIdx}-${blockIdx}`;

          // Horizontal rule
          if (lines.length === 1 && /^(-{3,}|\*{3,}|_{3,})$/.test(lines[0].trim())) {
            return <hr key={key} />;
          }

          // Table
          const table = parseTable(lines);
          if (table) {
            return (
              <div key={key} className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      {table.headers.map((h, i) => (
                        <th key={i}>{inline(h)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {table.headers.map((_, cIdx) => (
                          <td key={cIdx}>{inline(row[cIdx] || '')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }

          // Group consecutive lines of same kind (heading, blockquote, ul, ol, paragraph)
          const groups: { kind: 'h' | 'quote' | 'ul' | 'ol' | 'p'; level?: number; items: string[] }[] = [];
          for (const rawLine of lines) {
            const trimmed = rawLine.trim();
            const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
            if (hMatch) {
              groups.push({ kind: 'h', level: hMatch[1].length, items: [hMatch[2]] });
            } else if (trimmed.startsWith('>')) {
              const prev = groups[groups.length - 1];
              const qText = trimmed.replace(/^>\s?/, '');
              if (prev?.kind === 'quote') prev.items.push(qText);
              else groups.push({ kind: 'quote', items: [qText] });
            } else if (/^[-*•]\s+/.test(trimmed)) {
              const prev = groups[groups.length - 1];
              const liText = trimmed.replace(/^[-*•]\s+/, '');
              if (prev?.kind === 'ul') prev.items.push(liText);
              else groups.push({ kind: 'ul', items: [liText] });
            } else if (/^\d+\.\s+/.test(trimmed)) {
              const prev = groups[groups.length - 1];
              const liText = trimmed.replace(/^\d+\.\s+/, '');
              if (prev?.kind === 'ol') prev.items.push(liText);
              else groups.push({ kind: 'ol', items: [liText] });
            } else {
              const prev = groups[groups.length - 1];
              if (prev?.kind === 'p') prev.items.push(rawLine);
              else groups.push({ kind: 'p', items: [rawLine] });
            }
          }

          return (
            <React.Fragment key={key}>
              {groups.map((grp, gIdx) => {
                const gKey = `${key}-${gIdx}`;
                if (grp.kind === 'h') {
                  return renderHeading(grp.level || 3, gKey, inline(grp.items[0]));
                }
                if (grp.kind === 'quote') {
                  return (
                    <blockquote key={gKey}>
                      {grp.items.map((l, i) => (
                        <p key={i}>{inline(l)}</p>
                      ))}
                    </blockquote>
                  );
                }
                if (grp.kind === 'ul') {
                  return (
                    <ul key={gKey}>
                      {grp.items.map((l, i) => (
                        <li key={i}>{inline(l)}</li>
                      ))}
                    </ul>
                  );
                }
                if (grp.kind === 'ol') {
                  return (
                    <ol key={gKey}>
                      {grp.items.map((l, i) => (
                        <li key={i}>{inline(l)}</li>
                      ))}
                    </ol>
                  );
                }
                return (
                  <p key={gKey}>
                    {grp.items.map((l, i) => (
                      <React.Fragment key={i}>
                        {inline(l)}
                        {i < grp.items.length - 1 ? <br /> : null}
                      </React.Fragment>
                    ))}
                  </p>
                );
              })}
            </React.Fragment>
          );
        });
      })}
    </div>
  );
}
