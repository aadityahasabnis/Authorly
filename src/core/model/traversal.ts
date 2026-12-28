import { createNodeId } from './ids';
import type { AuthorlyDocument, BlockNode, NodeId } from './types';

export interface BlockLocation {
  node: BlockNode;
  parentId: NodeId | null;
  index: number;
  depth: number;
  /** Ancestor IDs from root down to parentId. */
  ancestors: NodeId[];
}

export function walkBlocks(
  blocks: BlockNode[],
  visitor: (loc: BlockLocation) => boolean | void,
  parentId: NodeId | null = null,
  depth = 0,
  ancestors: NodeId[] = []
): void {
  for (let i = 0; i < blocks.length; i += 1) {
    const node = blocks[i];
    const stop = visitor({ node, parentId, index: i, depth, ancestors });
    if (stop === true) return;
    if (node.children && node.children.length > 0) {
      walkBlocks(node.children, visitor, node.id, depth + 1, [...ancestors, node.id]);
    }
  }
}

export function findBlockLocation(blocks: BlockNode[], targetId: NodeId): BlockLocation | null {
  let found: BlockLocation | null = null;
  walkBlocks(blocks, (loc) => {
    if (loc.node.id === targetId) {
      found = loc;
      return true;
    }
    return false;
  });
  return found;
}

export function findBlockById(blocks: BlockNode[], targetId: NodeId): BlockNode | null {
  return findBlockLocation(blocks, targetId)?.node ?? null;
}

/**
 * Immutable structural-sharing update on a single block anywhere in the tree.
 */
export function updateBlockById(
  blocks: BlockNode[],
  targetId: NodeId,
  updater: (node: BlockNode) => BlockNode
): BlockNode[] {
  let changed = false;
  const next = blocks.map((node) => {
    if (node.id === targetId) {
      const updated = updater(node);
      if (updated !== node) changed = true;
      return updated;
    }
    if (node.children && node.children.length > 0) {
      const nextChildren = updateBlockById(node.children, targetId, updater);
      if (nextChildren !== node.children) {
        changed = true;
        return { ...node, children: nextChildren };
      }
    }
    return node;
  });
  return changed ? next : blocks;
}

/**
 * Inserts `node` under `parentId` (`null` = root) at `index` (clamped).
 */
export function insertBlockAt(
  blocks: BlockNode[],
  parentId: NodeId | null,
  index: number,
  node: BlockNode
): BlockNode[] {
  if (parentId === null) {
    const safeIndex = Math.max(0, Math.min(index, blocks.length));
    return [...blocks.slice(0, safeIndex), node, ...blocks.slice(safeIndex)];
  }
  return updateBlockById(blocks, parentId, (parent) => {
    const children = parent.children ? [...parent.children] : [];
    const safeIndex = Math.max(0, Math.min(index, children.length));
    children.splice(safeIndex, 0, node);
    return { ...parent, children };
  });
}

/**
 * Removes block by ID and returns `{ blocks, removed, parentId, index }`.
 */
export function removeBlockById(
  blocks: BlockNode[],
  targetId: NodeId
): { blocks: BlockNode[]; removed: BlockNode | null; parentId: NodeId | null; index: number } {
  const loc = findBlockLocation(blocks, targetId);
  if (!loc) return { blocks, removed: null, parentId: null, index: -1 };

  if (loc.parentId === null) {
    const next = [...blocks.slice(0, loc.index), ...blocks.slice(loc.index + 1)];
    return { blocks: next, removed: loc.node, parentId: null, index: loc.index };
  }

  const next = updateBlockById(blocks, loc.parentId, (parent) => {
    const children = parent.children ?? [];
    return {
      ...parent,
      children: [...children.slice(0, loc.index), ...children.slice(loc.index + 1)],
    };
  });
  return { blocks: next, removed: loc.node, parentId: loc.parentId, index: loc.index };
}

/**
 * Moves a block safely across root or container parents, guarding against ancestor cycles.
 */
export function moveBlockTo(
  blocks: BlockNode[],
  blockId: NodeId,
  newParentId: NodeId | null,
  newIndex: number
): BlockNode[] {
  const loc = findBlockLocation(blocks, blockId);
  if (!loc) return blocks;

  if (newParentId !== null) {
    if (newParentId === blockId) return blocks;
    const targetLoc = findBlockLocation(blocks, newParentId);
    if (!targetLoc || targetLoc.ancestors.includes(blockId)) return blocks;
  }

  const { blocks: without } = removeBlockById(blocks, blockId);
  let adjustedIndex = newIndex;
  if (loc.parentId === newParentId && loc.index < newIndex) {
    adjustedIndex = Math.max(0, newIndex - 1);
  }
  return insertBlockAt(without, newParentId, adjustedIndex, loc.node);
}

/**
 * Deep-clones a block subtree with brand new CRDT-stable node IDs.
 */
export function cloneBlockWithNewIds(node: BlockNode): BlockNode {
  return {
    ...node,
    id: createNodeId(node.type.slice(0, 3)),
    attrs: structuredCloneSafe(node.attrs),
    ...(node.content ? { content: structuredCloneSafe(node.content) } : {}),
    ...(node.children ? { children: node.children.map(cloneBlockWithNewIds) } : {}),
  };
}

export function structuredCloneSafe<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

export function flattenRootAndNestedBlocks(doc: AuthorlyDocument): BlockNode[] {
  const out: BlockNode[] = [];
  walkBlocks(doc.blocks, (loc) => {
    out.push(loc.node);
  });
  return out;
}
