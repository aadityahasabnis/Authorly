import React, { useLayoutEffect, useRef } from 'react';
import type { BlockNode, InlineNode } from '../../core/model/types';
import { createNodeId } from '../../core/model/ids';
import { serializeInlineToHtml } from '../../core/serialization/html-emitter';
import { parseHtmlToDocument } from '../../core/serialization/html-parser';
import { matchMarkdownInputRule } from '../../markdown/input-rules';
import { normalizeCodeLanguage } from '../../syntax/languages';
import {
  findSlashQueryBeforeCaret,
  getCaretClientRect,
  getDomSelectionOffsets,
  isCaretAtVisualBottomLine,
  isCaretAtVisualTopLine,
  matchInlineMarkdownRule,
  setDomSelectionOffsets,
  splitInlineAtOffset,
  type SlashQueryMatch,
} from '../dom/selection-offsets';

export interface EditableInlineProps {
  blockId: string;
  tag?: 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'div' | 'span';
  content: InlineNode[];
  /** Incremented ONLY on external store changes (Undo/Redo, Toolbar, Slash, Merge/Split, Paste). */
  syncVersion: number;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  readOnly?: boolean;
  allowMarkdownRules?: boolean;
  isSlashOpen?: boolean;
  registerEditable: (blockId: string, el: HTMLElement | null) => void;
  onChange: (next: InlineNode[], opts: { breakGroup: boolean; caretOffset: number }) => void;
  onEnter: (split: { before: InlineNode[]; after: InlineNode[]; caretOffset: number }) => void;
  onBackspaceAtStart: (current: InlineNode[]) => void;
  onArrowNavigate: (direction: 'up' | 'down' | 'left' | 'right', caretOffset: number) => boolean;
  onTab?: (shiftKey: boolean, caretOffset: number) => boolean;
  onSlashStateChange?: (match: SlashQueryMatch | null, caretRect: DOMRect | null) => void;
  onSlashKeyDown?: (key: string) => boolean;
  onMarkdownRule?: (block: BlockNode) => void;
  onInlineMarkdownCommit?: (next: InlineNode[], caretAfter: number) => void;
  onSelectAllBlock?: () => void;
  onFocus?: () => void;
}

function parseDomInline(el: HTMLElement): InlineNode[] {
  // Strip empty zombie <code></code> shells and ZWSP exit sentinels
  const html = el.innerHTML.replace(/\u200B/g, '');
  if (!html || html === '<br>') return [];
  const parsed = parseHtmlToDocument(`<p>${html}</p>`);
  return parsed.blocks[0]?.content ?? [];
}

function getAnchorElement(): HTMLElement | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const node = sel.anchorNode;
  if (!node) return null;
  return node.nodeType === 1 ? (node as HTMLElement) : node.parentElement;
}

/**
 * Battle-tested, IME-safe, zero-clobber inline editable surface backed by `InlineNode[]`.
 * - Only reconciles DOM from `content` on initial mount or explicit `syncVersion` bumps.
 * - Live inline Markdown (`` `code` ``, `**bold**`, `*italic*`, `~~strike~~`, `==mark==`, `[label](url)`),
 *   guarded so rules never fire recursively inside an existing `<code>` span.
 * - Clean inline mark exit via `ArrowRight` (ZWSP sentinel stripped before serialization) or trailing `Space`.
 * - Full fenced code block conversion on `Enter` (` ```tsx `, ` ```typescript `, ` ```python `).
 * - Progressive `Ctrl+A` delegates to parent on 2nd press (when whole block is already selected or empty).
 * - Lets multi-line / rich HTML / Markdown / JSON paste bubble cleanly to `AuthorlyEditor`.
 */
