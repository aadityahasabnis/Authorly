import React, { useEffect, useRef, useState } from 'react';
import {
  AuthorlyEditor,
  AuthorlyRenderer,
  AuthorlyTOC,
  attachCopyHandlers,
  createLocalStorageAdapter,
  parseMarkdownToDocument,
  processHtml,
  serializeDocumentToMarkdown,
  type AuthorlyDocument,
  type AuthorlyEditorRef,
  type EditorPreset,
} from '../src';
import { useDemoTheme } from './DemoThemeContext';

const SEED_MARKDOWN = `---
title: "Authorly v2 Publishing Suite"
author: "Authorly Team"
tags: ["v2", "editor", "markdown"]
---

# Welcome to Authorly v2

Authorly v2 is a **model-first publishing suite** with bidirectional \`HTML ⇄ JSON ⇄ Markdown\`, nested blocks, live Prism highlighting, and zero visual drift between Editor and Renderer.

## Core Capabilities

- [x] Typed \`BlockNode\` tree with CRDT-ready ops & delta history
- [x] Bidirectional HTML, JSON, and Markdown codecs
- [ ] Optional Yjs realtime collaboration via \`authorly-editor/collab\`

> [!NOTE] Clean Architecture
> Both **AuthorlyEditor** and **AuthorlyRenderer** share \`prose.css\`, \`blocks.css\`, and the Prism syntax engine — zero parity drift!

### Syntax Highlighting (TSX preserved!)

\`\`\`tsx title="App.tsx" {1,4} lineNumbers
import { AuthorlyEditor } from 'authorly-editor/react';
import 'authorly-editor/styles';

export function App() {
  return <AuthorlyEditor preset="full" theme="system" />;
}
\`\`\`

### Blockquote & Table

> Good typography is invisible until it breaks.
> — Authorly v2 Design System

| Feature | v1 | v2 |
| :--- | :---: | ---: |
| Undo Engine | innerHTML | Delta Ops |
| CSS Cascade | 12 !important | @layer authorly |
| Code Engine | Plain textarea | Live Prism |

### Math & Diagram

$$
E = mc^2 + \\frac{1}{2}mv^2
$$

\`\`\`mermaid
flowchart LR
  Draft --> Review --> Publish
\`\`\`

---
`;

type PreviewTab = 'renderer' | 'processed' | 'html-source' | 'markdown' | 'json';

const storageAdapter = createLocalStorageAdapter({ namespace: 'authorly-demo-v2' });

export const Playground: React.FC = () => {
  const { theme } = useDemoTheme();
  const editorRef = useRef<AuthorlyEditorRef>(null);
  const processedRef = useRef<HTMLDivElement>(null);

  const [initialDoc] = useState<AuthorlyDocument>(() => parseMarkdownToDocument(SEED_MARKDOWN));
  const [doc, setDoc] = useState<AuthorlyDocument>(initialDoc);
  const [preset, setPreset] = useState<EditorPreset>('full');
  const [previewTab, setPreviewTab] = useState<PreviewTab>('renderer');
  const [showToc, setShowToc] = useState(true);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((c) => (c === msg ? '' : c)), 2400);
  };

  const processedHtml = processHtml(doc, {
    mode: 'publish',
    enableCodeCopy: true,
    enableHeadingIds: true,
    enableSyntaxHighlighting: true,
  });

  useEffect(() => {
    if (previewTab === 'processed' && processedRef.current) {
      return attachCopyHandlers(processedRef.current);
    }
    return undefined;
  }, [previewTab, processedHtml]);

  const gridCols = showToc ? 'minmax(0, 1.25fr) 190px minmax(0, 1.15fr)' : 'minmax(0, 1.1fr) minmax(0, 1fr)';

  return (
    <main className="demo-page">
      <div className="demo-header">
        <div>
          <h1 className="demo-title">Authorly v2 Playground</h1>
          <p className="demo-subtitle">
            Edit on the left, navigate with sticky TOC, and inspect live Renderer, Processed HTML (working Copy!), HTML Source, Markdown, or JSON.
          </p>
        </div>

        <div className="demo-controls">
          {toast && <span className="demo-toast" role="status">{toast}</span>}

          <select
            aria-label="Editor preset"
            className="demo-btn"
            value={preset}
            onChange={(e) => setPreset(e.target.value as EditorPreset)}
          >
            <option value="full">Preset: Full</option>
            <option value="minimal">Preset: Minimal</option>
            <option value="floating">Preset: Floating</option>
          </select>

          <button type="button" className="demo-btn" aria-pressed={showToc} onClick={() => setShowToc((v) => !v)}>
            TOC
          </button>

          {([
            ['renderer', 'Renderer'],
            ['processed', 'Processed HTML'],
            ['html-source', 'HTML Source'],
            ['markdown', 'Markdown'],
            ['json', 'JSON'],
          ] as Array<[PreviewTab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="demo-btn"
              aria-pressed={previewTab === id}
              onClick={() => setPreviewTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="demo-grid" style={{ gridTemplateColumns: gridCols }}>
        <section aria-label="Authorly v2 Editor">
          <AuthorlyEditor
            ref={editorRef}
            initialDocument={initialDoc}
            preset={preset}
            theme={theme}
            storageAdapter={storageAdapter}
            onChange={(_html, nextDoc) => setDoc(nextDoc)}
            onSave={() => showToast('Saved snapshot cleanly!')}
          />
        </section>

        {showToc && (
          <AuthorlyTOC
            document={doc}
            theme={theme}
            scrollOffset={76}
            maxLevel={3}
          />
        )}

        <section className="demo-panel" aria-label="Live preview panel">
          <div className="demo-panel-header">
            <span>
              {previewTab === 'renderer' && 'Live AuthorlyRenderer (1:1 parity)'}
              {previewTab === 'processed' && 'Processed HTML (copy buttons wired!)'}
              {previewTab === 'html-source' && 'Escaped HTML Source'}
              {previewTab === 'markdown' && 'Markdown Output'}
              {previewTab === 'json' && 'Canonical AuthorlyDocument JSON'}
            </span>
          </div>
          <div className="demo-panel-body">
            {previewTab === 'renderer' && (
              <AuthorlyRenderer document={doc} theme={theme} enableCodeCopy enableHeadingIds enableSyntaxHighlighting />
            )}
            {previewTab === 'processed' && (
              <div
                ref={processedRef}
                className="authorly-renderer authorly-prose"
                data-authorly-theme={theme}
                dangerouslySetInnerHTML={{ __html: processedHtml }}
              />
            )}
            {previewTab === 'html-source' && (
              <pre className="demo-code-dump">{processedHtml}</pre>
            )}
            {previewTab === 'markdown' && (
              <pre className="demo-code-dump">{serializeDocumentToMarkdown(doc)}</pre>
            )}
            {previewTab === 'json' && (
              <pre className="demo-code-dump">{JSON.stringify(doc, null, 2)}</pre>
            )}
          </div>
        </section>
      </div>
    </main>
  );
};
