/**
 * Commands - Deterministic DOM-based editing commands (zero `document.execCommand`)
 */

import type { EditorInstance, InlineFormat, BlockType, BlockData } from './types';
import { blockRegistry } from './block-registry';
import { moveCursorToEnd, moveCursorToStart } from './selection';
import {
  applyInlineStyle,
  applyInlineTag,
  clearAllInlineFormatting,
  clearInlineStyle,
  findClosestScoped,
  removeInlineTag,
  toggleInlineTag,
} from '../inline/marks';
import { generateId, insertAfter, insertBefore, safeSetInnerHTML } from '../utils/helpers';
import { sanitizeUrl } from '../serialization/sanitize';

const FORMAT_TAGS: Record<InlineFormat, string> = {
  bold: 'strong',
  italic: 'em',
  underline: 'u',
  strikethrough: 's',
  code: 'code',
  link: 'a',
  textColor: 'span',
  highlight: 'mark',
};

const FORMAT_TAG_ALIASES: Record<InlineFormat, string[]> = {
  bold: ['strong', 'b'],
  italic: ['em', 'i'],
  underline: ['u'],
  strikethrough: ['s', 'del', 'strike'],
  code: ['code'],
  link: ['a'],
  textColor: ['span'],
  highlight: ['mark'],
};

function getEditableTarget(block: HTMLElement): HTMLElement {
  const editable = block.querySelector('[contenteditable="true"]');
  if (editable instanceof HTMLElement) return editable;
  return block;
}

function getTopLevelBlocks(container: HTMLElement): HTMLElement[] {
  const cbBlocks = Array.from(container.querySelectorAll(':scope > .cb-block'));
  if (cbBlocks.length > 0) {
    return cbBlocks.filter((el): el is HTMLElement => el instanceof HTMLElement);
  }
  return Array.from(container.querySelectorAll(':scope > [data-block-id]')).filter(
    (el): el is HTMLElement => el instanceof HTMLElement,
  );
}

export function isFormatActive(format: InlineFormat, container: HTMLElement): boolean {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) return false;

  if (format === 'textColor') {
    return Boolean(
      findClosestScoped(range.commonAncestorContainer, container, (el) => {
        if (el.classList.contains('cb-hashtag') || el.classList.contains('cb-date-inline')) {
          return false;
        }
        return Boolean(el.style && el.style.color);
      }),
    );
  }

  if (format === 'highlight') {
    return Boolean(
      findClosestScoped(range.commonAncestorContainer, container, (el) => {
        const tag = el.tagName.toLowerCase();
        return tag === 'mark' || Boolean(el.style && el.style.backgroundColor);
      }),
    );
  }

  const aliases = FORMAT_TAG_ALIASES[format];
  return Boolean(
    findClosestScoped(range.commonAncestorContainer, container, (el) =>
      aliases.includes(el.tagName.toLowerCase()),
    ),
  );
}

export function toggleFormat(
  format: InlineFormat,
  container: HTMLElement,
  attributes?: Record<string, string>,
): void {
  if (format === 'link') {
    if (attributes?.href) {
      insertLink(container, attributes.href);
    } else {
      removeLink(container);
    }
    return;
  }
  if (format === 'textColor') {
    setTextColor(container, attributes?.color ?? '');
    return;
  }
  if (format === 'highlight') {
    setHighlightColor(container, attributes?.color ?? 'transparent');
    return;
  }
  toggleInlineTag(container, FORMAT_TAGS[format], attributes);
}

export function toggleBold(container: HTMLElement): void {
  toggleInlineTag(container, 'strong');
}

export function toggleItalic(container: HTMLElement): void {
  toggleInlineTag(container, 'em');
}

export function toggleUnderline(container: HTMLElement): void {
  toggleInlineTag(container, 'u');
}

export function toggleStrikethrough(container: HTMLElement): void {
  toggleInlineTag(container, 's');
}

export function toggleInlineCode(container: HTMLElement): void {
  toggleInlineTag(container, 'code');
}

