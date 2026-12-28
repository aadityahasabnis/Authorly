import { createNodeId } from '../model/ids';
import { createParagraph } from '../model/schema';
import type { BlockNode, ListType, NodeId } from '../model/types';

export function createListBlock(listType: ListType, itemTexts: string[] = [''], start?: number): BlockNode {
  return {
    id: createNodeId('lst'),
    type: 'list',
    attrs: {
      listType,
      ...(listType === 'ordered' && start && start !== 1 ? { start } : {}),
    },
    children: itemTexts.map((txt) => ({
      id: createNodeId('li'),
      type: 'listItem',
      attrs: listType === 'check' ? { checked: false } : {},
      children: [createParagraph(txt)],
    })),
  };
}

export function toggleChecklistItemNode(list: BlockNode, itemId: NodeId): BlockNode {
  const walk = (items: BlockNode[]): BlockNode[] =>
    items.map((item) => {
      if (item.id === itemId && item.type === 'listItem') {
        return { ...item, attrs: { ...item.attrs, checked: !item.attrs.checked } };
      }
      if (item.children) {
        return { ...item, children: walk(item.children) };
      }
      return item;
    });
  return { ...list, children: walk(list.children ?? []) };
}

export function getChecklistProgress(list: BlockNode): { completed: number; total: number } {
  let completed = 0;
  let total = 0;
  const walk = (node: BlockNode) => {
    if (node.type === 'list' && node.attrs.listType === 'check') {
      for (const item of node.children ?? []) {
        if (item.type === 'listItem') {
          total += 1;
          if (item.attrs.checked) completed += 1;
        }
        if (item.children) item.children.forEach(walk);
      }
    }
  };
  walk(list);
  return { completed, total };
}

export function moveCompletedChecklistItemsDown(list: BlockNode): BlockNode {
  if (list.attrs.listType !== 'check') return list;
  const items = list.children ?? [];
  const open = items.filter((it) => !it.attrs.checked);
  const done = items.filter((it) => Boolean(it.attrs.checked));
  return { ...list, children: [...open, ...done] };
}

/**
 * Lossless indent: nests `itemId` inside its immediately preceding sibling `listItem`,
 * preserving any deeply nested sublists inside `itemId` (NEVER flattens!).
 */
export function indentListItemInList(list: BlockNode, itemId: NodeId): BlockNode {
  const items = [...(list.children ?? [])];
  const idx = items.findIndex((it) => it.id === itemId);
  if (idx <= 0) return list;

  const target = items[idx];
  const prevSibling = items[idx - 1];
  const prevChildren = [...(prevSibling.children ?? [])];
  const lastChild = prevChildren[prevChildren.length - 1];

  let nextPrevChildren: BlockNode[];
  if (lastChild && lastChild.type === 'list') {
    nextPrevChildren = [
      ...prevChildren.slice(0, -1),
      { ...lastChild, children: [...(lastChild.children ?? []), target] },
    ];
  } else {
    const nestedList: BlockNode = {
      id: createNodeId('lst'),
      type: 'list',
      attrs: { listType: list.attrs.listType },
      children: [target],
    };
    nextPrevChildren = [...prevChildren, nestedList];
  }

  items[idx - 1] = { ...prevSibling, children: nextPrevChildren };
  items.splice(idx, 1);
  return { ...list, children: items };
}

/**
 * Lossless outdent: lifts a nested `listItem` up one level AND keeps subsequent siblings
 * attached as a nested sublist inside the outdented item.
 */
export function outdentListItemInList(list: BlockNode, itemId: NodeId): BlockNode {
  const items = [...(list.children ?? [])];
  let changed = false;
  const out: BlockNode[] = [];

  for (const item of items) {
    const children = item.children ?? [];
    const subIdx = children.findIndex(
      (c) => c.type === 'list' && (c.children ?? []).some((li) => li.id === itemId)
    );
    if (subIdx === -1) {
      out.push({
        ...item,
        children: children.map((c) => (c.type === 'list' ? outdentListItemInList(c, itemId) : c)),
      });
      continue;
    }

    changed = true;
    const subList = children[subIdx];
    const subItems = [...(subList.children ?? [])];
    const targetIdx = subItems.findIndex((li) => li.id === itemId);
    const before = subItems.slice(0, targetIdx);
    const lifted = subItems[targetIdx];
    const after = subItems.slice(targetIdx + 1);

    const nextParentChildren = [...children];
    if (before.length > 0) {
      nextParentChildren[subIdx] = { ...subList, children: before };
    } else {
      nextParentChildren.splice(subIdx, 1);
    }

    let nextLifted = lifted;
    if (after.length > 0) {
      const trailingList: BlockNode = {
        id: createNodeId('lst'),
        type: 'list',
        attrs: { listType: subList.attrs.listType },
        children: after,
      };
      nextLifted = { ...lifted, children: [...(lifted.children ?? []), trailingList] };
    }

    out.push({ ...item, children: nextParentChildren });
    out.push(nextLifted);
  }

  return changed ? { ...list, children: out } : list;
}
