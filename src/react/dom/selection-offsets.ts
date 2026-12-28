import { normalizeInlineNodes } from '../../core/model/schema';
import type { InlineNode, Mark } from '../../core/model/types';
import { sanitizeUrl } from '../../core/serialization/sanitize-shared';

const ATOMIC_TOKEN_TAGS = new Set(['TIME', 'BR']);

function isAtomicElement(el: Element): boolean {
  return (
    ATOMIC_TOKEN_TAGS.has(el.tagName) ||
    el.getAttribute('contenteditable') === 'false' ||
    el.hasAttribute('data-authorly-hashtag') ||
    el.hasAttribute('data-authorly-mention-id') ||
    el.hasAttribute('data-authorly-emoji-shortcode') ||
    el.hasAttribute('data-authorly-inline-math') ||
    el.hasAttribute('data-authorly-footnote-id')
  );
}

/**
 * Counts logical inline length matching `core/state/operations.ts`:
 * every UTF-16 code unit in a Text node counts 1; every atomic inline token / <br> counts 1.
 */
function measureOffsetToPoint(root: HTMLElement, targetNode: Node, targetOffset: number): number {
  let count = 0;
  let found = false;

  const walk = (node: Node) => {
    if (found) return;

    if (node === targetNode) {
      if (node.nodeType === Node.TEXT_NODE) {
        count += targetOffset;
        found = true;
        return;
      }
      // Element target: count children up to targetOffset
      const children = Array.from(node.childNodes);
      for (let i = 0; i < Math.min(targetOffset, children.length); i += 1) {
        countNodeLength(children[i]);
      }
      found = true;
      return;
    }

    if (node.nodeType === Node.TEXT_NODE) {
      count += node.textContent?.length ?? 0;
      return;
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      if (isAtomicElement(el)) {
        if (el.contains(targetNode)) {
          found = true;
          return;
        }
        count += 1;
        return;
      }
      for (const child of Array.from(node.childNodes)) {
        walk(child);
        if (found) return;
      }
    }
  };

  const countNodeLength = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      count += node.textContent?.length ?? 0;
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      if (isAtomicElement(el)) {
        count += 1;
        return;
      }
      for (const child of Array.from(node.childNodes)) {
        countNodeLength(child);
      }
    }
  };

  walk(root);
  return count;
}

function locatePointForOffset(root: HTMLElement, targetOffset: number): { node: Node; offset: number } {
  const clamped = Math.max(0, targetOffset);
  let remaining = clamped;
  let lastValid: { node: Node; offset: number } = { node: root, offset: 0 };

  const walk = (node: Node): { node: Node; offset: number } | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      const len = node.textContent?.length ?? 0;
      lastValid = { node, offset: len };
      if (remaining <= len) {
        return { node, offset: remaining };
      }
      remaining -= len;
      return null;
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      if (isAtomicElement(el)) {
        const parent = el.parentNode;
        if (parent) {
          const idx = Array.from(parent.childNodes).indexOf(el as ChildNode);
          if (remaining === 0) return { node: parent, offset: idx };
          remaining -= 1;
          lastValid = { node: parent, offset: idx + 1 };
          if (remaining === 0) return { node: parent, offset: idx + 1 };
        }
        return null;
      }

      for (const child of Array.from(node.childNodes)) {
        const hit = walk(child);
        if (hit) return hit;
      }
    }

    return null;
  };

  return walk(root) ?? lastValid;
}

export interface SelectionOffsets {
  start: number;
  end: number;
  collapsed: boolean;
}

export function getDomSelectionOffsets(root: HTMLElement): SelectionOffsets | null {
  if (typeof window === 'undefined') return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
    return null;
  }
  const a = measureOffsetToPoint(root, range.startContainer, range.startOffset);
  const b = measureOffsetToPoint(root, range.endContainer, range.endOffset);
  return {
    start: Math.min(a, b),
    end: Math.max(a, b),
    collapsed: a === b,
  };
}

export function setDomSelectionOffsets(root: HTMLElement, start: number, end = start): void {
  if (typeof window === 'undefined') return;
  const sel = window.getSelection();
  if (!sel) return;

  if (document.activeElement !== root) {
    root.focus({ preventScroll: true });
  }

  const s = Math.max(0, start);
  const e = Math.max(s, end);
  const startPt = locatePointForOffset(root, s);
  const endPt = s === e ? startPt : locatePointForOffset(root, e);

  try {
    const range = document.createRange();
    range.setStart(startPt.node, startPt.offset);
    range.setEnd(endPt.node, endPt.offset);
    sel.removeAllRanges();
    sel.addRange(range);
  } catch {
    const range = document.createRange();
    range.selectNodeContents(root);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }
}

export function getCaretClientRect(root: HTMLElement): DOMRect | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0).cloneRange();
  range.collapse(true);
  const rects = range.getClientRects();
  if (rects.length > 0 && (rects[0].width > 0 || rects[0].height > 0)) {
    return rects[0];
  }
  const r = range.getBoundingClientRect();
  if (r.top > 0 || r.left > 0 || r.height > 0) return r;
  return root.getBoundingClientRect();
}

export function isCaretAtVisualTopLine(root: HTMLElement): boolean {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
  const offsets = getDomSelectionOffsets(root);
  if (!offsets) return false;
  if (offsets.start === 0) return true;
  const caretRect = getCaretClientRect(root);
  if (!caretRect) return false;
  const rootRect = root.getBoundingClientRect();
  const lineHeight = parseFloat(window.getComputedStyle(root).lineHeight) || 24;
  return caretRect.top - rootRect.top < lineHeight * 0.9;
}

