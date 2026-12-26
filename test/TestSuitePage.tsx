import React, { useRef, useState } from 'react';
import {
  AuthorlyEditor,
  createCloudinaryConfig,
  UploadError,
  type EditorRef,
  type UploadConfig,
  type UploadProgress,
  type UploadResult,
} from '../src';
import { useDemoTheme } from './DemoThemeContext';

const INITIAL_TEST_CONTENT = `<h1>Authorly Editor — Feature Test Suite</h1>
<p>Exercise formatting, blocks, uploads, and <code class="demo-inline-code">EditorRef</code> / <code class="demo-inline-code">EditorInstance</code> APIs.</p>

<h2>Text Formatting</h2>
<p>Try <strong>bold</strong>, <em>italic</em>, <u>underline</u>, <s>strikethrough</s>, and <code>inline code</code>.</p>

<h2>Lists &amp; Checklists</h2>
<ul>
  <li>Bullet list with Tab/Shift+Tab indentation</li>
  <li>Nested mixed lists (ul inside ol, ol inside ul)</li>
</ul>
<ul data-type="checklist">
  <li><input type="checkbox" checked /><span>Completed item persists checked attribute</span></li>
  <li><input type="checkbox" /><span>Unchecked item toggles cleanly</span></li>
</ul>

<h2>Code Block</h2>
<pre data-language="ts"><code>export function greet(name: string): string {
  return \`Hello, \${name}!\`;
}</code></pre>

<h2>Callout</h2>
<aside data-callout-type="info" class="cb-callout cb-callout-info">
  <div class="cb-callout-content">
    <div class="cb-callout-body">Try switching callout type, reloading HTML, or exporting PDF.</div>
  </div>
</aside>`;

const ALLOWED_MOCK_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const MAX_MOCK_SIZE_BYTES = 5 * 1024 * 1024;