export function insertLink(container: HTMLElement, url: string, text?: string): void {
  if (!url || typeof url !== 'string') return;
  const trimmed = url.trim();
  if (!trimmed) return;

  // eslint-disable-next-line no-control-regex
  const schemeProbe = trimmed.replace(/[\u0000-\u0020]+/g, '');
  const beforeDelim = schemeProbe.split(/[/?#]/, 1)[0];
  const isHostPort = /^(?:localhost|[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+):\d+$/.test(beforeDelim);
  const hasAnyScheme = !isHostPort && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(beforeDelim);
  const isLocalHostPort = /^localhost:\d+/i.test(beforeDelim);
  const candidateUrl = trimmed.startsWith('//')
    ? `https:${trimmed}`
    : hasAnyScheme ||
        trimmed.startsWith('/') ||
        trimmed.startsWith('#') ||
        trimmed.startsWith('./') ||
        trimmed.startsWith('../')
      ? trimmed
      : isLocalHostPort
        ? `http://${trimmed}`
        : `https://${trimmed}`;

  const safeUrl = sanitizeUrl(candidateUrl, 'link');
  if (!safeUrl) {
    console.warn('insertLink: Rejected unsafe URL protocol');
    return;
  }

  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return;

  const range = selection.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) return;

  const isExternal = /^https?:\/\//i.test(safeUrl) || safeUrl.startsWith('//');
  const applyLinkAttrs = (link: HTMLAnchorElement) => {
    link.href = safeUrl;
    link.className = 'cb-link';
    if (isExternal) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    } else {
      link.removeAttribute('target');
      link.removeAttribute('rel');
    }
  };

  if (selection.isCollapsed && text) {
    const link = document.createElement('a');
    applyLinkAttrs(link);
    link.textContent = text;
    range.insertNode(link);

    const newRange = document.createRange();
    newRange.setStartAfter(link);
    newRange.collapse(true);
    selection.removeAllRanges();
    selection.addRange(newRange);
    return;
  }

  if (selection.isCollapsed) return;

  const existingLink = findClosestScoped(
    range.commonAncestorContainer,
    container,
    (el) => el instanceof HTMLAnchorElement,
  ) as HTMLAnchorElement | null;

  if (existingLink) {
    applyLinkAttrs(existingLink);
    return;
  }

  const attrs: Record<string, string> = { href: safeUrl, class: 'cb-link' };
  if (isExternal) {
    attrs.target = '_blank';
    attrs.rel = 'noopener noreferrer';
  }
  applyInlineTag(container, 'a', attrs);
}

export function removeLink(container: HTMLElement): void {
  removeInlineTag(container, 'a');
}

export function setTextColor(container: HTMLElement, color: string): void {
  if (!color || color === 'transparent' || color === 'inherit' || color === 'initial') {
    clearInlineStyle(container, 'color');
    return;
  }
  applyInlineStyle(container, 'color', color, 'span');
}

export function setHighlightColor(container: HTMLElement, color: string): void {
  if (!color || color === 'transparent' || color === 'none' || color === 'inherit') {
    clearInlineStyle(container, 'backgroundColor');
    removeInlineTag(container, 'mark');
    return;
  }
  applyInlineStyle(container, 'backgroundColor', color, 'mark');
}

export function setFontFamily(container: HTMLElement, fontFamily: string): void {
  if (!fontFamily || fontFamily === 'inherit' || fontFamily === 'default') {
    clearInlineStyle(container, 'fontFamily');
    return;
  }
  applyInlineStyle(container, 'fontFamily', fontFamily, 'span');
}

export function setFontSize(container: HTMLElement, size: string): void {
  if (!size || size === 'inherit' || size === 'default') {
    clearInlineStyle(container, 'fontSize');
    return;
  }
  applyInlineStyle(container, 'fontSize', size, 'span');
}

export function setAlignment(
  element: HTMLElement,
  align: 'left' | 'center' | 'right' | 'justify',
): void {
  element.style.textAlign = align;
  element.setAttribute('data-align', align);
}

export function clearFormatting(container: HTMLElement): void {
  clearAllInlineFormatting(container);
}

export function insertBlock(
  container: HTMLElement,
  type: BlockType,
  position?: 'before' | 'after',
  referenceBlock?: HTMLElement,
  data?: Partial<BlockData>,
): HTMLElement | null {
  const blockEl = blockRegistry.createBlock(type, data);
  if (!blockEl) return null;

  const useWrapper = Boolean(referenceBlock?.classList.contains('cb-block'));
  let nodeToInsert: HTMLElement = blockEl;
  if (useWrapper) {
    const wrapper = document.createElement('div');
    wrapper.className = 'cb-block';
    wrapper.setAttribute('data-block-id', blockEl.getAttribute('data-block-id') || generateId());
    wrapper.setAttribute('data-block-type', type);
    const contentDiv = document.createElement('div');
    contentDiv.className = 'cb-block-content';
    contentDiv.appendChild(blockEl);
    wrapper.appendChild(contentDiv);
    nodeToInsert = wrapper;
  }

  if (referenceBlock && container.contains(referenceBlock)) {
    if (position === 'before') {
      insertBefore(nodeToInsert, referenceBlock);
    } else {
      insertAfter(nodeToInsert, referenceBlock);
    }
  } else {
    container.appendChild(nodeToInsert);
  }

  const editableChild = getEditableTarget(blockEl);
  if (editableChild.getAttribute('contenteditable') === 'true') {
    editableChild.focus();
    moveCursorToStart(editableChild);
  }

  return nodeToInsert;
}

export function deleteBlock(block: HTMLElement, container: HTMLElement): HTMLElement | null {
  const blocks = getTopLevelBlocks(container);
  const index = blocks.indexOf(block);
  if (index === -1 && !container.contains(block)) return null;

  const prevBlock = index > 0 ? blocks[index - 1] : undefined;
  const nextBlock = index >= 0 && index < blocks.length - 1 ? blocks[index + 1] : undefined;

  block.remove();

  const targetBlock = nextBlock || prevBlock;
  if (targetBlock) {
    const editableChild = getEditableTarget(targetBlock);
    if (editableChild.getAttribute('contenteditable') === 'true') {
      editableChild.focus();
      if (!nextBlock) moveCursorToEnd(editableChild);
      else moveCursorToStart(editableChild);
    }
    return targetBlock;
  }

  if (index === -1) return null;

  const defaultBlock = blockRegistry.createBlock(blockRegistry.getDefaultBlock());
  if (defaultBlock) {
    container.appendChild(defaultBlock);
    return defaultBlock;
  }

  return null;
}

export function moveBlockUp(block: HTMLElement, container: HTMLElement): boolean {
  const parent = block.parentElement;
  if (!parent || !container.contains(block)) return false;
  const prevSibling = block.previousElementSibling;
  if (prevSibling instanceof HTMLElement && prevSibling.parentElement === parent) {
    parent.insertBefore(block, prevSibling);
    return true;
  }
  return false;
}

export function moveBlockDown(block: HTMLElement, container: HTMLElement): boolean {
  const parent = block.parentElement;
  if (!parent || !container.contains(block)) return false;
  const nextSibling = block.nextElementSibling;
  if (nextSibling instanceof HTMLElement && nextSibling.parentElement === parent) {
    parent.insertBefore(nextSibling, block);
    return true;
  }
  return false;
}

export function duplicateBlock(block: HTMLElement): HTMLElement {
  const clone = block.cloneNode(true) as HTMLElement;
  const newRootId = generateId();
  clone.setAttribute('data-block-id', newRootId);

  const innerContentBlock = clone.querySelector('.cb-block-content > [data-block-id]');
  if (innerContentBlock) {
    innerContentBlock.setAttribute('data-block-id', newRootId);
  }
  clone.querySelectorAll('[data-block-id]').forEach((el) => {
    if (el !== innerContentBlock) {
      el.setAttribute('data-block-id', generateId());
    }
  });
  clone.querySelectorAll('[data-item-id]').forEach((el) => {
    el.setAttribute('data-item-id', generateId());
  });

  insertAfter(clone, block);
  return clone;
}

export function transformBlock(
  block: HTMLElement,
  newType: BlockType,
  _container: HTMLElement,
  data?: Partial<BlockData>,
): HTMLElement | null {
  const innerEl = block.classList.contains('cb-block')
    ? ((block.querySelector('.cb-block-content')?.firstElementChild as HTMLElement | null) || block)
    : block;

  const newInner = blockRegistry.transformBlock(innerEl, newType, data);
  if (!newInner) return null;

  if (block.classList.contains('cb-block')) {
    const contentDiv = block.querySelector('.cb-block-content');
    block.setAttribute('data-block-type', newType);
    block.setAttribute('data-block-id', newInner.getAttribute('data-block-id') || generateId());
    if (contentDiv) {
      contentDiv.innerHTML = '';
      contentDiv.appendChild(newInner);
    }
    const editableChild = getEditableTarget(newInner);
    if (editableChild.getAttribute('contenteditable') === 'true') editableChild.focus();
    return block;
  }

  block.parentNode?.replaceChild(newInner, block);
  const editableChild = getEditableTarget(newInner);
  if (editableChild.getAttribute('contenteditable') === 'true') editableChild.focus();
  return newInner;
}

export function mergeBlocks(sourceBlock: HTMLElement, targetBlock: HTMLElement): void {
  if (sourceBlock === targetBlock) return;
  const sourceEditable = getEditableTarget(sourceBlock);
  const targetEditable = getEditableTarget(targetBlock);
  const sourceContent = sourceEditable.innerHTML;
  const joinOffset = (targetEditable.textContent || '').length;

  safeSetInnerHTML(targetEditable, targetEditable.innerHTML + sourceContent);

  const walker = document.createTreeWalker(targetEditable, NodeFilter.SHOW_TEXT, null);
  let consumed = 0;
  let placed = false;
  let node: Node | null = walker.nextNode();
  const selection = window.getSelection();
  while (node && selection) {
    const len = node.textContent?.length || 0;
    if (consumed + len >= joinOffset) {
      const r = document.createRange();
      r.setStart(node, Math.max(0, joinOffset - consumed));
      r.collapse(true);
      selection.removeAllRanges();
      selection.addRange(r);
      placed = true;
      break;
    }
    consumed += len;
    node = walker.nextNode();
  }
  if (!placed) moveCursorToEnd(targetEditable);

  sourceBlock.remove();
}

export function splitBlock(block: HTMLElement, container: HTMLElement): HTMLElement | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) return null;

  const editable = getEditableTarget(block);
  if (!editable.contains(range.endContainer)) return null;

  const afterRange = document.createRange();
  afterRange.setStart(range.endContainer, range.endOffset);
  if (editable.lastChild) afterRange.setEndAfter(editable.lastChild);
  else afterRange.setEnd(editable, editable.childNodes.length);

  const afterContent = afterRange.extractContents();
  const currentType = blockRegistry.getBlockType(block) || 'paragraph';
  const nextType: BlockType = currentType === 'heading' ? 'paragraph' : currentType;

  const newBlock = insertBlock(container, nextType, 'after', block);
  if (!newBlock) return null;

  const newEditable = getEditableTarget(newBlock);
  newEditable.innerHTML = '';
  newEditable.appendChild(afterContent);
  newEditable.focus();
  moveCursorToStart(newEditable);

  return newBlock;
}

