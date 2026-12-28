import {
  findBlockLocation,
  insertBlockAt,
  moveBlockTo,
  removeBlockById,
  structuredCloneSafe,
  updateBlockById,
} from '../model/traversal';
import { normalizeDocument, normalizeInlineNodes } from '../model/schema';
import type {
  AuthorlyDocument,
  BlockNode,
  DocumentMeta,
  InlineNode,
  Mark,
  NodeId,
} from '../model/types';

export type Operation =
  | { type: 'insertBlock'; parentId: NodeId | null; index: number; node: BlockNode }
  | { type: 'deleteBlock'; blockId: NodeId }
  | { type: 'moveBlock'; blockId: NodeId; parentId: NodeId | null; index: number }
  | { type: 'updateBlockAttrs'; blockId: NodeId; attrs: Record<string, unknown> }
  | { type: 'replaceBlock'; blockId: NodeId; node: BlockNode }
  | { type: 'replaceInline'; blockId: NodeId; content: InlineNode[] }
  | { type: 'insertInline'; blockId: NodeId; index: number; nodes: InlineNode[] }
  | { type: 'deleteInline'; blockId: NodeId; start: number; end: number }
  | { type: 'addMark'; blockId: NodeId; start: number; end: number; mark: Mark }
  | { type: 'removeMark'; blockId: NodeId; start: number; end: number; markType: Mark['type'] }
  | { type: 'setMeta'; meta: DocumentMeta }
  | { type: 'setFootnote'; key: string; blocks: BlockNode[] }
  | { type: 'deleteFootnote'; key: string };

export interface ApplyResult {
  doc: AuthorlyDocument;
  inverse: Operation | null;
}

/**
 * Splits an inline array at logical offset (text chars count 1 each; tokens count 1 each).
 */
function sliceInlineWithMarks(
  nodes: InlineNode[],
  start: number,
  end: number,
  transform: (node: InlineNode) => InlineNode
): InlineNode[] {
  const out: InlineNode[] = [];
  let cursor = 0;

  for (const node of nodes) {
    const len = node.type === 'text' ? node.text.length : 1;
    const nodeStart = cursor;
    const nodeEnd = cursor + len;
    cursor = nodeEnd;

    if (nodeEnd <= start || nodeStart >= end) {
      out.push(node);
      continue;
    }

    if (node.type !== 'text') {
      out.push(transform(node));
      continue;
    }

    const relStart = Math.max(0, start - nodeStart);
    const relEnd = Math.min(len, end - nodeStart);

    if (relStart > 0) {
      out.push({
        type: 'text',
        text: node.text.slice(0, relStart),
        ...(node.marks ? { marks: [...node.marks] } : {}),
      });
    }
    const middle: InlineNode = {
      type: 'text',
      text: node.text.slice(relStart, relEnd),
      ...(node.marks ? { marks: [...node.marks] } : {}),
    };
    out.push(transform(middle));
    if (relEnd < len) {
      out.push({
        type: 'text',
        text: node.text.slice(relEnd),
        ...(node.marks ? { marks: [...node.marks] } : {}),
      });
    }
  }

  return normalizeInlineNodes(out);
}

function addMarkToInline(nodes: InlineNode[], start: number, end: number, mark: Mark): InlineNode[] {
  if (end <= start) return nodes;
  return sliceInlineWithMarks(nodes, start, end, (node) => {
    if (node.type !== 'text') return node;
    const existing = (node.marks ?? []).filter((m) => m.type !== mark.type);
    return { ...node, marks: [...existing, structuredCloneSafe(mark)] };
  });
}

function removeMarkFromInline(
  nodes: InlineNode[],
  start: number,
  end: number,
  markType: Mark['type']
): InlineNode[] {
  if (end <= start) return nodes;
  return sliceInlineWithMarks(nodes, start, end, (node) => {
    if (node.type !== 'text' || !node.marks) return node;
    const remaining = node.marks.filter((m) => m.type !== markType);
    return remaining.length > 0 ? { ...node, marks: remaining } : { type: 'text', text: node.text };
  });
}