export const TestSuitePage: React.FC = () => {
  const { darkMode } = useDemoTheme();
  const editorRef = useRef<EditorRef>(null);
  const [content, setContent] = useState(INITIAL_TEST_CONTENT);
  const [uploadStatus, setUploadStatus] = useState('');
  const [uploadIsError, setUploadIsError] = useState(false);
  const [lastOutput, setLastOutput] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmingClear, setConfirmingClear] = useState(false);

  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

  const uploadConfig: UploadConfig =
    cloudName && uploadPreset
      ? createCloudinaryConfig({
          cloudName,
          uploadPreset,
          folder: import.meta.env.VITE_CLOUDINARY_FOLDER || 'authorly-test',
        })
      : {
          provider: 'custom',
          maxSizeBytes: MAX_MOCK_SIZE_BYTES,
          allowedTypes: Array.from(ALLOWED_MOCK_TYPES),
          customUpload: async (
            file: File,
            onProgress?: (progress: UploadProgress) => void
          ): Promise<UploadResult> => {
            if (!ALLOWED_MOCK_TYPES.has(file.type)) {
              throw new UploadError(
                `Unsupported file type: ${file.type || 'unknown'}`,
                'INVALID_TYPE'
              );
            }
            if (file.size > MAX_MOCK_SIZE_BYTES) {
              throw new UploadError('File exceeds 5 MB mock upload limit.', 'FILE_TOO_LARGE');
            }

            setUploadIsError(false);
            setUploadStatus(`Uploading ${file.name}...`);

            for (const percent of [0, 25, 50, 75, 100]) {
              await new Promise((resolve) => window.setTimeout(resolve, 60));
              onProgress?.({
                loaded: Math.round((file.size * percent) / 100),
                total: file.size,
                percent,
              });
            }

            return await new Promise<UploadResult>((resolve, reject) => {
              const reader = new FileReader();
              reader.onerror = () => {
                reject(new UploadError('Failed to read image file locally.', 'NETWORK_ERROR'));
              };
              reader.onloadend = () => {
                const url = typeof reader.result === 'string' ? reader.result : '';
                if (!url) {
                  reject(new UploadError('Empty data URL returned by FileReader.', 'NETWORK_ERROR'));
                  return;
                }
                resolve({
                  url,
                  width: 800,
                  height: 600,
                  format: file.type.split('/')[1] || 'png',
                  size: file.size,
                  publicId: `mock-${Date.now()}`,
                });
              };
              reader.readAsDataURL(file);
            });
          },
        };

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((curr) => (curr === msg ? '' : curr)), 2500);
  };

  const handleGetHTML = (clean: boolean) => {
    const html = clean
      ? editorRef.current?.getHTML({ stripEditorUI: true, stripDataAttributes: true })
      : editorRef.current?.getHTML();
    const out = html ?? '';
    setLastOutput(out);
    flashNotice(clean ? `Captured clean HTML (${out.length} chars).` : `Captured HTML (${out.length} chars).`);
  };

  const handleConfirmClear = () => {
    editorRef.current?.setHTML('<p></p>');
    editorRef.current?.focus();
    setConfirmingClear(false);
    flashNotice('Cleared editor content.');
  };

  return (
    <main className="demo-page">
      <div className="demo-page-header">
        <div>
          <h1 className="demo-page-title">Authorly Test Suite</h1>
          <p className="demo-page-subtitle">
            Upload mode:{' '}
            <code className="demo-inline-code">
              {cloudName && uploadPreset ? 'Cloudinary (configured)' : 'Local mock (JPEG/PNG/GIF/WebP, max 5 MB)'}
            </code>
          </p>
        </div>

        <div className="demo-toolbar-row">
          {uploadStatus && (
            <span
              className={`demo-toast${uploadIsError ? ' demo-toast-error' : ''}`}
              role="status"
            >
              {uploadStatus}
            </span>
          )}
          {notice && (
            <span className="demo-toast" role="status">
              {notice}
            </span>
          )}
        </div>
      </div>

      {/* EditorRef & EditorInstance Action Bar */}
      <div className="demo-section">
        <div className="demo-toolbar-row">
          <button type="button" className="demo-btn" onClick={() => handleGetHTML(false)}>
            Get HTML
          </button>
          <button type="button" className="demo-btn" onClick={() => handleGetHTML(true)}>
            Get Clean HTML
          </button>
          <button
            type="button"
            className="demo-btn"
            onClick={() => {
              editorRef.current?.setHTML(
                '<h1>Programmatic Update</h1><p>Content replaced via <code>setHTML()</code>.</p>'
              );
              flashNotice('Replaced content via setHTML().');
            }}
          >
            Set HTML
          </button>
          <button
            type="button"
            className="demo-btn"
            onClick={() => editorRef.current?.insertBlock?.('callout')}
          >
            Insert Callout
          </button>
          <button
            type="button"
            className="demo-btn"
            onClick={() => editorRef.current?.getEditor()?.undo()}
          >
            Undo
          </button>
          <button
            type="button"
            className="demo-btn"
            onClick={() => editorRef.current?.getEditor()?.redo()}
          >
            Redo
          </button>
          <button type="button" className="demo-btn" onClick={() => editorRef.current?.focus()}>
            Focus
          </button>
          {!confirmingClear ? (
            <button
              type="button"
              className="demo-btn demo-btn-danger"
              onClick={() => setConfirmingClear(true)}
            >
              Clear
            </button>
          ) : (
            <span className="demo-toolbar-row" role="group" aria-label="Confirm clear content">
              <button
                type="button"
                className="demo-btn demo-btn-danger"
                onClick={handleConfirmClear}
              >
                Confirm Clear
              </button>
              <button
                type="button"
                className="demo-btn"
                onClick={() => setConfirmingClear(false)}
              >
                Cancel
              </button>
            </span>
          )}
        </div>
      </div>

      {/* Editor */}
      <div className="demo-panel" style={{ marginBottom: '1.25rem' }}>
        <AuthorlyEditor
          ref={editorRef}
          initialContent={content}
          onChange={setContent}
          onSave={(html) => {
            setLastOutput(html);
            flashNotice(`Saved HTML snapshot (${html.length} chars).`);
          }}
          darkMode={darkMode}
          imageUploadConfig={uploadConfig}
          onUploadStart={(filename) => {
            setUploadIsError(false);
            setUploadStatus(`Uploading ${filename}...`);
          }}
          onUploadProgress={(progress) => {
            setUploadIsError(false);
            setUploadStatus(`Uploading... ${progress.percent}%`);
          }}
          onUploadSuccess={() => {
            setUploadIsError(false);
            setUploadStatus('Upload complete.');
            window.setTimeout(() => setUploadStatus(''), 2500);
          }}
          onUploadError={(error) => {
            setUploadIsError(true);
            setUploadStatus(`Upload failed: ${error.message}`);
          }}
          placeholder="Start typing or press '/' for commands..."
          style={{ minHeight: '460px', padding: '1.25rem' }}
        />
      </div>

      {/* Reference Cards */}
      <div className="demo-grid-cards">
        <div className="demo-section">
          <h3>Keyboard Shortcuts</h3>
          <div className="demo-shortcut-list">
            <div><code className="demo-inline-code">Ctrl/Cmd+B</code> Bold</div>
            <div><code className="demo-inline-code">Ctrl/Cmd+I</code> Italic</div>
            <div><code className="demo-inline-code">Ctrl/Cmd+U</code> Underline</div>
            <div><code className="demo-inline-code">Ctrl/Cmd+K</code> Insert link</div>
            <div><code className="demo-inline-code">Ctrl/Cmd+1/2/3</code> Heading 1–3</div>
            <div><code className="demo-inline-code">Ctrl/Cmd+D</code> Duplicate selected block(s)</div>
            <div><code className="demo-inline-code">Ctrl/Cmd+Z / Y</code> Undo / Redo</div>
            <div><code className="demo-inline-code">Ctrl/Cmd+S</code> Trigger onSave</div>
          </div>
        </div>

        <div className="demo-section">
          <h3>Slash Commands</h3>
          <div className="demo-shortcut-list">
            <div><code className="demo-inline-code">/heading1</code>–<code className="demo-inline-code">/heading6</code> Headings</div>
            <div><code className="demo-inline-code">/image</code> Image upload</div>
            <div><code className="demo-inline-code">/video</code> Video embed</div>
            <div><code className="demo-inline-code">/code</code> Code block</div>
            <div><code className="demo-inline-code">/table</code> Table</div>
            <div><code className="demo-inline-code">/callout</code> Callout</div>
            <div><code className="demo-inline-code">/accordion</code> Accordion</div>
            <div><code className="demo-inline-code">/excalidraw</code> Excalidraw (optional peer)</div>
          </div>
        </div>
      </div>

      {/* Captured HTML Snapshot */}
      <details className="demo-panel" open={Boolean(lastOutput)}>
        <summary className="demo-panel-header" style={{ cursor: 'pointer' }}>
          <span>HTML Output ({(lastOutput || content).length} characters)</span>
        </summary>
        <pre className="demo-code" style={{ maxHeight: '360px', overflow: 'auto' }}>
          {lastOutput || content}
        </pre>
      </details>
    </main>
  );
};

export default TestSuitePage;