export const EditableInline: React.FC<EditableInlineProps> = ({
  blockId,
  tag = 'p',
  content,
  syncVersion,
  placeholder = '',
  className = '',
  style,
  readOnly = false,
  allowMarkdownRules = true,
  isSlashOpen = false,
  registerEditable,
  onChange,
  onEnter,
  onBackspaceAtStart,
  onArrowNavigate,
  onTab,
  onSlashStateChange,
  onSlashKeyDown,
  onMarkdownRule,
  onInlineMarkdownCommit,
  onSelectAllBlock,
  onFocus,
}) => {
  const elRef = useRef<HTMLElement | null>(null);
  const isComposingRef = useRef(false);
  const pendingBreakGroupRef = useRef(false);
  const lastSyncRef = useRef<number>(-1);
  const contentRef = useRef(content);
  contentRef.current = content;

  const setRef = (node: HTMLElement | null) => {
    elRef.current = node;
    registerEditable(blockId, node);
  };

  useLayoutEffect(() => {
    const el = elRef.current;
    if (!el || isComposingRef.current) return;
    if (lastSyncRef.current === syncVersion) return;

    const desired = serializeInlineToHtml(contentRef.current);
    if (el.innerHTML !== desired) {
      el.innerHTML = desired;
    }
    lastSyncRef.current = syncVersion;
  }, [syncVersion]);

  const isEmpty =
    content.length === 0 ||
    (content.length === 1 && content[0].type === 'text' && content[0].text.length === 0);

  const commitFromDom = (breakGroup = false) => {
    const el = elRef.current;
    if (!el || readOnly || isComposingRef.current) return;

    // Remove empty zombie inline code/mark elements left after deleting all inner characters
    for (const emptyMark of Array.from(el.querySelectorAll('code, strong, em, u, s, mark'))) {
      if ((emptyMark.textContent ?? '').replace(/\u200B/g, '').length === 0 && emptyMark.children.length === 0) {
        emptyMark.remove();
      }
    }

    const rawText = (el.textContent ?? '').replace(/\u200B/g, '');
    const offsets = getDomSelectionOffsets(el);
    const caret = offsets?.end ?? rawText.length;

    // Block-level Markdown input rules at line start
    if (allowMarkdownRules && onMarkdownRule) {
      const blockRule = matchMarkdownInputRule(rawText);
      if (blockRule) {
        onSlashStateChange?.(null, null);
        onMarkdownRule(blockRule.block);
        return;
      }
    }

    // Live inline Markdown rules (NEVER fire recursively inside an existing <code> element!)
    const anchorEl = getAnchorElement();
    const insideCode = Boolean(anchorEl?.closest('code') && el.contains(anchorEl.closest('code')!));

    if (allowMarkdownRules && onInlineMarkdownCommit && offsets?.collapsed && !insideCode) {
      const inlineMatch = matchInlineMarkdownRule(rawText, caret);
      if (inlineMatch) {
        const currentNodes = parseDomInline(el);
        const beforeSplit = splitInlineAtOffset(currentNodes, inlineMatch.start);
        const afterSplit = splitInlineAtOffset(currentNodes, inlineMatch.end);
        const needsTrailingSpace =
          afterSplit.after.length === 0 ||
          !(afterSplit.after[0].type === 'text' && /^\s/.test(afterSplit.after[0].text));
        const nextNodes: InlineNode[] = [
          ...beforeSplit.before,
          ...inlineMatch.nodes,
          ...(needsTrailingSpace ? [{ type: 'text' as const, text: ' ' }] : []),
          ...afterSplit.after,
        ];
        const nextHtml = serializeInlineToHtml(nextNodes);
        const finalCaret = inlineMatch.caretAfterOffset + (needsTrailingSpace ? 1 : 0);
        el.innerHTML = nextHtml;
        setDomSelectionOffsets(el, finalCaret);
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const curAnchor = getAnchorElement();
          const markEl = curAnchor?.closest('code, strong, em, s, mark, a');
          if (markEl && el.contains(markEl) && markEl.nextSibling?.nodeType === Node.TEXT_NODE) {
            const r = document.createRange();
            r.setStart(markEl.nextSibling, needsTrailingSpace ? 1 : 0);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
          }
        }
        onSlashStateChange?.(null, null);
        onInlineMarkdownCommit(parseDomInline(el), finalCaret);
        return;
      }
    }

    // Stream live `/` query straight from caret (auto-closes on whitespace!)
    if (onSlashStateChange && offsets?.collapsed && !insideCode) {
      const slash = findSlashQueryBeforeCaret(rawText, caret);
      onSlashStateChange(slash, slash ? getCaretClientRect(el) : null);
    }

    onChange(parseDomInline(el), { breakGroup, caretOffset: caret });
  };

  const tryExitInlineElement = (el: HTMLElement, insertSpace: boolean): boolean => {
    const sel = window.getSelection();
    if (!sel || !sel.isCollapsed || sel.rangeCount === 0) return false;
    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE) return false;
    const textLen = node.textContent?.length ?? 0;
    if (range.startOffset < textLen) return false;

    let parent: HTMLElement | null = node.parentElement;
    if (!parent || parent === el) return false;
    if (!/^(CODE|STRONG|EM|U|S|MARK|A|SUP|SUB)$/.test(parent.tagName)) return false;

    // Walk up if nested marks end at the exact same edge
    let edge: Node = node;
    while (parent && parent !== el && /^(CODE|STRONG|EM|U|S|MARK|A|SUP|SUB)$/.test(parent.tagName)) {
      if (edge.nextSibling) return false;
      edge = parent;
      if (parent.parentElement && parent.parentElement !== el && /^(CODE|STRONG|EM|U|S|MARK|A|SUP|SUB)$/.test(parent.parentElement.tagName)) {
        parent = parent.parentElement;
      } else {
        break;
      }
    }
    if (!parent || !parent.parentNode) return false;

    if (insertSpace) {
      const sp = document.createTextNode(' ');
      parent.parentNode.insertBefore(sp, parent.nextSibling);
      const r = document.createRange();
      r.setStart(sp, 1);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      commitFromDom(true);
      return true;
    }

    if (!parent.nextSibling) {
      // ZWSP anchor prevents Chromium from pulling next keystroke back inside <code>!
      const anchor = document.createTextNode('\u200B');
      parent.parentNode.insertBefore(anchor, null);
      const r = document.createRange();
      r.setStart(anchor, 1);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      return true;
    }

    const r = document.createRange();
    r.setStartAfter(parent);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
    return true;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (readOnly || isComposingRef.current || e.nativeEvent.isComposing) return;
    const el = elRef.current;
    if (!el) return;

    const mod = e.ctrlKey || e.metaKey;

    // Progressive Ctrl+A: if block is empty or ALL text inside block is already selected, select ALL blocks!
    if (mod && !e.shiftKey && e.key.toLowerCase() === 'a' && onSelectAllBlock) {
      const offsets = getDomSelectionOffsets(el);
      const total = (el.textContent ?? '').replace(/\u200B/g, '').length;
      if (total === 0 || (offsets && offsets.start === 0 && offsets.end >= total)) {
        e.preventDefault();
        e.stopPropagation();
        onSelectAllBlock();
        return;
      }
    }

    // Inline SlashMenu owns navigation keys when open (focus stays right in the editor!)
    if (
      isSlashOpen &&
      onSlashKeyDown &&
      ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', 'Tab', 'Escape'].includes(e.key)
    ) {
      if (onSlashKeyDown(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }

    const offsets = getDomSelectionOffsets(el) ?? { start: 0, end: 0, collapsed: true };

    // Cleanly exit inline <code> when pressing Space at its closing edge
    if (e.key === ' ' && offsets.collapsed) {
      const anchorEl = getAnchorElement();
      if (anchorEl?.closest('code') && el.contains(anchorEl.closest('code')!) && tryExitInlineElement(el, true)) {
        e.preventDefault();
        return;
      }
    }

    // Tab / Shift+Tab inside lists or tables
    if (e.key === 'Tab' && onTab) {
      if (onTab(e.shiftKey, offsets.start)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }

    // Enter on fenced code line (` ```tsx `, ` ```typescript `, ` ```python `, ` ```mermaid `) -> convert!
    if (e.key === 'Enter' && !e.shiftKey && allowMarkdownRules && onMarkdownRule) {
      const rawLine = (el.textContent ?? '').replace(/\u200B/g, '').trim();
      const fenceMatch = rawLine.match(/^```([a-zA-Z0-9_+#-]*)$/);
      if (fenceMatch) {
        e.preventDefault();
        e.stopPropagation();
        onSlashStateChange?.(null, null);
        const lang = fenceMatch[1].toLowerCase();
        onMarkdownRule(
          lang === 'mermaid'
            ? { id: createNodeId('mmd'), type: 'mermaid', attrs: { code: '', theme: 'auto' } }
            : { id: createNodeId('cod'), type: 'code', attrs: { language: normalizeCodeLanguage(lang), code: '' } }
        );
        return;
      }
    }

    // Enter -> split inline content at caret & move focus to new block!
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      const current = parseDomInline(el);
      const { before } = splitInlineAtOffset(current, offsets.start);
      const { after } = splitInlineAtOffset(current, offsets.end);
      onSlashStateChange?.(null, null);
      onEnter({ before, after, caretOffset: offsets.start });
      return;
    }

    // Backspace at offset 0 -> merge with previous block / outdent list / unwrap!
    if (e.key === 'Backspace' && offsets.collapsed && offsets.start === 0) {
      e.preventDefault();
      e.stopPropagation();
      onSlashStateChange?.(null, null);
      onBackspaceAtStart(parseDomInline(el));
      return;
    }

    // Arrow navigation across blocks + inline mark exit
    if (e.key === 'ArrowRight' && offsets.collapsed) {
      if (tryExitInlineElement(el, false)) {
        e.preventDefault();
        return;
      }
      const total = (el.textContent ?? '').replace(/\u200B/g, '').length;
      if (offsets.end >= total && onArrowNavigate('right', offsets.end)) {
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'ArrowLeft' && offsets.collapsed && offsets.start === 0) {
      if (onArrowNavigate('left', 0)) {
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'ArrowUp' && offsets.collapsed && isCaretAtVisualTopLine(el)) {
      if (onArrowNavigate('up', offsets.start)) {
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'ArrowDown' && offsets.collapsed && isCaretAtVisualBottomLine(el)) {
      if (onArrowNavigate('down', offsets.end)) {
        e.preventDefault();
      }
      return;
    }

    if (e.key === ' ' || e.key === '.' || e.key === '!' || e.key === '?') {
      pendingBreakGroupRef.current = true;
    }
  };

  const TagName = tag as React.ElementType;

  return (
    <TagName
      ref={setRef}
      data-authorly-editable={blockId}
      className={`authorly-editable ${className}`.trim()}
      contentEditable={!readOnly}
      suppressContentEditableWarning
      data-placeholder={placeholder}
      data-empty={isEmpty ? 'true' : undefined}
      style={style}
      onFocus={onFocus}
      onInput={() => {
        const shouldBreak = pendingBreakGroupRef.current;
        pendingBreakGroupRef.current = false;
        commitFromDom(shouldBreak);
      }}
      onKeyDown={handleKeyDown}
      onCompositionStart={() => {
        isComposingRef.current = true;
      }}
      onCompositionEnd={() => {
        isComposingRef.current = false;
        commitFromDom(true);
      }}
    />
  );
};
