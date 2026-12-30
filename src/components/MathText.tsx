import React, {useMemo} from 'react';
import katex from 'katex';

function renderLatexToHtml(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
    });
  } catch {
    return latex;
  }
}

export const KaTeXFormula: React.FC<{
  latex: string;
  display?: boolean;
  className?: string;
}> = ({latex, display = true, className = ''}) => {
  const html = useMemo(() => renderLatexToHtml(latex, display), [latex, display]);
  if (!latex.trim()) return null;

  return (
    <span
      className={className}
      dangerouslySetInnerHTML={{__html: html}}
    />
  );
};

interface Segment {
  type: 'text' | 'inline-math' | 'block-math';
  content: string;
}

function splitMathSegments(text: string): Segment[] {
  const segments: Segment[] = [];
  const regex = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({type: 'text', content: text.slice(lastIndex, match.index)});
    }
    if (match[1] !== undefined) {
      segments.push({type: 'block-math', content: match[1]});
    } else if (match[2] !== undefined) {
      segments.push({type: 'inline-math', content: match[2]});
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({type: 'text', content: text.slice(lastIndex)});
  }
  return segments;
}

function renderBoldText(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--ink)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const MathText: React.FC<{text: string; className?: string}> = ({text, className = ''}) => {
  const blocks = useMemo(() => text.split(/\n{2,}/), [text]);

  return (
    <div className={`space-y-2.5 ${className}`}>
      {blocks.map((block, blockIdx) => {
        const lines = block.split('\n');
        return (
          <div key={blockIdx} className="space-y-1.5">
            {lines.map((line, lineIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return null;
              const isBullet = /^[-*•]\s+/.test(trimmed);
              const contentLine = isBullet ? trimmed.replace(/^[-*•]\s+/, '') : line;
              const segs = splitMathSegments(contentLine);

              const rendered = segs.map((seg, segIdx) => {
                if (seg.type === 'block-math') {
                  return <KaTeXFormula key={segIdx} latex={seg.content} display className="block my-2" />;
                }
                if (seg.type === 'inline-math') {
                  return <KaTeXFormula key={segIdx} latex={seg.content} display={false} className="inline-block px-0.5 align-middle" />;
                }
                return <React.Fragment key={segIdx}>{renderBoldText(seg.content)}</React.Fragment>;
              });

              if (isBullet) {
                return (
                  <div key={lineIdx} className="flex items-start gap-2.5 pl-1">
                    <span
                      aria-hidden="true"
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                    />
                    <span className="flex-1">{rendered}</span>
                  </div>
                );
              }

              return (
                <p key={lineIdx} className="leading-relaxed">
                  {rendered}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};
