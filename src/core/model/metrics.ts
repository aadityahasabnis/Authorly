import type { AuthorlyDocument, BlockNode, DocumentMetrics, InlineNode } from './types';

export function getInlinePlainText(nodes?: InlineNode[]): string {
  if (!nodes || nodes.length === 0) return '';
  let out = '';
  for (const node of nodes) {
    switch (node.type) {
      case 'text':
        out += node.text;
        break;
      case 'hardBreak':
        out += '\n';
        break;
      case 'hashtag':
        out += `#${node.attrs.tag}`;
        break;
      case 'mention':
        out += `@${node.attrs.label}`;
        break;
      case 'emoji':
        out += node.attrs.char;
        break;
      case 'date':
        out += node.attrs.iso;
        break;
      case 'time':
        out += `${node.attrs.hour}:${String(node.attrs.minute).padStart(2, '0')} ${node.attrs.period}`;
        break;
      case 'inlineMath':
        out += node.attrs.latex;
        break;
      case 'footnoteRef':
        out += `[${node.attrs.label ?? node.attrs.id}]`;
        break;
    }
  }
  return out;
}

export function getBlockPlainText(node: BlockNode): string {
  const parts: string[] = [];

  if (node.type === 'code' && typeof node.attrs.code === 'string') {
    parts.push(node.attrs.code);
  } else if (node.type === 'math' && typeof node.attrs.latex === 'string') {
    parts.push(node.attrs.latex);
  } else if (node.type === 'mermaid' && typeof node.attrs.code === 'string') {
    parts.push(node.attrs.code);
  } else if (node.type === 'divider') {
    if (typeof node.attrs.label === 'string' && node.attrs.label.trim()) {
      parts.push(node.attrs.label.trim());
    }
  } else if (node.type === 'image' || node.type === 'video' || node.type === 'excalidraw') {
    if (typeof node.attrs.caption === 'string' && node.attrs.caption.trim()) {
      parts.push(node.attrs.caption.trim());
    }
  } else if (node.type === 'linkPreview') {
    if (typeof node.attrs.title === 'string' && node.attrs.title.trim()) {
      parts.push(node.attrs.title.trim());
    }
    if (typeof node.attrs.description === 'string' && node.attrs.description.trim()) {
      parts.push(node.attrs.description.trim());
    }
  } else {
    if (
      (node.type === 'accordion' || node.type === 'toggleHeading' || node.type === 'callout') &&
      typeof node.attrs.title === 'string' &&
      node.attrs.title.trim()
    ) {
      parts.push(node.attrs.title.trim());
    }
    if (node.type === 'quote' && typeof node.attrs.citation === 'string' && node.attrs.citation.trim()) {
      parts.push(node.attrs.citation.trim());
    }
    if (node.type === 'table' && typeof node.attrs.caption === 'string' && node.attrs.caption.trim()) {
      parts.push(node.attrs.caption.trim());
    }
    if (node.content && node.content.length > 0) {
      const inlineText = getInlinePlainText(node.content);
      if (inlineText.length > 0) parts.push(inlineText);
    }
    if (node.children && node.children.length > 0) {
      for (const child of node.children) {
        const childText = getBlockPlainText(child);
        if (childText.length > 0) parts.push(childText);
      }
    }
  }

  return parts.join('\n');
}

/**
 * Pure model-level metrics — NEVER counts placeholders, <option> labels, buttons, or editor chrome.
 * Empty document always returns `words: 0, chars: 0`.
 */
export function getDocumentMetrics(doc: AuthorlyDocument, wordsPerMinute = 200): DocumentMetrics {
  const chunks: string[] = [];
  for (const block of doc.blocks) {
    const text = getBlockPlainText(block);
    if (text.length > 0) chunks.push(text);
  }
  if (doc.footnotes) {
    for (const blocks of Object.values(doc.footnotes)) {
      for (const block of blocks) {
        const text = getBlockPlainText(block);
        if (text.length > 0) chunks.push(text);
      }
    }
  }

  const combined = chunks.join('\n').trim();
  if (combined.length === 0) {
    return {
      words: 0,
      chars: 0,
      charsNoSpaces: 0,
      sentences: 0,
      blocks: doc.blocks.length,
      readingTimeMinutes: 0,
    };
  }

  const words = combined.split(/\s+/u).filter(Boolean).length;
  const chars = combined.length;
  const charsNoSpaces = combined.replace(/\s+/gu, '').length;
  const sentences = combined
    .split(/[.!?]+(?:\s+|$)/u)
    .map((s) => s.trim())
    .filter(Boolean).length;
  const wpm = wordsPerMinute > 0 ? wordsPerMinute : 200;
  const readingTimeMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / wpm));

  return {
    words,
    chars,
    charsNoSpaces,
    sentences,
    blocks: doc.blocks.length,
    readingTimeMinutes,
  };
}

/**
 * Length in logical cursor units of an inline node array (tokens count as length 1).
 */
export function getInlineLength(nodes?: InlineNode[]): number {
  if (!nodes) return 0;
  let len = 0;
  for (const node of nodes) {
    len += node.type === 'text' ? node.text.length : 1;
  }
  return len;
}
