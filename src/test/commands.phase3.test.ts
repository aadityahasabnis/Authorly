import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { blockRegistry } from '../core/block-registry';
import { allBlocks } from '../blocks';
import {
  toggleBold,
  isFormatActive,
  insertLink,
  removeLink,
  setHighlightColor,
  setTextColor,
  duplicateBlock,
  mergeBlocks,
  splitBlock,
  indentBlock,
  outdentBlock,
} from '../core/commands';

describe('Phase C deterministic DOM commands (zero execCommand)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    allBlocks.forEach((b) => blockRegistry.register(b));
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    window.getSelection()?.removeAllRanges();
  });

  function selectText(node: Text, start: number, end: number) {
    const r = document.createRange();
    r.setStart(node, start);
    r.setEnd(node, end);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
  }

  it('toggles bold deterministically and ignores .cb-hashtag for textColor active state', () => {
    const p = document.createElement('p');
    p.setAttribute('contenteditable', 'true');
    p.innerHTML = 'Hello <span class="cb-hashtag">#tag</span> world';
    container.appendChild(p);

    const tagText = p.querySelector('.cb-hashtag')!.firstChild as Text;
    selectText(tagText, 0, 4);
    expect(isFormatActive('textColor', container)).toBe(false);

    const helloText = p.firstChild as Text;
    selectText(helloText, 0, 5);
    toggleBold(container);
    expect(p.querySelector('strong')?.textContent).toBe('Hello');
    expect(isFormatActive('bold', container)).toBe(true);

    toggleBold(container);
    expect(p.querySelector('strong')).toBeNull();
    expect(p.textContent).toContain('Hello');
  });

  it('validates links, keeps anchor links same-tab, rejects javascript:, and removes links cleanly', () => {
    const p = document.createElement('p');
    p.setAttribute('contenteditable', 'true');
    p.textContent = 'Jump here';
    container.appendChild(p);

    selectText(p.firstChild as Text, 0, 4);
    insertLink(container, 'javascript:alert(1)');
    expect(p.querySelector('a')).toBeNull();

    insertLink(container, '#section-1');
    const anchorLink = p.querySelector('a')!;
    expect(anchorLink.getAttribute('href')).toBe('#section-1');
    expect(anchorLink.getAttribute('target')).toBeNull();

    insertLink(container, 'https://example.com');
    const extLink = p.querySelector('a')!;
    expect(extLink.getAttribute('target')).toBe('_blank');
    expect(extLink.getAttribute('rel')).toBe('noopener noreferrer');

    selectText(extLink.firstChild as Text, 0, 4);
    removeLink(container);
    expect(p.querySelector('a')).toBeNull();
    expect(p.textContent).toBe('Jump here');
  });

  it('clears highlight with transparent without destroying <strong> or textColor', () => {
    const p = document.createElement('p');
    p.setAttribute('contenteditable', 'true');
    p.innerHTML = '<strong>Important</strong>';
    container.appendChild(p);

    const text = p.querySelector('strong')!.firstChild as Text;
    selectText(text, 0, 9);
    setTextColor(container, '#dc2626');
    setHighlightColor(container, '#fef08a');
    expect(p.querySelector('mark')).not.toBeNull();

    const markedText = p.querySelector('mark')!.firstChild as Text;
    selectText(markedText, 0, 9);
    setHighlightColor(container, 'transparent');
    expect(p.querySelector('mark')).toBeNull();
    expect(p.querySelector('strong')?.textContent).toBe('Important');
  });

  it('regenerates nested IDs on duplicateBlock, merges at join point, and splits heading into paragraph', () => {
    const wrapper = document.createElement('div');
    wrapper.className = 'cb-block';
    wrapper.setAttribute('data-block-id', 'root-1');
    wrapper.innerHTML = '<div class="cb-block-content"><div data-block-id="inner-1"><span data-item-id="item-1">A</span></div></div>';
    container.appendChild(wrapper);

    const dup = duplicateBlock(wrapper);
    expect(dup.getAttribute('data-block-id')).not.toBe('root-1');
    expect(dup.querySelector('[data-item-id]')?.getAttribute('data-item-id')).not.toBe('item-1');

    // Merge preserves join point cursor
    const target = document.createElement('p');
    target.setAttribute('contenteditable', 'true');
    target.textContent = 'Hello ';
    const source = document.createElement('p');
    source.setAttribute('contenteditable', 'true');
    source.textContent = 'World';
    container.appendChild(target);
    container.appendChild(source);

    mergeBlocks(source, target);
    expect(target.textContent).toBe('Hello World');
    expect(window.getSelection()?.getRangeAt(0).startOffset).toBe(6);

    // Split heading creates paragraph
    const h2 = blockRegistry.createBlock('heading', { level: 2, content: 'Title Tail' })!;
    h2.setAttribute('data-block-type', 'heading');
    container.appendChild(h2);
    selectText(h2.firstChild as Text, 5, 5);
    const next = splitBlock(h2, container);
    expect(next?.getAttribute('data-block-type')).toBe('paragraph');
    expect(h2.textContent).toBe('Title');
    expect(next?.textContent).toBe(' Tail');
  });

  it('indents and outdents list items using real nested <ul> elements', () => {
    const ul = document.createElement('ul');
    ul.innerHTML = '<li contenteditable="true">First</li><li contenteditable="true">Second</li>';
    container.appendChild(ul);

    const secondLi = ul.children[1] as HTMLLIElement;
    selectText(secondLi.firstChild as Text, 0, 0);
    expect(indentBlock(ul)).toBe(true);
    expect(ul.children[0].querySelector('ul > li')?.textContent).toBe('Second');

    selectText(secondLi.firstChild as Text, 0, 0);
    expect(outdentBlock(ul)).toBe(true);
    expect(ul.children.length).toBe(2);
    expect(ul.querySelector('ul')).toBeNull();
  });
});