export function isCaretAtVisualBottomLine(root: HTMLElement): boolean {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
  const offsets = getDomSelectionOffsets(root);
  if (!offsets) return false;
  const totalLen = (root.textContent ?? '').length;
  if (offsets.end >= totalLen) return true;
  const caretRect = getCaretClientRect(root);
  if (!caretRect) return false;
  const rootRect = root.getBoundingClientRect();
  const lineHeight = parseFloat(window.getComputedStyle(root).lineHeight) || 24;
  return rootRect.bottom - caretRect.bottom < lineHeight * 0.9;
}

/**
 * Splits an `InlineNode[]` array cleanly at logical offset `offset`.
 * Preserves ALL marks (`strong`, `em`, `code`, `link`, etc.) and tokens on both halves!
 */
export function splitInlineAtOffset(
  nodes: InlineNode[],
  offset: number
): { before: InlineNode[]; after: InlineNode[] } {
  const before: InlineNode[] = [];
  const after: InlineNode[] = [];
  let cursor = 0;

  for (const node of nodes) {
    const len = node.type === 'text' ? node.text.length : 1;
    const start = cursor;
    const end = cursor + len;
    cursor = end;

    if (end <= offset) {
      before.push(node);
    } else if (start >= offset) {
      after.push(node);
    } else if (node.type === 'text') {
      const cut = offset - start;
      if (cut > 0) {
        before.push(node.marks ? { type: 'text', text: node.text.slice(0, cut), marks: [...node.marks] } : { type: 'text', text: node.text.slice(0, cut) });
      }
      if (cut < len) {
        after.push(node.marks ? { type: 'text', text: node.text.slice(cut), marks: [...node.marks] } : { type: 'text', text: node.text.slice(cut) });
      }
    }
  }

  return {
    before: normalizeInlineNodes(before),
    after: normalizeInlineNodes(after),
  };
}

export function getInlineLogicalLength(nodes: InlineNode[]): number {
  let len = 0;
  for (const n of nodes) len += n.type === 'text' ? n.text.length : 1;
  return len;
}

export function mergeInlineArrays(a: InlineNode[], b: InlineNode[]): InlineNode[] {
  return normalizeInlineNodes([...a, ...b]);
}

export interface SlashQueryMatch {
  query: string;
  slashStart: number;
  caretEnd: number;
}

/**
 * Detects an active `/query` right before the caret (at start of line OR preceded by whitespace).
 * Lets the user type `/code`, `/table`, `/callout`, OR keep writing `/` mid-sentence naturally!
 */
export function findSlashQueryBeforeCaret(text: string, caretOffset: number): SlashQueryMatch | null {
  const before = text.slice(0, caretOffset);
  const match = before.match(/(?:^|[\s\u00a0])\/([a-zA-Z0-9_-]*)$/);
  if (!match) return null;
  const query = match[1];
  const slashStart = before.length - query.length - 1;
  return { query, slashStart, caretEnd: caretOffset };
}

export interface InlineMarkdownMatch {
  start: number;
  end: number;
  nodes: InlineNode[];
  caretAfterOffset: number;
}

/**
 * Live inline Markdown rules triggered right as you close the delimiter:
 * - `` `code` `` -> inline code + trailing normal space so caret exits cleanly!
 * - `**bold**` -> bold + trailing space outside mark
 * - `*italic*` -> italic
 * - `~~strike~~` -> strikethrough
 * - `==highlight==` -> yellow highlight
 * - `[label](https://url)` -> link
 */
export function matchInlineMarkdownRule(text: string, caretOffset: number): InlineMarkdownMatch | null {
  const before = text.slice(0, caretOffset);

  const tryWrap = (re: RegExp, marks: Mark[], groupIdx = 1): InlineMarkdownMatch | null => {
    const m = before.match(re);
    if (!m || m.index === undefined) return null;
    const inner = m[groupIdx];
    if (!inner || inner.trim().length === 0) return null;
    const start = m.index + m[0].length - m[0].trimStart().length;
    const end = before.length;
    return {
      start,
      end,
      nodes: [{ type: 'text', text: inner, marks }],
      caretAfterOffset: start + inner.length,
    };
  };

  // Inline link [text](url)
  const linkMatch = before.match(/(?:^|[^!])\[([^\]\n]+)\]\(([^)\s]+)\)$/);
  if (linkMatch && linkMatch.index !== undefined) {
    const rawHref = linkMatch[2];
    const safeHref = sanitizeUrl(rawHref, 'link');
    if (safeHref) {
      const label = linkMatch[1];
      const fullMatched = linkMatch[0];
      const leadingOffset = fullMatched.startsWith('[') ? 0 : 1;
      const start = linkMatch.index + leadingOffset;
      return {
        start,
        end: before.length,
        nodes: [{ type: 'text', text: label, marks: [{ type: 'link', attrs: { href: safeHref, target: '_blank' } }] }],
        caretAfterOffset: start + label.length,
      };
    }
  }

  return (
    tryWrap(/`([^`\n]+)`$/, [{ type: 'code' }]) ??
    tryWrap(/\*\*([^*\n]+)\*\*$/, [{ type: 'bold' }]) ??
    tryWrap(/~~([^~\n]+)~~$/, [{ type: 'strikethrough' }]) ??
    tryWrap(/==([^=\n]+)==$/, [{ type: 'highlight', attrs: { color: '#fef08a' } }]) ??
    tryWrap(/(?:^|[^*])\*([^*\s][^*\n]*)\*$/, [{ type: 'italic' }])
  );
}
