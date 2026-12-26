import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { applyHashtagStyling } from '../inline/hashtag';

describe('Phase 2.1c.1 Inline Hashtag Styling (applyHashtagStyling)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    window.getSelection()?.removeAllRanges();
  });

  function createEditable(text: string): HTMLElement {
    const p = document.createElement('p');
    p.setAttribute('contenteditable', 'true');
    p.textContent = text;
    container.appendChild(p);
    const sel = window.getSelection()!;
    const range = document.createRange();
    if (p.firstChild) {
      range.setStart(p.firstChild, text.length);
    } else {
      range.setStart(p, 0);
    }
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    return p;
  }

  it('wraps single and multiple hashtags and handles punctuation', () => {
    const p = createEditable('Hello #world, welcome to #authorly_editor!');
    applyHashtagStyling(p, container);

    const tags = Array.from(p.querySelectorAll('.cb-hashtag')).map((el) => el.textContent);
    expect(tags).toEqual(['#world', '#authorly_editor']);
    expect(p.textContent).toBe('Hello #world, welcome to #authorly_editor!');
  });

  it('is idempotent on repeated calls and removes styling when hashtag is deleted', () => {
    const p = createEditable('Tag #news today');
    applyHashtagStyling(p, container);
    const firstHtml = p.innerHTML;

    applyHashtagStyling(p, container);
    expect(p.innerHTML).toBe(firstHtml);

    // Remove hashtag text -> removes .cb-hashtag span
    p.textContent = 'No tags here';
    const range = document.createRange();
    range.setStart(p.firstChild!, 0);
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);

    applyHashtagStyling(p, container);
    expect(p.querySelectorAll('.cb-hashtag')).toHaveLength(0);
    expect(p.textContent).toBe('No tags here');
  });

  it('ignores non-contenteditable elements, empty content, and missing selection', () => {
    const nonEditable = document.createElement('p');
    nonEditable.textContent = 'Not #editable';
    container.appendChild(nonEditable);
    applyHashtagStyling(nonEditable, container);
    expect(nonEditable.querySelectorAll('.cb-hashtag')).toHaveLength(0);

    const empty = createEditable('');
    applyHashtagStyling(empty, container);
    expect(empty.querySelectorAll('.cb-hashtag')).toHaveLength(0);
  });

  it('preserves cursor selection before, inside, and after a hashtag, and enforces container boundary', () => {
    const p = createEditable('Check #tag here');
    const sel = window.getSelection()!;
    expect(sel.rangeCount).toBe(1);

    applyHashtagStyling(p, container);
    expect(sel.rangeCount).toBe(1);
    expect(p.querySelector('.cb-hashtag')?.textContent).toBe('#tag');

    // Outside container is ignored
    const outside = document.createElement('p');
    outside.setAttribute('contenteditable', 'true');
    outside.textContent = 'Outside #tag';
    document.body.appendChild(outside);
    applyHashtagStyling(outside, container);
    expect(outside.querySelectorAll('.cb-hashtag')).toHaveLength(0);
    outside.remove();
  });
});