function spliceInline(
  nodes: InlineNode[],
  start: number,
  end: number,
  inserted: InlineNode[]
): InlineNode[] {
  const before: InlineNode[] = [];
  const after: InlineNode[] = [];
  let cursor = 0;

  for (const node of nodes) {
    const len = node.type === 'text' ? node.text.length : 1;
    const nodeStart = cursor;
    const nodeEnd = cursor + len;
    cursor = nodeEnd;

    if (nodeEnd <= start) {
      before.push(node);
    } else if (nodeStart >= end) {
      after.push(node);
    } else if (node.type === 'text') {
      const relStart = start - nodeStart;
      const relEnd = end - nodeStart;
      if (relStart > 0) {
        before.push({
          type: 'text',
          text: node.text.slice(0, relStart),
          ...(node.marks ? { marks: [...node.marks] } : {}),
        });
      }
      if (relEnd < len) {
        after.push({
          type: 'text',
          text: node.text.slice(relEnd),
          ...(node.marks ? { marks: [...node.marks] } : {}),
        });
      }
    }
  }

  return normalizeInlineNodes([...before, ...inserted, ...after]);
}

function inlineLength(nodes: InlineNode[]): number {
  let len = 0;
  for (const n of nodes) len += n.type === 'text' ? n.text.length : 1;
  return len;
}

/**
 * Pure, invertible CRDT-ready operation application.
 */
