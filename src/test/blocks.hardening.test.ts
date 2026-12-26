import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  headingBlock,
  paragraphBlock,
  quoteBlock,
  bulletListBlock,
  checkListBlock,
  removeListItem,
  toggleChecklistItem,
  indentListItem,
  accordionBlock,
  handleAccordionDelegatedClick,
  codeBlock,
  handleCodeDelegatedClick,
  tableBlock,
  dividerBlock,
  dateBlock,
  imageBlock,
  setImageSrc,
  createCropModal,
  videoBlock,
  setVideoSrc,
  linkPreviewBlock,
  excalidrawBlock,
} from '../blocks';

describe('Phase D block remapping & hardening', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('headingBlock replaces tag on level change and clears align cleanly', () => {
    const host = document.createElement('div');
    const h2 = headingBlock.create({ level: 2, content: 'Intro', align: 'center' });
    host.appendChild(h2);
    headingBlock.update(h2, { level: 4, align: undefined });
    const h4 = host.firstElementChild as HTMLElement;
    expect(h4.tagName).toBe('H4');
    expect(h4.getAttribute('data-heading-level')).toBe('4');
    expect(h4.style.textAlign).toBe('');
    expect(h4.getAttribute('data-align')).toBeNull();
  });

  it('paragraphBlock deduplicates classes and quoteBlock returns empty string for empty content', () => {
    const p = paragraphBlock.create({ content: 'Hi', className: 'cb-paragraph custom' });
    paragraphBlock.update(p, { className: 'cb-paragraph custom custom', align: undefined });
    expect(p.className.split(/\s+/).filter((c) => c === 'cb-paragraph')).toHaveLength(1);

    const q = quoteBlock.create({ content: '' });
    expect(quoteBlock.getData(q).content).toBe('');
    const qWrapped = quoteBlock.create({ content: '<p>Nested</p>' });
    expect(qWrapped.querySelector('.cb-quote-content p')).toBeNull();
    expect(qWrapped.querySelector('.cb-quote-content')?.textContent).toBe('Nested');
  });

  it('list preserves nested order on removeListItem, syncs checked attr, and avoids cb-null class', () => {
    const ul = bulletListBlock.create({
      items: [
        {
          id: 'p1',
          content: 'Parent',
          children: [
            { id: 'c1', content: 'First child' },
            { id: 'c2', content: 'Second child' },
          ],
          childrenListType: 'bulletList',
        },
        { id: 'p2', content: 'Last' },
      ],
    });
    removeListItem(ul, 'p1');
    const texts = Array.from(ul.querySelectorAll(':scope > li')).map((li) => li.textContent);
    expect(texts).toEqual(['First child', 'Second child', 'Last']);

    // Indent inside nested list never creates cb-null
    const second = ul.children[1] as HTMLElement;
    indentListItem(second);
    expect(ul.innerHTML).not.toContain('cb-null');

    const cl = checkListBlock.create({ items: [{ id: 't1', content: 'Task', checked: false }] });
    const li = cl.querySelector('li') as HTMLElement;
    expect(toggleChecklistItem(li)).toBe(true);
    expect(li.querySelector('input')?.hasAttribute('checked')).toBe(true);
    expect(li.querySelector('input')?.getAttribute('tabindex')).toBeNull();
    expect(toggleChecklistItem(li)).toBe(false);
    expect(li.querySelector('input')?.hasAttribute('checked')).toBe(false);
  });

  it('accordion & code delegated handlers survive cloning without per-node listener loss', () => {
    const details = accordionBlock.create({ title: 'Q', content: '<p>A</p>' }) as HTMLDetailsElement;
    const clonedDetails = details.cloneNode(true) as HTMLDetailsElement;
    let handled = false;
    clonedDetails.addEventListener('click', (e) => {
      handled = handleAccordionDelegatedClick(e);
    });
    const chevron = clonedDetails.querySelector('.cb-accordion-chevron') as HTMLElement;
    chevron.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(handled).toBe(true);
    expect(clonedDetails.open).toBe(true);

    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const codeEl = codeBlock.create({ language: 'not-a-lang', content: 'const x = 1;' });
    expect(codeEl.getAttribute('data-language')).toBe('plaintext');
    const copyBtn = codeEl.querySelector('.cb-code-copy') as HTMLButtonElement;
    const clickEvt = new MouseEvent('click', { bubbles: true });
    copyBtn.dispatchEvent(clickEvt);
    expect(handleCodeDelegatedClick(clickEvt)).toBe(true);
    expect(writeText).toHaveBeenCalledWith('const x = 1;');
  });

  it('table preserves hasHeader on partial update, divider persists style, and date avoids UTC shift', () => {
    const table = tableBlock.create({
      hasHeader: true,
      rows: [{ cells: [{ content: 'H1' }] }, { cells: [{ content: 'C1' }] }],
    });
    expect(table.querySelector('th')?.getAttribute('scope')).toBe('col');
    tableBlock.update(table, {
      rows: [{ cells: [{ content: 'H1b' }] }, { cells: [{ content: 'C1b' }] }],
    });
    expect(table.querySelector('th')?.textContent).toBe('H1b');

    const div = dividerBlock.create({ style: 'dashed' });
    expect(div.getAttribute('data-divider-style')).toBe('dashed');
    expect(dividerBlock.getData(div).style).toBe('dashed');

    const dt = dateBlock.create({ date: '2026-12-26', format: 'iso' });
    expect(dt.tagName).toBe('TIME');
    expect(dt.getAttribute('datetime')).toBe('2026-12-26');
    expect(dt.textContent).toBe('2026-12-26');

    const invalidDt = dateBlock.create({ date: 'not-a-date' });
    expect(invalidDt.textContent).not.toContain('Invalid Date');
  });

  it('image adds alt editor & preserves alt, crop modal sets dialog ARIA, video keeps DOM on bad URL', () => {
    const fig = imageBlock.create({ src: 'https://example.com/pic.png', alt: 'Original alt' });
    expect(fig.querySelector('.cb-image-alt-editor')).not.toBeNull();
    expect(setImageSrc(fig, 'https://example.com/pic2.png')).toBe(true);
    expect(fig.querySelector('img')?.alt).toBe('Original alt');

    const modal = createCropModal('https://example.com/pic.png', () => {}, () => {});
    expect(modal.getAttribute('role')).toBe('dialog');
    expect(modal.getAttribute('aria-modal')).toBe('true');

    const vid = videoBlock.create({
      src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      caption: 'Keep me',
    });
    expect(vid.querySelector('iframe')?.getAttribute('title')).toBe('Embedded video');
    expect(vid.querySelector('iframe')?.getAttribute('loading')).toBe('lazy');
    expect(setVideoSrc(vid, 'javascript:alert(1)')).toBe(false);
    expect(vid.querySelector('iframe')).not.toBeNull();
  });

  it('linkPreview returns id/type/preview and excalidraw stays pure with byte-limit cleanup', () => {
    const lp = linkPreviewBlock.create({
      url: 'https://example.com/docs',
      preview: { url: 'https://example.com/docs', title: 'Docs', siteName: 'example.com' },
    });
    const lpData = linkPreviewBlock.getData(lp);
    expect(lpData.type).toBe('linkPreview');
    expect(lpData.id).toBeTruthy();
    expect(lpData.preview?.title).toBe('Docs');

    const ex = excalidrawBlock.create({
      imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      elements: [{ id: '1' }],
    });
    const huge = Array.from({ length: 120_000 }, () => ({ x: 123456 }));
    excalidrawBlock.update(ex, { elements: huge });
    expect(ex.getAttribute('data-excalidraw-elements')).toBeNull();
    expect(ex.querySelector('.cb-excalidraw-error')).not.toBeNull();
  });
});
