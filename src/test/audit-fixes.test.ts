import { describe, it, expect, vi, afterEach } from 'vitest';
import { removeInlineTag } from '../inline/marks';
import { insertLink, toggleFormat } from '../core/commands';
import { sanitizeHtml } from '../serialization/sanitize';
import { assignHeadingIds, processHtml } from '../renderer/process-html';
import { parseHeadings } from '../renderer/AuthorlyTOC';
import { quoteBlock } from '../blocks/text/quote';
import { ImageUploadService } from '../media/upload-service';
import { createS3Config } from '../media/config-helpers';
import { generateCloudFrontUrl } from '../media/adapters/s3-presigned';
import { extractBlockData, detectBlockType } from '../serialization/html-parser';

describe('Post-audit consistency & bug-fix regressions', () => {
  afterEach(() => {
    window.getSelection()?.removeAllRanges();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('removeInlineTag does not double-nest when splitting inside an enclosing tag', () => {
    const container = document.createElement('div');
    container.innerHTML = '<p><strong>Hello middle world</strong></p>';
    document.body.appendChild(container);
    const textNode = container.querySelector('strong')!.firstChild as Text;

    const range = document.createRange();
    range.setStart(textNode, 6);
    range.setEnd(textNode, 12);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    expect(removeInlineTag(container, 'strong')).toBe(true);
    expect(container.querySelector('strong strong')).toBeNull();
    expect(container.querySelector('p')!.innerHTML).toBe(
      '<strong>Hello </strong>middle<strong> world</strong>',
    );
  });

  it('toggleFormat(link) enforces insertLink sanitization instead of accepting javascript:', () => {
    const container = document.createElement('div');
    container.innerHTML = '<p>Click me</p>';
    document.body.appendChild(container);
    const textNode = container.querySelector('p')!.firstChild as Text;

    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 5);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    toggleFormat('link', container, { href: 'javascript:alert(1)' });
    expect(container.querySelector('a')).toBeNull();
  });

  it('insertLink preserves host:port URLs instead of rejecting them as unknown schemes', () => {
    const container = document.createElement('div');
    container.innerHTML = '<p>Local</p>';
    document.body.appendChild(container);
    const textNode = container.querySelector('p')!.firstChild as Text;

    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 5);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    insertLink(container, 'example.com:8080/path');
    expect(container.querySelector('a')?.getAttribute('href')).toBe('https://example.com:8080/path');
  });

  it('assignHeadingIds keeps AuthorlyTOC and processHtml in exact parity', () => {
    const html = '<h2>A</h2><h2 id="heading-0">B</h2><h3 id="dup">One</h3><h3 id="dup">Two</h3>';
    const processed = processHtml(html, { enableHeadingIds: true, enableSyntaxHighlighting: false });
    const toc = parseHeadings(html, 1, 6);

    const doc = new DOMParser().parseFromString(processed, 'text/html');
    const domIds = Array.from(doc.querySelectorAll('h1,h2,h3,h4,h5,h6')).map((h) => h.id);
    const tocIds = toc.flatMap((item) => [item.id, ...item.children.map((c) => c.id)]);

    expect(domIds).toEqual(['heading-1', 'heading-0', 'dup', 'dup-1']);
    expect(tocIds).toEqual(domIds);
    expect(assignHeadingIds([null, 'heading-0', 'dup', 'dup'])).toEqual(domIds);
  });

  it('sanitizeHtml preserves data-list-type, data-public-id, iframe loading, blockquote cite, and c++ language', () => {
    const input =
      '<blockquote cite="https://example.com"><p>Q</p></blockquote>' +
      '<ul data-list-type="bulletList"><li>Item</li></ul>' +
      '<pre data-language="c++"><code>int x = 0;</code></pre>' +
      '<img src="https://res.cloudinary.com/demo/image/upload/a.png" data-public-id="abc" alt="x" />' +
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" loading="lazy"></iframe>';

    const clean = sanitizeHtml(input);
    expect(clean).toContain('cite="https://example.com"');
    expect(clean).toContain('data-list-type="bulletList"');
    expect(clean).toContain('data-language="c++"');
    expect(clean).toContain('data-public-id="abc"');
    expect(clean).toContain('loading="lazy"');
  });

  it('detectBlockType ignores checkboxes inside nested lists when classifying outer ul', () => {
    const wrap = document.createElement('div');
    wrap.innerHTML = '<ul><li>Outer<ul><li><input type="checkbox" />Task</li></ul></li></ul>';
    const outerUl = wrap.firstElementChild as HTMLElement;
    expect(detectBlockType(outerUl)).toBe('bulletList');
  });

  it('extractBlockData reads inline style width/height on images and full/iso date formats', () => {
    const fig = document.createElement('figure');
    fig.innerHTML = '<img src="https://example.com/a.png" style="width: 320px; height: 180px;" alt="demo" />';
    const imgData = extractBlockData(fig, 'image') as { width?: number; height?: number };
    expect(imgData.width).toBe(320);
    expect(imgData.height).toBe(180);

    const span = document.createElement('span');
    span.setAttribute('data-date', '2026-12-26');
    span.setAttribute('data-format', 'full');
    const dateData = extractBlockData(span, 'date') as { format?: string };
    expect(dateData.format).toBe('full');
  });

  it('quoteBlock does not corrupt multi-paragraph HTML with greedy regex', () => {
    const el = quoteBlock.create({ id: 'q1', type: 'quote', content: '<p>First</p><p>Second</p>' });
    const inner = el.querySelector('.cb-quote-content')!;
    expect(inner.querySelectorAll('p')).toHaveLength(2);
  });

  it('ImageUploadService rejects NaN maxSizeBytes and generateCloudFrontUrl validates host', () => {
    expect(
      () =>
        new ImageUploadService({
          provider: 'custom',
          customUpload: async () => ({ url: 'https://example.com/a.png', width: 1, height: 1, format: 'png', size: 1 }),
          maxSizeBytes: Number.NaN,
        }),
    ).toThrow('maxSizeBytes');

    expect(() => generateCloudFrontUrl('bad host/path', 'img.png')).toThrow('Invalid CloudFront domain');
  });

  it('createS3Config deduplicates deprecation warning across repeated calls with same options object', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const opts = {
      region: 'us-east-1',
      bucket: 'my-bucket',
      accessKeyId: 'FAKE',
    };
    createS3Config(opts);
    createS3Config(opts);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });
});
