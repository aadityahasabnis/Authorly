import type { BlockNode, CalloutType } from '../core/model/types';
import { createNodeId } from '../core/model/ids';
import { normalizeCodeLanguage } from '../syntax/languages';

export interface MarkdownShortcutMatch {
  block: BlockNode;
}

const CALLOUT_SHORTCUTS: Record<string, CalloutType> = {
  INFO: 'info',
  NOTE: 'note',
  TIP: 'tip',
  SUCCESS: 'success',
  WARNING: 'warning',
  ERROR: 'error',
  CAUTION: 'error',
};

/**
 * Complete declarative Markdown live input rules (fixes missing H4-H6, `[ ]`, `[x]`, ` ``` `, `---`, `+ `, `> [!TYPE]`).
 * Never runs while `isComposing === true` (IME safe!).
 */
export function matchMarkdownInputRule(lineText: string): MarkdownShortcutMatch | null {
  // Headings H1–H6
  const h = lineText.match(/^(#{1,6})\s$/);
  if (h) {
    return {
      block: {
        id: createNodeId('h'),
        type: 'heading',
        attrs: { level: h[1].length },
        content: [],
      },
    };
  }

  // Callout shortcut > [!INFO]
  const c = lineText.match(/^>\s*\[!([A-Za-z]+)\]\s?$/);
  if (c) {
    const calloutType = CALLOUT_SHORTCUTS[c[1].toUpperCase()] ?? 'info';
    return {
      block: {
        id: createNodeId('clt'),
        type: 'callout',
        attrs: { calloutType },
        children: [{ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: [] }],
      },
    };
  }

  // Quote
  if (/^>\s$/.test(lineText)) {
    return {
      block: {
        id: createNodeId('qt'),
        type: 'quote',
        attrs: {},
        children: [{ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: [] }],
      },
    };
  }

  // Checklist [ ] or [x]
  const chk = lineText.match(/^(?:[-*+]\s)?\[([ xX])\]\s$/);
  if (chk) {
    return {
      block: {
        id: createNodeId('lst'),
        type: 'list',
        attrs: { listType: 'check' },
        children: [
          {
            id: createNodeId('li'),
            type: 'listItem',
            attrs: { checked: chk[1].toLowerCase() === 'x' },
            children: [{ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: [] }],
          },
        ],
      },
    };
  }

  // Bullet list (-, *, +)
  if (/^[-*+]\s$/.test(lineText)) {
    return {
      block: {
        id: createNodeId('lst'),
        type: 'list',
        attrs: { listType: 'bullet' },
        children: [
          {
            id: createNodeId('li'),
            type: 'listItem',
            attrs: {},
            children: [{ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: [] }],
          },
        ],
      },
    };
  }

  // Ordered list (e.g., 1. or 5.)
  const ol = lineText.match(/^(\d+)\.\s$/);
  if (ol) {
    const start = Math.max(1, Number(ol[1]));
    return {
      block: {
        id: createNodeId('lst'),
        type: 'list',
        attrs: { listType: 'ordered', ...(start !== 1 ? { start } : {}) },
        children: [
          {
            id: createNodeId('li'),
            type: 'listItem',
            attrs: {},
            children: [{ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: [] }],
          },
        ],
      },
    };
  }

  // Fenced code block: trigger ONLY on trailing space (so ```tsx / ```python work!) or Enter helper
  const fence = lineText.match(/^```([a-zA-Z0-9_+#-]*)\s$/);
  if (fence) {
    const lang = fence[1].toLowerCase();
    if (lang === 'mermaid') {
      return {
        block: { id: createNodeId('mmd'), type: 'mermaid', attrs: { code: '', theme: 'auto' } },
      };
    }
    return {
      block: {
        id: createNodeId('cod'),
        type: 'code',
        attrs: { language: normalizeCodeLanguage(lang), code: '' },
      },
    };
  }

  // Divider --- / *** / ___
  if (/^(?:---|\*\*\*|___)$/.test(lineText.trim())) {
    return {
      block: {
        id: createNodeId('hr'),
        type: 'divider',
        attrs: { style: 'solid' },
      },
    };
  }

  // Math $$
  if (lineText.trim() === '$$') {
    return {
      block: {
        id: createNodeId('mth'),
        type: 'math',
        attrs: { latex: '' },
      },
    };
  }

  return null;
}
