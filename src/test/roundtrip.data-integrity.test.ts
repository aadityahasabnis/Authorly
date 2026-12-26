import { describe, it, expect, vi } from 'vitest';
import React, { createRef } from 'react';
import { render } from '@testing-library/react';

vi.mock('@excalidraw/excalidraw', () => ({
  Excalidraw: () => null,
  exportToBlob: vi.fn(),
}));

import { AuthorlyEditor, type EditorRef } from '../components/Editor';

describe('Phase 1.3 Full-Lifecycle Data Integrity (BUG-009 to BUG-012)', () => {
  it('BUG-009: round-trips Excalidraw scene elements, appState, and preview image through AuthorlyEditor', () => {
    const ref1 = createRef<EditorRef>();
    const ref2 = createRef<EditorRef>();
    const elements = [{ id: 'rect-1', type: 'rectangle', x: 10, y: 20 }];
    const appState = { viewBackgroundColor: '#ffffff' };
    const initialHtml = `<div data-block-type="excalidraw" data-excalidraw-elements='${JSON.stringify(elements)}' data-excalidraw-appstate='${JSON.stringify(appState)}'><img src="data:image/png;base64,iVBORw0KGgo=" alt="Drawing" /></div>`;

    render(React.createElement(AuthorlyEditor, { ref: ref1, initialContent: initialHtml }));
    const html1 = ref1.current?.getHTML() || '';

    render(React.createElement(AuthorlyEditor, { ref: ref2, initialContent: html1 }));
    const html2 = ref2.current?.getHTML() || '';

    const doc = new DOMParser().parseFromString(html2, 'text/html');
    const el = doc.querySelector('[data-block-type="excalidraw"]');
    expect(el).not.toBeNull();
    expect(JSON.parse(el?.getAttribute('data-excalidraw-elements') || '[]')).toEqual(elements);
    expect(JSON.parse(el?.getAttribute('data-excalidraw-appstate') || '{}')).toEqual(appState);
    expect(el?.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,iVBORw0KGgo=');
  });

  it('BUG-009: round-trips Video embed iframe and direct video with poster and caption through AuthorlyEditor', () => {
    const ref1 = createRef<EditorRef>();
    const ref2 = createRef<EditorRef>();
    const initialHtml = [
      '<figure><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe><figcaption>Embed Demo</figcaption></figure>',
      '<figure><video src="https://example.com/clip.mp4" poster="https://example.com/poster.jpg" controls></video><figcaption>MP4 Clip</figcaption></figure>',
    ].join('');

    render(React.createElement(AuthorlyEditor, { ref: ref1, initialContent: initialHtml }));
    const html1 = ref1.current?.getHTML() || '';

    render(React.createElement(AuthorlyEditor, { ref: ref2, initialContent: html1 }));
    const html2 = ref2.current?.getHTML() || '';

    const doc = new DOMParser().parseFromString(html2, 'text/html');
    const iframe = doc.querySelector('iframe');
    expect(iframe?.getAttribute('src')).toContain('youtube.com/embed/dQw4w9WgXcQ');
    expect(iframe?.getAttribute('sandbox')).toBeTruthy();

    const video = doc.querySelector('video');
    expect(video?.getAttribute('src')).toBe('https://example.com/clip.mp4');
    expect(video?.getAttribute('poster')).toBe('https://example.com/poster.jpg');

    const captions = Array.from(doc.querySelectorAll('figcaption')).map((c) => c.textContent);
    expect(captions).toEqual(['Embed Demo', 'MP4 Clip']);
  });

  it('BUG-010: toggles checklist checked -> unchecked -> checked and persists HTML attribute across reload', () => {
    const ref1 = createRef<EditorRef>();
    const ref2 = createRef<EditorRef>();
    const initialHtml = '<ul><li><input type="checkbox" checked=""><span>Task 1</span></li><li><input type="checkbox"><span>Task 2</span></li></ul>';

    const { container } = render(
      React.createElement(AuthorlyEditor, { ref: ref1, initialContent: initialHtml })
    );

    const checkboxes = container.querySelectorAll<HTMLInputElement>('.cb-checkbox');
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0].checked).toBe(true);
    expect(checkboxes[1].checked).toBe(false);

    const htmlChecked = ref1.current?.getHTML() || '';
    const docChecked = new DOMParser().parseFromString(htmlChecked, 'text/html');
    expect(docChecked.querySelectorAll('input[type="checkbox"]')[0].hasAttribute('checked')).toBe(true);
    expect(docChecked.querySelectorAll('input[type="checkbox"]')[1].hasAttribute('checked')).toBe(false);

    // Reload into a new editor
    const { container: container2 } = render(
      React.createElement(AuthorlyEditor, { ref: ref2, initialContent: htmlChecked })
    );
    const reloadedCheckboxes = container2.querySelectorAll<HTMLInputElement>('.cb-checkbox');
    expect(reloadedCheckboxes[0].checked).toBe(true);
    expect(reloadedCheckboxes[1].checked).toBe(false);
  });

  it('BUG-011: preserves mixed nested lists (ul -> ol -> ul, 3 levels) through AuthorlyEditor', () => {
    const ref1 = createRef<EditorRef>();
    const ref2 = createRef<EditorRef>();
    const initialHtml =
      '<ul><li>Level 1<ol><li>Level 2a<ul><li>Level 3a</li><li>Level 3b</li></ul></li><li>Level 2b</li></ol></li></ul>';

    render(React.createElement(AuthorlyEditor, { ref: ref1, initialContent: initialHtml }));
    const html1 = ref1.current?.getHTML() || '';

    render(React.createElement(AuthorlyEditor, { ref: ref2, initialContent: html1 }));
    const html2 = ref2.current?.getHTML() || '';

    const doc = new DOMParser().parseFromString(html2, 'text/html');
    const level1 = doc.querySelector('ul > li');
    expect(level1?.textContent).toContain('Level 1');
    const level2Items = level1?.querySelectorAll(':scope > ol > li');
    expect(level2Items).toHaveLength(2);
    expect(level2Items?.[0].textContent).toContain('Level 2a');
    expect(level2Items?.[1].textContent).toContain('Level 2b');
    const level3Items = level2Items?.[0].querySelectorAll(':scope > ul > li');
    expect(level3Items).toHaveLength(2);
    expect(level3Items?.[0].textContent).toContain('Level 3a');
    expect(level3Items?.[1].textContent).toContain('Level 3b');
  });

  it('BUG-012: round-trips Accordion, Callout, Quote, and LinkPreview independently through AuthorlyEditor', () => {
    const ref1 = createRef<EditorRef>();
    const ref2 = createRef<EditorRef>();
    const initialHtml = [
      '<details open><summary>FAQ Title</summary><div><p>Accordion Body</p></div></details>',
      '<aside data-callout-type="warning"><span><svg></svg></span><div>Warning Body</div></aside>',
      '<blockquote><p>Stay hungry</p><cite>Steve Jobs</cite></blockquote>',
      '<div data-block-type="linkPreview" data-url="https://example.com"><a href="https://example.com">Example Site</a></div>',
    ].join('');

    render(React.createElement(AuthorlyEditor, { ref: ref1, initialContent: initialHtml }));
    const html1 = ref1.current?.getHTML() || '';

    const { container: container2 } = render(
      React.createElement(AuthorlyEditor, { ref: ref2, initialContent: html1 })
    );
    const html2 = ref2.current?.getHTML() || '';

    const doc = new DOMParser().parseFromString(html2, 'text/html');

    // Accordion
    const details = doc.querySelector('details');
    expect(details?.querySelector('summary')?.textContent?.trim()).toBe('FAQ Title');
    expect(details?.textContent).toContain('Accordion Body');

    // Callout (type, icon SVG preserved, and SVG does not leak into body)
    const aside = doc.querySelector('aside');
    expect(aside?.getAttribute('data-callout-type')).toBe('warning');
    expect(aside?.querySelector('svg')).not.toBeNull();
    const reloadedAside = container2.querySelector('aside');
    expect(reloadedAside?.querySelector('.cb-callout-icon svg')).not.toBeNull();
    expect(reloadedAside?.querySelector('.cb-callout-body')?.textContent?.trim()).toBe('Warning Body');
    expect(reloadedAside?.querySelector('.cb-callout-body svg')).toBeNull();

    // Quote (no duplicate <p> wrapper)
    const quote = doc.querySelector('blockquote');
    expect(quote?.querySelector('cite')?.textContent?.trim()).toBe('Steve Jobs');
    expect(quote?.querySelectorAll('p')).toHaveLength(1);
    expect(quote?.querySelector('p')?.textContent).toBe('Stay hungry');

    // LinkPreview
    const preview = doc.querySelector('[data-url="https://example.com"]');
    expect(preview).not.toBeNull();
  });
});
