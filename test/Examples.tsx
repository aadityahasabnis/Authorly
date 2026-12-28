import React, { useState } from 'react';
import {
  AuthorlyEditor,
  AuthorlyRenderer,
  MetadataPanel,
  type DocumentMeta,
} from '../src';
import { useDemoTheme } from './DemoThemeContext';

const READ_ONLY_ARTICLE = `<h1>Designing Zero-Drift Rich Text Editors</h1>
<p class="authorly-p-lead">Why storing a clean canonical BlockNode tree eliminates editor-to-renderer visual bugs forever.</p>
<aside role="note" data-authorly-block="callout" data-authorly-callout-type="tip" data-authorly-title="Pro Tip">
  <div class="authorly-callout-body"><p>Share one CSS prose layer across both the writing surface and published HTML.</p></div>
</aside>
<pre data-authorly-language="typescript"><code>export const greeting = (name: string): string =&gt; \`Hello, \${name}!\`;</code></pre>`;

export const Examples: React.FC = () => {
  const { theme } = useDemoTheme();
  const [meta, setMeta] = useState<DocumentMeta>({
    title: 'Authorly v2 Launch Guide',
    description: 'Upgrade your publishing pipeline with typed BlockNodes, live Prism, and clean CSS layers.',
    tags: ['release', 'publishing'],
  });

  return (
    <main className="demo-page" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <section className="demo-panel">
        <div className="demo-panel-header"><span>1. Read-Only Published Article (Full Width Readable Measure)</span></div>
        <div className="demo-panel-body" style={{ maxWidth: '72ch', margin: '0 auto' }}>
          <AuthorlyRenderer html={READ_ONLY_ARTICLE} theme={theme} enableCodeCopy enableSyntaxHighlighting />
        </div>
      </section>

      <section className="demo-panel">
        <div className="demo-panel-header"><span>2. Minimal Distraction-Free Preset</span></div>
        <div className="demo-panel-body">
          <AuthorlyEditor preset="minimal" theme={theme} placeholder="Write calmly with minimal chrome…" />
        </div>
      </section>

      <section className="demo-panel">
        <div className="demo-panel-header"><span>3. SEO &amp; Frontmatter MetadataPanel</span></div>
        <div className="demo-panel-body">
          <MetadataPanel value={meta} onChange={setMeta} />
        </div>
      </section>
    </main>
  );
};
