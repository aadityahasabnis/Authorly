import React, { useEffect, useRef, useState } from 'react';
import {
  AuthorlyEditor,
  AuthorlyRenderer,
  AuthorlyTOC,
  processHtml,
  type EditorRef,
} from '../src';
import { useDemoTheme } from './DemoThemeContext';

const INITIAL_PLAYGROUND_CONTENT = `<h1>Welcome to Authorly Editor</h1>
<p>Start editing to see the live preview and table of contents update in real time.</p>

<h2>Features</h2>
<ul>
  <li>Rich text editing with keyboard shortcuts</li>
  <li>Live preview with <code>AuthorlyRenderer</code></li>
  <li>Automatic table of contents with <code>AuthorlyTOC</code></li>
  <li>Dark mode and semantic HTML output</li>
</ul>

<h2>Getting Started</h2>
<p>Type <code>/</code> to open the block menu, or use the toolbar to format text.</p>

<h3>Callouts</h3>
<aside data-callout-type="info" class="cb-callout cb-callout-info">
  <div class="cb-callout-content">
    <div class="cb-callout-body">This is a semantic info callout using <code>data-callout-type="info"</code>.</div>
  </div>
</aside>

<h3>Code Blocks</h3>
<pre data-language="tsx"><code>import { AuthorlyEditor } from 'authorly-editor';
import 'authorly-editor/styles.css';

export function MyEditor() {
  return &lt;AuthorlyEditor initialContent="&lt;p&gt;Hello!&lt;/p&gt;" /&gt;;
}</code></pre>`;

export interface PlaygroundProps {
  initialPreviewMode?: 'renderer' | 'html';
}

export const Playground: React.FC<PlaygroundProps> = ({ initialPreviewMode = 'renderer' }) => {
  const { darkMode } = useDemoTheme();
  const editorRef = useRef<EditorRef>(null);
  const [content, setContent] = useState(INITIAL_PLAYGROUND_CONTENT);
  const [showEditor, setShowEditor] = useState(true);
  const [showTOC, setShowTOC] = useState(true);
  const [showPreview, setShowPreview] = useState(true);
  const [previewMode, setPreviewMode] = useState<'renderer' | 'html'>(initialPreviewMode);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    setPreviewMode(initialPreviewMode);
  }, [initialPreviewMode]);

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? '' : curr));
    }, 2500);
  };

  const handleRefreshFromRef = () => {
    const latestHtml = editorRef.current?.getHTML();
    if (typeof latestHtml === 'string') {
      setContent(latestHtml);
      showToast('Synced preview from editor ref.');
    }
  };

  const visiblePanels = [showEditor, showTOC, showPreview].filter(Boolean).length;
  const gridCols =
    visiblePanels <= 1
      ? '1fr'
      : visiblePanels === 2
        ? '1fr 1fr'
        : showTOC
          ? '2fr 220px 2fr'
          : '1fr 1fr 1fr';

  // processHtml() sanitizes HTML via sanitizeHtml() before returning markup.
  const sanitizedRawPreviewHtml = processHtml(content, {
    enableCodeCopy: true,
    enableChecklistStyles: true,
    enableHeadingIds: true,
    enableSyntaxHighlighting: true,
    darkMode,
  });

  return (
    <main className="demo-page">
      <div className="demo-page-header">
        <div>
          <h1 className="demo-page-title">Authorly Playground</h1>
          <p className="demo-page-subtitle">
            Edit on the left, inspect the table of contents, and preview via{' '}
            <code className="demo-inline-code">AuthorlyRenderer</code> or sanitized{' '}
            <code className="demo-inline-code">processHtml()</code> output.
          </p>
        </div>

        <div className="demo-toolbar-row">
          {statusMessage && (
            <span className="demo-toast" role="status">
              {statusMessage}
            </span>
          )}

          <div className="demo-toggle-group" role="group" aria-label="Visible panels">
            <button
              type="button"
              className={`demo-btn${showEditor ? ' demo-btn-active' : ''}`}
              aria-pressed={showEditor}
              onClick={() => setShowEditor((v) => !v)}
            >
              Editor
            </button>
            <button
              type="button"
              className={`demo-btn${showTOC ? ' demo-btn-active' : ''}`}
              aria-pressed={showTOC}
              onClick={() => setShowTOC((v) => !v)}
            >
              TOC
            </button>
            <button
              type="button"
              className={`demo-btn${showPreview ? ' demo-btn-active' : ''}`}
              aria-pressed={showPreview}
              onClick={() => setShowPreview((v) => !v)}
            >
              Preview
            </button>
          </div>

          {showPreview && (
            <div className="demo-toggle-group" role="group" aria-label="Preview mode">
              <button
                type="button"
                className={`demo-btn${previewMode === 'renderer' ? ' demo-btn-accent' : ''}`}
                aria-pressed={previewMode === 'renderer'}
                onClick={() => setPreviewMode('renderer')}
              >
                Renderer
              </button>
              <button
                type="button"
                className={`demo-btn${previewMode === 'html' ? ' demo-btn-accent' : ''}`}
                aria-pressed={previewMode === 'html'}
                onClick={() => setPreviewMode('html')}
              >
                Raw HTML
              </button>
            </div>
          )}

          <button type="button" className="demo-btn" onClick={handleRefreshFromRef}>
            Refresh From Ref
          </button>
        </div>
      </div>

      <div className="demo-grid-playground" style={{ gridTemplateColumns: gridCols }}>
        {showEditor && (
          <section className="demo-panel" aria-label="Editor panel">
            <div className="demo-panel-header">
              <span>Editor</span>
            </div>
            <div className="demo-panel-body-flush">
              <AuthorlyEditor
                ref={editorRef}
                initialContent={content}
                onChange={setContent}
                onSave={(html) => {
                  setContent(html);
                  showToast('Saved current HTML snapshot.');
                }}
                darkMode={darkMode}
                placeholder="Start typing or press '/' for commands..."
                style={{ minHeight: '420px', padding: '1rem' }}
              />
            </div>
          </section>
        )}

        {showTOC && (
          <section className="demo-panel" aria-label="Table of contents panel">
            <div className="demo-panel-header">
              <span>Contents</span>
            </div>
            <div className="demo-panel-body">
              <AuthorlyTOC html={content} darkMode={darkMode} maxLevel={3} />
            </div>
          </section>
        )}

        {showPreview && (
          <section className="demo-panel" aria-label="Preview panel">
            <div className="demo-panel-header">
              <span>Preview ({previewMode === 'renderer' ? 'Renderer' : 'Raw HTML'})</span>
            </div>
            <div className="demo-panel-body">
              {previewMode === 'renderer' ? (
                <AuthorlyRenderer
                  html={content}
                  darkMode={darkMode}
                  enableCodeCopy
                  enableHeadingIds
                  enableSyntaxHighlighting
                />
              ) : (
                <div
                  className={`cbr-content${darkMode ? ' cbr-dark' : ''}`}
                  dangerouslySetInnerHTML={{ __html: sanitizedRawPreviewHtml }}
                />
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
};

export default Playground;
