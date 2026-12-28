import { createNodeId } from './ids';
import type {
  AuthorlyDocument,
  BlockNode,
  BlockValidationError,
  BuiltInBlockType,
  HeadingLevel,
  InlineNode,
  InlineTokenNode,
  Mark,
  TextNode,
} from './types';

export const MAX_NESTING_DEPTH = 5;

export const CONTAINER_BLOCK_TYPES = new Set<string>([
  'callout',
  'accordion',
  'toggleHeading',
  'quote',
  'list',
  'listItem',
  'table',
  'tableRow',
  'tableCell',
  'columns',
  'column',
  'footnoteItem',
]);

export const INTERNAL_BLOCK_TYPES = new Set<string>([
  'listItem',
  'tableRow',
  'tableCell',
  'column',
  'footnoteItem',
]);

export const VOID_BLOCK_TYPES = new Set<string>([
  'divider',
  'image',
  'video',
  'linkPreview',
  'excalidraw',
  'code',
  'math',
  'mermaid',
]);

export const INLINE_TOKEN_TYPES = new Set<string>([
  'hardBreak',
  'inlineMath',
  'footnoteRef',
  'date',
  'time',
  'hashtag',
  'mention',
  'emoji',
]);

export const ALLOWED_MARK_TYPES = new Set<string>([
  'bold',
  'italic',
  'underline',
  'strikethrough',
  'code',
  'sup',
  'sub',
  'link',
  'highlight',
  'textColor',
  'fontFamily',
  'fontSize',
  'comment',
  'suggestion',
]);

export function isContainerBlockType(type: string): boolean {
  return CONTAINER_BLOCK_TYPES.has(type);
}

export function isInternalBlockType(type: string): boolean {
  return INTERNAL_BLOCK_TYPES.has(type);
}

export function isVoidBlockType(type: string): boolean {
  return VOID_BLOCK_TYPES.has(type);
}

export function isTextNode(node: InlineNode): node is TextNode {
  return node.type === 'text';
}

export function isInlineTokenNode(node: InlineNode): node is InlineTokenNode {
  return INLINE_TOKEN_TYPES.has(node.type);
}

export function clampHeadingLevel(value: unknown, fallback: HeadingLevel = 2): HeadingLevel {
  const num = Number(value);
  if (Number.isInteger(num) && num >= 1 && num <= 6) {
    return num as HeadingLevel;
  }
  return fallback;
}

export function textNode(text: string, marks?: Mark[]): TextNode {
  return marks && marks.length > 0 ? { type: 'text', text, marks: [...marks] } : { type: 'text', text };
}

export function createParagraph(text = '', id?: string): BlockNode<'paragraph', { align?: 'left' | 'center' | 'right' | 'justify'; variant?: 'default' | 'lead' | 'dropcap'; tint?: string }> {
  return {
    id: id ?? createNodeId('p'),
    type: 'paragraph',
    attrs: {},
    content: text.length > 0 ? [textNode(text)] : [],
  };
}

export function createEmptyDocument(): AuthorlyDocument {
  return {
    schemaVersion: 2,
    blocks: [createParagraph()],
  };
}

export function createBlockNode<T extends BuiltInBlockType | string>(
  type: T,
  attrs: Record<string, unknown> = {},
  init?: { content?: InlineNode[]; children?: BlockNode[]; id?: string }
): BlockNode<T, Record<string, unknown>> {
  const node: BlockNode<T, Record<string, unknown>> = {
    id: init?.id ?? createNodeId(type.slice(0, 3)),
    type,
    attrs: { ...attrs },
  };
  if (init?.content !== undefined) {
    node.content = init.content;
  }
  if (init?.children !== undefined) {
    node.children = init.children;
  }
  return node;
}

/**
 * Merges adjacent identical text nodes and removes empty text nodes.
 */
export function normalizeInlineNodes(nodes: InlineNode[]): InlineNode[] {
  const out: InlineNode[] = [];
  for (const node of nodes) {
    if (node.type === 'text') {
      if (node.text.length === 0) continue;
      const prev = out[out.length - 1];
      if (prev && prev.type === 'text' && marksEqual(prev.marks, node.marks)) {
        out[out.length - 1] = {
          ...prev,
          text: prev.text + node.text,
        };
      } else {
        out.push(node.marks && node.marks.length > 0 ? { type: 'text', text: node.text, marks: node.marks } : { type: 'text', text: node.text });
      }
    } else {
      out.push(node);
    }
  }
  return out;
}

export function marksEqual(a?: Mark[], b?: Mark[]): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i += 1) {
    if (JSON.stringify(listA[i]) !== JSON.stringify(listB[i])) return false;
  }
  return true;
}

export function canNestChild(parentType: string, childType: string): boolean {
  switch (parentType) {
    case 'list':
      return childType === 'listItem';
    case 'table':
      return childType === 'tableRow';
    case 'tableRow':
      return childType === 'tableCell';
    case 'columns':
      return childType === 'column';
    case 'callout':
    case 'accordion':
    case 'toggleHeading':
    case 'quote':
    case 'listItem':
    case 'tableCell':
    case 'column':
    case 'footnoteItem':
      return !INTERNAL_BLOCK_TYPES.has(childType) || childType === 'list';
    default:
      return false;
  }
}

