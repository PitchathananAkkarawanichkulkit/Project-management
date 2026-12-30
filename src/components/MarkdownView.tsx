import React, { useEffect, useId, useMemo, useState } from 'react';
import { marked } from 'marked';

marked.setOptions({
  breaks: true,
  gfm: true,
});

let mermaidPromise: Promise<typeof import('mermaid')> | null = null;
let mermaidInitialized = false;

async function loadMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid');
  }
  const mod = await mermaidPromise;
  const mermaid = mod.default;
  if (!mermaidInitialized) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      themeVariables: {
        primaryColor: '#EEF2FF',
        primaryTextColor: '#1E3A8A',
        primaryBorderColor: '#1E3A5F',
        lineColor: '#1D4ED8',
        secondaryColor: '#ECFDF5',
        tertiaryColor: '#FFF7ED',
        fontFamily: "'Segoe UI', 'Noto Sans Thai', sans-serif",
      },
    });
    mermaidInitialized = true;
  }
  return mermaid;
}

function sanitizeHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '')
    .replace(/javascript:/gi, '');
}

const MermaidDiagramBlock: React.FC<{ code: string; index: number }> = ({ code, index }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const renderId = `mmd_${uid}_${index}_${Math.random().toString(36).slice(2, 6)}`;
    loadMermaid()
      .then((mermaid) => mermaid.render(renderId, code.trim()))
      .then((res) => {
        if (active) {
          setSvg(res.svg);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setSvg(null);
          setError(err instanceof Error ? err.message : 'Invalid Mermaid syntax');
        }
      });
    return () => {
      active = false;
    };
  }, [code, uid, index]);

  if (error) {
    return (
      <div className="my-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3">
        <div className="mb-1 text-[11px] font-bold text-amber-700">
          Mermaid Diagram Preview ({error})
        </div>
        <pre className="overflow-x-auto rounded-xl bg-white p-2.5 text-[11px] text-slate-600">
          <code>{code}</code>
        </pre>
      </div>
    );
  }

  if (!svg) {
    return (
      <div className="my-3 rounded-2xl border border-blue-100 bg-[#F8FAFF] p-4 text-center text-xs text-slate-400">
        กำลังสร้างแผนภาพ Mermaid...
      </div>
    );
  }

  return (
    <div className="my-3 overflow-x-auto rounded-2xl border border-blue-100 bg-[#FAFBFD] p-4 shadow-xs">
      <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#3B5BDB]">
        <span>Visual Architecture / Call Flow Diagram</span>
      </div>
      <div
        className="flex justify-center [&_svg]:max-w-full [&_svg]:h-auto"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  );
};

interface MarkdownViewProps {
  content: string;
  className?: string;
}

export const MarkdownView: React.FC<MarkdownViewProps> = ({ content, className = '' }) => {
  const segments = useMemo(() => {
    const parts: Array<{ type: 'md' | 'mermaid'; text: string }> = [];
    const regex = /```mermaid\s*\r?\n([\s\S]*?)```/gi;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(content || '')) !== null) {
      if (match.index > lastIndex) {
        parts.push({ type: 'md', text: content.slice(lastIndex, match.index) });
      }
      parts.push({ type: 'mermaid', text: match[1] });
      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < (content || '').length) {
      parts.push({ type: 'md', text: (content || '').slice(lastIndex) });
    }

    return parts;
  }, [content]);

  return (
    <div className={`md-body text-sm ${className}`}>
      {segments.map((seg, idx) =>
        seg.type === 'mermaid' ? (
          <MermaidDiagramBlock key={`m-${idx}`} code={seg.text} index={idx} />
        ) : (
          <div
            key={`t-${idx}`}
            dangerouslySetInnerHTML={{
              __html: sanitizeHtml(marked.parse(seg.text, { async: false }) as string),
            }}
          />
        )
      )}
    </div>
  );
};
