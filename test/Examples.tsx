import React, { useRef, useState } from 'react';
import { AuthorlyEditor, AuthorlyRenderer, AuthorlyTOC, type EditorRef } from '../src';
import { useDemoTheme } from './DemoThemeContext';

const QUICKSTART_SNIPPET = `import { useState } from 'react';
import { AuthorlyEditor } from 'authorly-editor';
import 'authorly-editor/styles.css';

export function MyEditor() {
  const [content, setContent] = useState('<p>Hello</p>');

  const handleSave = async (html: string) => {
    const res = await fetch('/api/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: html }),
    });
    if (!res.ok) {
      throw new Error(\`Save failed with HTTP \${res.status}\`);
    }
  };

  return (
    <AuthorlyEditor
      initialContent={content}
      onChange={setContent}
      onSave={handleSave}
      darkMode={false}
      placeholder="Start writing..."
    />
  );
}`;

const READ_ONLY_ARTICLE = `<h1>The Future of Publishing Workflows</h1>
<p>Published on <em>December 2026</em></p>
<blockquote><p>Clean, portable HTML keeps content usable for decades.</p></blockquote>
<h2>Introduction</h2>
<p>Authorly outputs semantic HTML that renders cleanly without heavy editor runtime code.</p>
<h2>Usage Example</h2>
<pre data-language="tsx"><code>import { AuthorlyEditor } from 'authorly-editor';
import 'authorly-editor/styles.css';

export function App() {
  return &lt;AuthorlyEditor darkMode placeholder="Start writing..." /&gt;;
}</code></pre>
<h2>Key Takeaways</h2>
<ul>
  <li>Pure semantic HTML persisted directly to your database</li>
  <li>Built-in dark mode via <code>.cb-dark</code> tokens</li>
  <li>Optional Excalidraw lazy-loaded only when needed</li>
</ul>`;

const TEMPLATES = {
  blog: '<h1>Blog Post Title</h1><p>Introduction paragraph...</p><h2>Section 1</h2><p>Content here.</p>',
  announcement: '<h1>Announcement</h1><p><strong>Important:</strong> Share details here...</p>',
  tutorial: '<h1>Tutorial: Getting Started</h1><h2>Prerequisites</h2><ul><li>Node.js 20+</li></ul><h2>Steps</h2><ol><li>Install with pnpm</li></ol>',
} as const;

type TemplateKey = keyof typeof TEMPLATES;