export function validateBlockNode(
  node: BlockNode,
  path: string,
  depth: number,
  maxDepth = MAX_NESTING_DEPTH
): BlockValidationError[] {
  const errors: BlockValidationError[] = [];
  if (depth > maxDepth) {
    errors.push({ path, message: `Exceeded maximum nesting depth (${maxDepth}).` });
    return errors;
  }
  if (!node || typeof node !== 'object') {
    errors.push({ path, message: 'Block node must be an object.' });
    return errors;
  }
  if (typeof node.id !== 'string' || node.id.trim().length === 0) {
    errors.push({ path, message: 'Block node must have a non-empty string id.' });
  }
  if (typeof node.type !== 'string' || node.type.trim().length === 0) {
    errors.push({ path, message: 'Block node must have a non-empty string type.' });
  }
  if (!node.attrs || typeof node.attrs !== 'object' || Array.isArray(node.attrs)) {
    errors.push({ path, message: 'Block node attrs must be a plain object.' });
  }
  if (node.content !== undefined) {
    if (!Array.isArray(node.content)) {
      errors.push({ path: `${path}.content`, message: 'content must be an array.' });
    } else {
      node.content.forEach((inline, i) => {
        if (!inline || typeof inline !== 'object' || typeof inline.type !== 'string') {
          errors.push({ path: `${path}.content[${i}]`, message: 'Invalid inline node.' });
        } else if (inline.type === 'text') {
          if (typeof inline.text !== 'string') {
            errors.push({ path: `${path}.content[${i}].text`, message: 'Text node text must be a string.' });
          }
          if (inline.marks) {
            for (const m of inline.marks) {
              if (!ALLOWED_MARK_TYPES.has(m.type)) {
                errors.push({ path: `${path}.content[${i}].marks`, message: `Unknown mark type "${m.type}".` });
              }
            }
          }
        }
      });
    }
  }
  if (node.children !== undefined) {
    if (!Array.isArray(node.children)) {
      errors.push({ path: `${path}.children`, message: 'children must be an array.' });
    } else {
      node.children.forEach((child, i) => {
        const nextDepth = node.type === 'listItem' || node.type === 'tableRow' || node.type === 'tableCell' ? depth : depth + 1;
        errors.push(...validateBlockNode(child, `${path}.children[${i}]`, nextDepth, maxDepth));
      });
    }
  }
  return errors;
}

export function validateDocument(doc: AuthorlyDocument, maxDepth = MAX_NESTING_DEPTH): BlockValidationError[] {
  const errors: BlockValidationError[] = [];
  if (!doc || typeof doc !== 'object') {
    return [{ path: '$', message: 'Document must be an object.' }];
  }
  if (doc.schemaVersion !== 2) {
    errors.push({ path: '$.schemaVersion', message: `Expected schemaVersion 2, received ${String(doc.schemaVersion)}.` });
  }
  if (!Array.isArray(doc.blocks)) {
    errors.push({ path: '$.blocks', message: 'Document blocks must be an array.' });
    return errors;
  }
  doc.blocks.forEach((block, i) => {
    if (isInternalBlockType(block.type)) {
      errors.push({ path: `$.blocks[${i}]`, message: `Internal block type "${block.type}" cannot sit at root.` });
    }
    errors.push(...validateBlockNode(block, `$.blocks[${i}]`, 0, maxDepth));
  });
  if (doc.footnotes) {
    Object.entries(doc.footnotes).forEach(([key, blocks]) => {
      blocks.forEach((b, i) => {
        errors.push(...validateBlockNode(b, `$.footnotes.${key}[${i}]`, 1, maxDepth));
      });
    });
  }
  return errors;
}

/**
 * Ensures root document is never completely empty and normalizes all inline node arrays.
 */
export function normalizeDocument(doc: AuthorlyDocument): AuthorlyDocument {
  const seenIds = new Set<string>();
  const dedupe = (node: BlockNode): BlockNode => {
    const id = seenIds.has(node.id) || !node.id ? createNodeId(node.type.slice(0, 3)) : node.id;
    seenIds.add(id);
    return {
      ...node,
      id,
      attrs: node.attrs && typeof node.attrs === 'object' ? { ...node.attrs } : {},
      ...(node.content ? { content: normalizeInlineNodes(node.content) } : {}),
      ...(node.children ? { children: node.children.map(dedupe) } : {}),
    };
  };

  const blocks = doc.blocks.length > 0 ? doc.blocks.map(dedupe) : [createParagraph()];
  const footnotes = doc.footnotes
    ? Object.fromEntries(Object.entries(doc.footnotes).map(([k, list]) => [k, list.map(dedupe)]))
    : undefined;

  return {
    schemaVersion: 2,
    ...(doc.meta ? { meta: { ...doc.meta } } : {}),
    blocks,
    ...(footnotes && Object.keys(footnotes).length > 0 ? { footnotes } : {}),
  };
}