export function indentBlock(block: HTMLElement): boolean {
  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0) {
    const li = findClosestScoped(
      selection.getRangeAt(0).startContainer,
      block,
      (el) => el.tagName === 'LI',
    );
    if (li && li.previousElementSibling instanceof HTMLLIElement) {
      const prevLi = li.previousElementSibling;
      const parentList = li.parentElement;
      if (!parentList) return false;
      const listTag = parentList.tagName.toLowerCase() === 'ol' ? 'ol' : 'ul';
      let nested = prevLi.querySelector(`:scope > ${listTag}`);
      if (!nested) {
        nested = document.createElement(listTag);
        const listType =
          parentList.getAttribute('data-list-type') ||
          (listTag === 'ol'
            ? 'numberedList'
            : parentList.classList.contains('cb-checkList')
              ? 'checkList'
              : 'bulletList');
        nested.className = `cb-list cb-nested-list cb-${listType}`;
        nested.setAttribute('data-list-type', listType);
        prevLi.appendChild(nested);
      }
      nested.appendChild(li);
      return true;
    }
  }
  return false;
}

export function outdentBlock(block: HTMLElement): boolean {
  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0) {
    const li = findClosestScoped(
      selection.getRangeAt(0).startContainer,
      block,
      (el) => el.tagName === 'LI',
    );
    const parentList = li?.parentElement;
    const grandParentLi = parentList?.parentElement;
    if (li && parentList && grandParentLi instanceof HTMLLIElement && grandParentLi.parentElement) {
      insertAfter(li, grandParentLi);
      if (parentList.children.length === 0) parentList.remove();
      return true;
    }
  }
  return false;
}