export const Examples: React.FC = () => {
  const { darkMode } = useDemoTheme();
  const templateEditorRef = useRef<EditorRef>(null);

  const [simpleContent, setSimpleContent] = useState('<p>Start typing... (Ctrl+S to save)</p>');
  const [simpleNotice, setSimpleNotice] = useState('');

  const [docContent, setDocContent] = useState(`<h1>Getting Started</h1>
<p>Welcome to our documentation.</p>
<h2>Installation</h2>
<p>Run <code>pnpm add authorly-editor</code> to get started.</p>
<h2>Configuration</h2>
<p>Import <code>authorly-editor/styles.css</code> once in your app entry.</p>
<h2>API Reference</h2>
<p>Use <code>AuthorlyEditor</code>, <code>AuthorlyRenderer</code>, and <code>AuthorlyTOC</code>.</p>`);
  const [showDocPreview, setShowDocPreview] = useState(true);

  const [selectedTemplate, setSelectedTemplate] = useState<TemplateKey | ''>('');
  const [newsletterNotice, setNewsletterNotice] = useState('');
  const [newsletterContent, setNewsletterContent] = useState(`<h1>Weekly Newsletter</h1>
<p>Here is what shipped this week:</p>
<ul>
  <li>Hardened DOMPurify sanitization pipeline</li>
  <li>Modularized core Range commands</li>
</ul>`);

  const flashNotice = (setter: React.Dispatch<React.SetStateAction<string>>, msg: string) => {
    setter(msg);
    window.setTimeout(() => setter((curr) => (curr === msg ? '' : curr)), 2500);
  };

  const loadTemplate = (key: TemplateKey) => {
    templateEditorRef.current?.setHTML(TEMPLATES[key]);
    setSelectedTemplate(key);
  };

  return (
    <main className="demo-page">
      <div className="demo-page-header">
        <div>
          <h1 className="demo-page-title">Examples</h1>
          <p className="demo-page-subtitle">
            Copy-paste starter snippets and real-world integration patterns using{' '}
            <code className="demo-inline-code">authorly-editor</code>.
          </p>
        </div>
      </div>

      {/* 1. Minimal Quick Start */}
      <section className="demo-section">
        <div className="demo-page-header">
          <div>
            <h2>Minimal Editor Integration</h2>
            <p className="demo-page-subtitle">Press Ctrl+S (or Cmd+S) to trigger onSave.</p>
          </div>
          {simpleNotice && (
            <span className="demo-toast" role="status">
              {simpleNotice}
            </span>
          )}
        </div>
        <div className="demo-panel">
          <AuthorlyEditor
            initialContent={simpleContent}
            onChange={setSimpleContent}
            onSave={(html) => {
              flashNotice(setSimpleNotice, `Saved ${html.length} chars of HTML.`);
            }}
            darkMode={darkMode}
            placeholder="Write something... (Ctrl+S to save)"
            style={{ minHeight: '220px', padding: '1rem' }}
          />
          <pre className="demo-code">
            <code>{QUICKSTART_SNIPPET}</code>
          </pre>
        </div>
      </section>

      {/* 2. Documentation with TOC + Renderer */}
      <section className="demo-section">
        <div className="demo-page-header">
          <div>
            <h2>Documentation Editor with Live Preview &amp; TOC</h2>
            <p className="demo-page-subtitle">
              Pairs <code className="demo-inline-code">AuthorlyTOC</code> with{' '}
              <code className="demo-inline-code">AuthorlyRenderer</code>.
            </p>
          </div>
          <button
            type="button"
            className="demo-btn"
            aria-pressed={showDocPreview}
            onClick={() => setShowDocPreview((prev) => !prev)}
          >
            {showDocPreview ? 'Hide Preview' : 'Show Preview'}
          </button>
        </div>
        <div className="demo-grid-docs" style={{ gridTemplateColumns: showDocPreview ? '1fr 1fr' : '1fr' }}>
          <div className="demo-panel">
            <AuthorlyEditor
              initialContent={docContent}
              onChange={setDocContent}
              darkMode={darkMode}
              style={{ minHeight: '280px', padding: '1rem' }}
            />
          </div>
          {showDocPreview && (
            <div className="demo-doc-split">
              <div className="demo-panel demo-panel-body">
                <AuthorlyTOC html={docContent} darkMode={darkMode} title="Contents" maxLevel={2} />
              </div>
              <div className="demo-panel demo-panel-body">
                <AuthorlyRenderer html={docContent} darkMode={darkMode} enableHeadingIds />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 3. Read-Only Renderer */}
      <section className="demo-section">
        <h2>Read-Only Article Renderer</h2>
        <div className="demo-panel demo-panel-body" style={{ maxWidth: '760px' }}>
          <AuthorlyRenderer
            html={READ_ONLY_ARTICLE}
            darkMode={darkMode}
            enableCodeCopy
            enableSyntaxHighlighting
          />
        </div>
      </section>

      {/* 4. Programmatic Template Loader */}
      <section className="demo-section">
        <div className="demo-page-header">
          <div>
            <h2>Template Loader via EditorRef</h2>
            <p className="demo-page-subtitle">
              Replaces editor content programmatically using{' '}
              <code className="demo-inline-code">editorRef.current?.setHTML()</code>.
            </p>
          </div>
          <div className="demo-toolbar-row">
            {(Object.keys(TEMPLATES) as TemplateKey[]).map((key) => (
              <button
                key={key}
                type="button"
                className={`demo-btn${selectedTemplate === key ? ' demo-btn-active' : ''}`}
                aria-pressed={selectedTemplate === key}
                onClick={() => loadTemplate(key)}
              >
                {key.charAt(0).toUpperCase() + key.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <div className="demo-panel">
          <AuthorlyEditor
            ref={templateEditorRef}
            initialContent="<p>Select a template above to load content...</p>"
            darkMode={darkMode}
            style={{ minHeight: '220px', padding: '1rem' }}
          />
        </div>
      </section>

      {/* 5. Newsletter Editor (inline toast, no alert()) */}
      <section className="demo-section">
        <div className="demo-page-header">
          <div>
            <h2>Newsletter Draft Editor</h2>
            <p className="demo-page-subtitle">Demo dispatch uses an inline toast (no browser alert dialogs).</p>
          </div>
          <div className="demo-toolbar-row">
            {newsletterNotice && (
              <span className="demo-toast" role="status">
                {newsletterNotice}
              </span>
            )}
            <button
              type="button"
              className="demo-btn demo-btn-active"
              onClick={() =>
                flashNotice(
                  setNewsletterNotice,
                  `Prepared newsletter draft (${newsletterContent.length} chars).`
                )
              }
            >
              Preview Send
            </button>
          </div>
        </div>
        <div className="demo-panel">
          <AuthorlyEditor
            initialContent={newsletterContent}
            onChange={setNewsletterContent}
            darkMode={darkMode}
            style={{ minHeight: '220px', padding: '1rem' }}
          />
        </div>
      </section>

      {/* Quick cards */}
      <div className="demo-grid-cards">
        <div className="demo-section">
          <h3>Quick Install</h3>
          <p className="demo-muted">
            Install with <code className="demo-inline-code">pnpm add authorly-editor</code> and
            import <code className="demo-inline-code">authorly-editor/styles.css</code>.
          </p>
        </div>
        <div className="demo-section">
          <h3>Semantic HTML Output</h3>
          <p className="demo-muted">
            Store clean HTML directly in your database without a proprietary document AST.
          </p>
        </div>
        <div className="demo-section">
          <h3>More Resources</h3>
          <div className="demo-toolbar-row">
            <a className="demo-nav-link" href="#playground">
              Playground
            </a>
            <a className="demo-nav-link" href="#test">
              Test Suite
            </a>
            <a
              className="demo-nav-link"
              href="https://github.com/aadityahasabnis/Authorly"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
            </a>
          </div>
        </div>
      </div>
    </main>
  );
};

export default Examples;
