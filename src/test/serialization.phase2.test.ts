import { describe, it, expect } from 'vitest';
import type { HeadingData, TableData } from '../core/types';
import { detectBlockType, extractBlockData } from '../serialization/html-parser';
import { serializeEditorHTML } from '../serialization/html-serializer';

describe('Phase 2.1a Serialization Modules (html-parser & html-serializer)', () => {
  it('detectBlockType detects all built-in block types and falls back to paragraph', () => {
    const cases: Array<[string, string]> = [
      ['<p>Hello</p>', 'paragraph'],
      ['<h2>Heading</h2>', 'heading'],
      ['<ul><li>Item</li></ul>', 'bulletList'],
      ['<ol><li>Item</li></ol>', 'numberedList'],
      ['<ul><li><input type="checkbox"><span>Todo</span></li></ul>', 'checkList'],
      ['<blockquote>Quote</blockquote>', 'quote'],
      ['<pre><code>const x = 1;</code></pre>', 'code'],
      ['<figure><img src="https://example.com/a.png" /></figure>', 'image'],
      ['<figure><iframe src="https://www.youtube.com/embed/123"></iframe></figure>', 'video'],
      ['<hr />', 'divider'],
      ['<table><tr><td>Cell</td></tr></table>', 'table'],
      ['<aside data-callout-type="info">Note</aside>', 'callout'],
      ['<details><summary>Q</summary><div>A</div></details>', 'accordion'],
      ['<div data-url="https://example.com">Preview</div>', 'linkPreview'],
      ['<div data-block-type="excalidraw"></div>', 'excalidraw'],
      ['<span>Unknown</span>', 'paragraph'],
    ];

    for (const [html, expected] of cases) {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const el = doc.body.firstElementChild as HTMLElement;
      expect(detectBlockType(el)).toBe(expected);
    }
  });

  it('extractBlockData extracts heading level, code language, table header, and ignores data-block-id', () => {
    const h3 = new DOMParser().parseFromString('<h3 data-block-id="old-id">Title</h3>', 'text/html').body
      .firstElementChild as HTMLElement;
    const h3Data = extractBlockData(h3, 'heading') as Partial<HeadingData>;
    expect(h3Data.level).toBe(3);
    expect(h3Data.content).toBe('Title');
    expect(h3Data).not.toHaveProperty('id');

    const table = new DOMParser().parseFromString(
      '<table><tr><th>H1</th></tr><tr><td>D1</td></tr></table>',
      'text/html'
    ).body.firstElementChild as HTMLElement;
    const tableData = extractBlockData(table, 'table') as Partial<TableData>;
    expect(tableData.hasHeader).toBe(true);
    expect(tableData.rows).toHaveLength(2);
  });

  it('serializeEditorHTML respects GetHTMLOptions, optimizes Cloudinary URLs, and does not mutate live DOM', () => {
    const container = document.createElement('div');
    container.innerHTML = `
      <div class="cb-block" data-block-type="image" data-block-id="b1">
        <div class="cb-block-content">
          <figure class="cb-image" data-block-id="b1">
            <div class="cb-image-container">
              <img src="https://res.cloudinary.com/demo/image/upload/sample.jpg" data-width="1200" data-public-id="sample" />
            </div>
            <div class="cb-image-controls">Controls</div>
          </figure>
        </div>
      </div>
    `;

    const defaultOut = serializeEditorHTML(container);
    expect(defaultOut).not.toContain('cb-image-controls');
    expect(defaultOut).not.toContain('data-block-id');
    expect(defaultOut).toContain('q_auto');
    expect(defaultOut).toContain('srcset=');

    // Repeated call produces identical output
    expect(serializeEditorHTML(container)).toBe(defaultOut);

    // Live DOM is untouched
    expect(container.querySelector('.cb-image-controls')).not.toBeNull();
    expect(container.querySelector('figure')?.getAttribute('data-block-id')).toBe('b1');

    // Options: stripEditorUI: false, stripDataAttributes: false, optimizeImages: false, addResponsiveImages: false
    const rawOut = serializeEditorHTML(container, {
      stripEditorUI: false,
      stripDataAttributes: false,
      optimizeImages: false,
      addResponsiveImages: false,
    });
    expect(rawOut).toContain('cb-image-controls');
    expect(rawOut).toContain('data-block-id="b1"');
    expect(rawOut).not.toContain('q_auto');
    expect(rawOut).not.toContain('srcset=');
  });
});
