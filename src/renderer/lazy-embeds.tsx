import React, { useEffect, useState } from 'react';
import { sanitizeHtml } from '../core/serialization/sanitize-browser';
import { escapeHtml } from '../syntax/prism-engine';

interface KatexModule {
  renderToString: (latex: string, options: { displayMode?: boolean; throwOnError?: boolean; trust?: boolean; strict?: string }) => string;
}

let cachedKatex: KatexModule | null | undefined;

async function loadKatex(): Promise<KatexModule | null> {
  if (cachedKatex !== undefined) return cachedKatex;
  try {
    const mod = (await import('katex')) as unknown as { default?: KatexModule } & Partial<KatexModule>;
    cachedKatex = typeof mod.default?.renderToString === 'function' ? mod.default : typeof mod.renderToString === 'function' ? (mod as KatexModule) : null;
    try {
      await import('katex/dist/katex.min.css');
    } catch {
      // Optional CSS
    }
    return cachedKatex;
  } catch {
    cachedKatex = null;
    return null;
  }
}

export const MathRender: React.FC<{ latex: string; displayMode?: boolean; className?: string }> = ({
  latex,
  displayMode = true,
  className = '',
}) => {
  const [rendered, setRendered] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadKatex().then((katex) => {
      if (!active || !katex) return;
      try {
        const html = katex.renderToString(latex, {
          displayMode,
          throwOnError: false,
          trust: false,
          strict: 'warn',
        });
        if (active) setRendered(html);
      } catch {
        if (active) setRendered(null);
      }
    });
    return () => {
      active = false;
    };
  }, [latex, displayMode]);

  if (rendered) {
    return (
      <span
        className={className}
        dangerouslySetInnerHTML={{ __html: rendered }}
      />
    );
  }
  return displayMode ? (
    <pre className={className}><code>{latex}</code></pre>
  ) : (
    <span className={`authorly-inline-math ${className}`.trim()}>${latex}$</span>
  );
};

interface MermaidModule {
  initialize: (config: Record<string, unknown>) => void;
  render: (id: string, definition: string) => Promise<{ svg: string }>;
}

let cachedMermaid: MermaidModule | null | undefined;
let mermaidCounter = 0;

async function loadMermaid(): Promise<MermaidModule | null> {
  if (cachedMermaid !== undefined) return cachedMermaid;
  try {
    const mod = (await import('mermaid')) as unknown as { default?: MermaidModule } & Partial<MermaidModule>;
    cachedMermaid = typeof mod.default?.render === 'function' ? mod.default : typeof mod.render === 'function' ? (mod as MermaidModule) : null;
    return cachedMermaid;
  } catch {
    cachedMermaid = null;
    return null;
  }
}

export const MermaidRender: React.FC<{
  code: string;
  darkMode?: boolean;
  caption?: string;
}> = ({ code, darkMode = false, caption }) => {
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    void loadMermaid().then(async (mermaid) => {
      if (!active || !mermaid) return;
      try {
        mermaid.initialize({
          startOnLoad: false,
          theme: 'base',
          themeVariables: darkMode
            ? {
                background: '#141414',
                primaryColor: '#1f1f22',
                primaryTextColor: '#f3f3f0',
                primaryBorderColor: '#3f3f46',
                lineColor: '#989890',
                secondaryColor: '#1a1a1c',
                tertiaryColor: '#1a1a1c',
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: '13px',
              }
            : {
                background: '#f7f7f4',
                primaryColor: '#ffffff',
                primaryTextColor: '#18181b',
                primaryBorderColor: '#c4c4bb',
                lineColor: '#5c5c56',
                secondaryColor: '#f2f2ed',
                tertiaryColor: '#efefea',
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: '13px',
              },
          securityLevel: 'strict',
        });
        mermaidCounter += 1;
        const id = `authorly-mmd-${mermaidCounter}`;
        const result = await mermaid.render(id, code);
        if (active) {
          // Strip scripts/foreignObject vectors defensively & ensure accessible label for role="img"
          const safeLabel = (caption || 'Mermaid diagram').replace(/"/g, '&quot;');
          let clean = result.svg
            .replace(/<script[\s\S]*?<\/script>/gi, '')
            .replace(/\bon[a-z]+\s*=\s*"[^"]*"/gi, '');
          if (/<svg\b/i.test(clean) && !/\baria-label=/i.test(clean)) {
            clean = clean.replace(/<svg\b/i, `<svg aria-label="${safeLabel}"`);
          }
          setSvg(clean);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Invalid Mermaid syntax.');
          setSvg(null);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [code, darkMode, caption]);

  return (
    <figure className="authorly-figure authorly-mermaid-figure">
      {svg ? (
        <div dangerouslySetInnerHTML={{ __html: svg }} />
      ) : error ? (
        <div>
          <p className="authorly-field-error">{error}</p>
          <pre className="authorly-mermaid-source"><code>{escapeHtml(code)}</code></pre>
        </div>
      ) : (
        <pre className="authorly-mermaid-source"><code>{code}</code></pre>
      )}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
};

export function sanitizeRawHtmlForPreview(html: string): string {
  return sanitizeHtml(html);
}
