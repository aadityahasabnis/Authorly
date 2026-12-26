import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { applyHashtagStyling } from '../inline/hashtag';

describe('Phase C Hashtag TreeWalker (BUG-016 fix)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    window.getSelection()?.removeAllRanges();
  });

  it('preserves nested <strong>, <em>, <a>, <time>, and ignores mid-word/anchor hashes', () => {
    const p = document.createElement('p');
    p.setAttribute('contenteditable', 'true');
    p.innerHTML =
      'Read <strong>bold</strong>, <em>ital</em>, <a href="https://x.com#anchor">link</a>, ' +
      '<time datetime="2026-12-26">Dec 26</time>, foo#bar, and #café #release_1!';
    container.appendChild(p);

    const sel = window.getSelection()!;
    const r = document.createRange();
    r.setStart(p.lastChild!, 0);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);

    applyHashtagStyling(p, container);

    expect(p.querySelector('strong')?.textContent).toBe('bold');
    expect(p.querySelector('em')?.textContent).toBe('ital');
    expect(p.querySelector('a')?.getAttribute('href')).toBe('https://x.com#anchor');
    expect(p.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-26');
    const tags = Array.from(p.querySelectorAll('.cb-hashtag')).map((el) => el.textContent);
    expect(tags).toEqual(['#café', '#release_1']);
  });

  it('preserves non-collapsed selection ranges across hashtag styling', () => {
    const p = document.createElement('p');
    p.setAttribute('contenteditable', 'true');
    p.textContent = 'Check #authorly now';
    container.appendChild(p);

    const sel = window.getSelection()!;
    const r = document.createRange();
    r.setStart(p.firstChild as Text, 6);
    r.setEnd(p.firstChild as Text, 15);
    sel.removeAllRanges();
    sel.addRange(r);

    applyHashtagStyling(p, container);

    expect(p.querySelector('.cb-hashtag')?.textContent).toBe('#authorly');
    expect(sel.isCollapsed).toBe(false);
    expect(sel.toString()).toBe('#authorly');
  });
});