export function applyOperation(doc: AuthorlyDocument, op: Operation): ApplyResult {
  switch (op.type) {
    case 'insertBlock': {
      const nextBlocks = insertBlockAt(doc.blocks, op.parentId, op.index, structuredCloneSafe(op.node));
      return {
        doc: { ...doc, blocks: nextBlocks },
        inverse: { type: 'deleteBlock', blockId: op.node.id },
      };
    }

    case 'deleteBlock': {
      const { blocks: nextBlocks, removed, parentId, index } = removeBlockById(doc.blocks, op.blockId);
      if (!removed) return { doc, inverse: null };
      return {
        doc: { ...doc, blocks: nextBlocks },
        inverse: { type: 'insertBlock', parentId, index, node: removed },
      };
    }

    case 'moveBlock': {
      const loc = findBlockLocation(doc.blocks, op.blockId);
      if (!loc) return { doc, inverse: null };
      const nextBlocks = moveBlockTo(doc.blocks, op.blockId, op.parentId, op.index);
      if (nextBlocks === doc.blocks) return { doc, inverse: null };
      // Compensate for moveBlockTo's downward index shift when restoring an upward move!
      const inverseIndex =
        loc.parentId === op.parentId && loc.index > op.index ? loc.index + 1 : loc.index;
      return {
        doc: { ...doc, blocks: nextBlocks },
        inverse: {
          type: 'moveBlock',
          blockId: op.blockId,
          parentId: loc.parentId,
          index: inverseIndex,
        },
      };
    }

    case 'updateBlockAttrs': {
      const loc = findBlockLocation(doc.blocks, op.blockId);
      if (!loc) return { doc, inverse: null };
      const prevAttrs = structuredCloneSafe(loc.node.attrs);
      const nextAttrs = { ...loc.node.attrs, ...structuredCloneSafe(op.attrs) };
      for (const [k, v] of Object.entries(nextAttrs)) {
        if (v === undefined) delete nextAttrs[k];
      }
      const nextBlocks = updateBlockById(doc.blocks, op.blockId, (node) => ({
        ...node,
        attrs: nextAttrs,
      }));
      return {
        doc: { ...doc, blocks: nextBlocks },
        inverse: { type: 'replaceBlock', blockId: op.blockId, node: { ...loc.node, attrs: prevAttrs } },
      };
    }

    case 'replaceBlock': {
      const loc = findBlockLocation(doc.blocks, op.blockId);
      if (!loc) return { doc, inverse: null };
      const prevNode = structuredCloneSafe(loc.node);
      const replacement = structuredCloneSafe(op.node);
      const nextBlocks = updateBlockById(doc.blocks, op.blockId, () => replacement);
      return {
        doc: { ...doc, blocks: nextBlocks },
        inverse: { type: 'replaceBlock', blockId: replacement.id, node: prevNode },
      };
    }

    case 'replaceInline': {
      const loc = findBlockLocation(doc.blocks, op.blockId);
      if (!loc) return { doc, inverse: null };
      const prevContent = structuredCloneSafe(loc.node.content ?? []);
      const nextContent = normalizeInlineNodes(structuredCloneSafe(op.content));
      const nextBlocks = updateBlockById(doc.blocks, op.blockId, (node) => ({
        ...node,
        content: nextContent,
      }));
      return {
        doc: { ...doc, blocks: nextBlocks },
        inverse: { type: 'replaceInline', blockId: op.blockId, content: prevContent },
      };
    }

    case 'insertInline': {
      const loc = findBlockLocation(doc.blocks, op.blockId);
      if (!loc) return { doc, inverse: null };
      const prevContent = structuredCloneSafe(loc.node.content ?? []);
      const inserted = structuredCloneSafe(op.nodes);
      const nextContent = spliceInline(prevContent, op.index, op.index, inserted);
      const nextBlocks = updateBlockById(doc.blocks, op.blockId, (node) => ({
        ...node,
        content: nextContent,
      }));
      return {
        doc: { ...doc, blocks: nextBlocks },
        inverse: {
          type: 'deleteInline',
          blockId: op.blockId,
          start: op.index,
          end: op.index + inlineLength(inserted),
        },
      };
    }

    case 'deleteInline': {
      const loc = findBlockLocation(doc.blocks, op.blockId);
      if (!loc) return { doc, inverse: null };
      const prevContent = structuredCloneSafe(loc.node.content ?? []);
      const nextContent = spliceInline(prevContent, op.start, op.end, []);
      const nextBlocks = updateBlockById(doc.blocks, op.blockId, (node) => ({
        ...node,
        content: nextContent,
      }));
      return {
        doc: { ...doc, blocks: nextBlocks },
        inverse: { type: 'replaceInline', blockId: op.blockId, content: prevContent },
      };
    }

    case 'addMark': {
      const loc = findBlockLocation(doc.blocks, op.blockId);
      if (!loc) return { doc, inverse: null };
      const prevContent = structuredCloneSafe(loc.node.content ?? []);
      const nextContent = addMarkToInline(prevContent, op.start, op.end, op.mark);
      const nextBlocks = updateBlockById(doc.blocks, op.blockId, (node) => ({
        ...node,
        content: nextContent,
      }));
      return {
        doc: { ...doc, blocks: nextBlocks },
        inverse: { type: 'replaceInline', blockId: op.blockId, content: prevContent },
      };
    }

    case 'removeMark': {
      const loc = findBlockLocation(doc.blocks, op.blockId);
      if (!loc) return { doc, inverse: null };
      const prevContent = structuredCloneSafe(loc.node.content ?? []);
      const nextContent = removeMarkFromInline(prevContent, op.start, op.end, op.markType);
      const nextBlocks = updateBlockById(doc.blocks, op.blockId, (node) => ({
        ...node,
        content: nextContent,
      }));
      return {
        doc: { ...doc, blocks: nextBlocks },
        inverse: { type: 'replaceInline', blockId: op.blockId, content: prevContent },
      };
    }

    case 'setMeta': {
      const prevMeta = doc.meta ? structuredCloneSafe(doc.meta) : {};
      return {
        doc: { ...doc, meta: structuredCloneSafe(op.meta) },
        inverse: { type: 'setMeta', meta: prevMeta },
      };
    }

    case 'setFootnote': {
      const prevMap = { ...(doc.footnotes ?? {}) };
      const hadKey = Object.prototype.hasOwnProperty.call(prevMap, op.key);
      const prevBlocks = hadKey ? structuredCloneSafe(prevMap[op.key]) : null;
      const nextMap = { ...prevMap, [op.key]: structuredCloneSafe(op.blocks) };
      return {
        doc: { ...doc, footnotes: nextMap },
        inverse: prevBlocks
          ? { type: 'setFootnote', key: op.key, blocks: prevBlocks }
          : { type: 'deleteFootnote', key: op.key },
      };
    }

    case 'deleteFootnote': {
      const prevMap = { ...(doc.footnotes ?? {}) };
      if (!Object.prototype.hasOwnProperty.call(prevMap, op.key)) {
        return { doc, inverse: null };
      }
      const removed = structuredCloneSafe(prevMap[op.key]);
      delete prevMap[op.key];
      return {
        doc: {
          ...doc,
          footnotes: Object.keys(prevMap).length > 0 ? prevMap : undefined,
        },
        inverse: { type: 'setFootnote', key: op.key, blocks: removed },
      };
    }
  }
}

export function applyOperations(
  doc: AuthorlyDocument,
  ops: Operation[]
): { doc: AuthorlyDocument; inverseOps: Operation[] } {
  let current = doc;
  const inverseOps: Operation[] = [];

  for (const op of ops) {
    const result = applyOperation(current, op);
    current = result.doc;
    if (result.inverse) {
      inverseOps.unshift(result.inverse);
    }
  }

  return {
    doc: normalizeDocument(current),
    inverseOps,
  };
}