export function createCommandExecutor(editor: EditorInstance) {
  return {
    bold: () => toggleBold(editor.container),
    italic: () => toggleItalic(editor.container),
    underline: () => toggleUnderline(editor.container),
    strikethrough: () => toggleStrikethrough(editor.container),
    inlineCode: () => toggleInlineCode(editor.container),
    link: (url: string, text?: string) => insertLink(editor.container, url, text),
    unlink: () => removeLink(editor.container),
    textColor: (color: string) => setTextColor(editor.container, color),
    highlight: (color: string) => setHighlightColor(editor.container, color),
    fontFamily: (font: string) => setFontFamily(editor.container, font),
    fontSize: (size: string) => setFontSize(editor.container, size),
    clearFormat: () => clearFormatting(editor.container),
    alignLeft: (el: HTMLElement) => setAlignment(el, 'left'),
    alignCenter: (el: HTMLElement) => setAlignment(el, 'center'),
    alignRight: (el: HTMLElement) => setAlignment(el, 'right'),
    alignJustify: (el: HTMLElement) => setAlignment(el, 'justify'),
    insertBlock: (type: BlockType, pos?: 'before' | 'after', ref?: HTMLElement) =>
      insertBlock(editor.container, type, pos, ref),
    deleteBlock: (block: HTMLElement) => deleteBlock(block, editor.container),
    moveUp: (block: HTMLElement) => moveBlockUp(block, editor.container),
    moveDown: (block: HTMLElement) => moveBlockDown(block, editor.container),
    duplicate: (block: HTMLElement) => duplicateBlock(block),
    transform: (block: HTMLElement, type: BlockType, data?: Partial<BlockData>) =>
      transformBlock(block, type, editor.container, data),
    merge: (source: HTMLElement, target: HTMLElement) => mergeBlocks(source, target),
    split: (block: HTMLElement) => splitBlock(block, editor.container),
    indent: (block: HTMLElement) => indentBlock(block),
    outdent: (block: HTMLElement) => outdentBlock(block),
  };
}
