import React, { useRef, useState } from 'react';
import {
  AuthorlyEditor,
  type AuthorlyEditorRef,
} from '../src';
import { useDemoTheme } from './DemoThemeContext';

const TEST_HTML = `<h1>QA Verification Suite</h1>
<p>Inline: <strong>Bold</strong> <em>Italic</em> <u>Underline</u> <s>Strike</s> <code>code()</code></p>
<ul data-authorly-list-type="check">
  <li data-authorly-checked="true"><input type="checkbox" checked><p>Verified checklist checked sync</p></li>
  <li data-authorly-checked="false"><input type="checkbox"><p>Verify empty video hides in Renderer</p></li>
</ul>
<pre data-authorly-language="tsx"><code>export const badge = &lt;span&gt;Authorly v2&lt;/span&gt;;</code></pre>`;

export const TestSuitePage: React.FC = () => {
  const { theme } = useDemoTheme();
  const ref = useRef<AuthorlyEditorRef>(null);
  const [output, setOutput] = useState('');
  const [outputLabel, setOutputLabel] = useState('Click an action to inspect output');

  return (
    <main className="demo-page" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="demo-controls">
        <button type="button" className="demo-btn" onClick={() => { setOutputLabel('Publish HTML'); setOutput(ref.current?.getHTML({ mode: 'publish' }) ?? ''); }}>
          Get Publish HTML
        </button>
        <button type="button" className="demo-btn" onClick={() => { setOutputLabel('Roundtrip HTML'); setOutput(ref.current?.getHTML({ mode: 'roundtrip' }) ?? ''); }}>
          Get Roundtrip HTML
        </button>
        <button type="button" className="demo-btn" onClick={() => { setOutputLabel('Markdown'); setOutput(ref.current?.getMarkdown() ?? ''); }}>
          Get Markdown
        </button>
        <button type="button" className="demo-btn" onClick={() => { setOutputLabel('Canonical JSON'); setOutput(JSON.stringify(ref.current?.getJSON(), null, 2)); }}>
          Get JSON
        </button>
        <button type="button" className="demo-btn" onClick={() => ref.current?.insertBlock('callout')}>
          Insert Callout
        </button>
        <button type="button" className="demo-btn" onClick={() => ref.current?.undo()}>
          Undo
        </button>
        <button type="button" className="demo-btn" onClick={() => ref.current?.redo()}>
          Redo
        </button>
        <button type="button" className="demo-btn" onClick={() => ref.current?.focus()}>
          Focus
        </button>
      </div>

      <AuthorlyEditor ref={ref} initialContent={TEST_HTML} theme={theme} />

      <section className="demo-panel">
        <div className="demo-panel-header"><span>{outputLabel}</span></div>
        <div className="demo-panel-body">
          <pre className="demo-code-dump">{output || '// No snapshot captured yet.'}</pre>
        </div>
      </section>
    </main>
  );
};
