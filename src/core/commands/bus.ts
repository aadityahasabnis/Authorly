import { createNodeId } from '../model/ids';
import { createParagraph, normalizeInlineNodes } from '../model/schema';
import { cloneBlockWithNewIds, findBlockLocation } from '../model/traversal';
import type {
  BlockNode,
  CalloutType,
  DividerStyle,
  HeadingLevel,
  ImageAlign,
  InlineNode,
  ListType,
  Mark,
  NodeId,
  TextAlign,
  TextCaseMode,
} from '../model/types';
import type { AuthorlyStore } from '../state/store';
import type { Operation } from '../state/operations';
import { createListBlock, toggleChecklistItemNode, indentListItemInList, outdentListItemInList, moveCompletedChecklistItemsDown } from './list-ops';
import { createTableBlock, addTableRow, deleteTableRow, addTableColumn, deleteTableColumn, toggleTableHeaderRow, setTableCellAttrs } from './table-ops';
import { normalizeCodeLanguage } from '../../syntax/languages';

export type AuthorlyCommandName =
  | 'undo'
  | 'redo'
  | 'insertBlock'
  | 'deleteBlock'
  | 'duplicateBlock'
  | 'moveBlockUp'
  | 'moveBlockDown'
  | 'transformBlock'
  | 'setAlignment'
  | 'toggleMark'
  | 'setMark'
  | 'removeMark'
  | 'clearFormatting'
  | 'insertLink'
  | 'removeLink'
  | 'insertInlineToken'
  | 'transformTextCase'
  | 'toggleChecklistItem'
  | 'indentListItem'
  | 'outdentListItem'
  | 'moveCompletedDown'
  | 'setCodeLanguage'
  | 'updateCodeAttrs'
  | 'setCalloutType'
  | 'toggleAccordion'
  | 'toggleHeadingOpen'
  | 'setDividerStyle'
  | 'setQuoteCitation'
  | 'tableAddRow'
  | 'tableDeleteRow'
  | 'tableAddColumn'
  | 'tableDeleteColumn'
  | 'tableToggleHeader'
  | 'tableSetCellAttrs';

export interface CommandContext {
  store: AuthorlyStore;
}

/**
 * Resolves the canonical block node that should own horizontal alignment when the user
 * triggers an alignment action from inside `blockId`:
 * - Inside a `listItem`, the `listItem` owns alignment so the bullet/number/checkbox moves WITH text.
 * - Inside a `tableCell`, the `tableCell` owns alignment so Editor, Renderer, HTML & Markdown match.
 * - Inside a single-paragraph `quote`, the `quote` owns alignment so body & citation move together.
 */
export function resolveAlignmentTargetId(blocks: BlockNode[], blockId: NodeId): NodeId {
  const loc = findBlockLocation(blocks, blockId);
  if (!loc) return blockId;
  if (loc.node.type === 'paragraph' && loc.parentId) {
    const parentLoc = findBlockLocation(blocks, loc.parentId);
    if (parentLoc?.node.type === 'listItem') return parentLoc.node.id;
    if (parentLoc?.node.type === 'tableCell') return parentLoc.node.id;
    if (parentLoc?.node.type === 'quote' && (parentLoc.node.children?.length ?? 0) === 1) {
      return parentLoc.node.id;
    }
  }
  return blockId;
}

/**
 * Returns the effective horizontal alignment for `blockId`, walking up container ancestors
 * (`listItem` -> `list`, `tableCell`, `quote`, `callout`, `accordion`, `toggleHeading`).
 */
export function getEffectiveBlockAlign(blocks: BlockNode[], blockId: NodeId): TextAlign {
  const valid = new Set<string>(['left', 'center', 'right', 'justify']);
  const targetId = resolveAlignmentTargetId(blocks, blockId);
  const loc = findBlockLocation(blocks, targetId);
  if (!loc) return 'left';
  const direct = loc.node.attrs.align;
  if (typeof direct === 'string' && valid.has(direct)) return direct as TextAlign;
  for (let i = loc.ancestors.length - 1; i >= 0; i -= 1) {
    const anc = findBlockLocation(blocks, loc.ancestors[i]);
    if (!anc) continue;
    if (!['listItem', 'list', 'tableCell', 'quote', 'callout', 'accordion', 'toggleHeading'].includes(anc.node.type)) {
      continue;
    }
    const val = anc.node.attrs.align;
    if (typeof val === 'string' && valid.has(val)) return val as TextAlign;
  }
  return 'left';
}

export function createColumnsBlock(count: 2 | 3 | 4 = 2): BlockNode {
  const width = Math.round((100 / count) * 100) / 100;
  return {
    id: createNodeId('cls'),
    type: 'columns',
    attrs: { count, gap: 'md', stackOnMobile: true },
    children: Array.from({ length: count }, () => ({
      id: createNodeId('col'),
      type: 'column',
      attrs: { width },
      children: [createParagraph()],
    })),
  };
}

export function createDefaultBlock(type: string, attrs?: Record<string, unknown>): BlockNode {
  switch (type) {
    case 'paragraph':
      return { id: createNodeId('p'), type: 'paragraph', attrs: { ...attrs }, content: [] };
    case 'heading':
      return { id: createNodeId('h'), type: 'heading', attrs: { level: 2, ...attrs }, content: [] };
    case 'toggleHeading':
      return {
        id: createNodeId('tgh'),
        type: 'toggleHeading',
        attrs: { level: 2, open: true, title: 'Toggle heading', ...attrs },
        children: [createParagraph()],
      };
    case 'quote':
      return { id: createNodeId('qt'), type: 'quote', attrs: { variant: 'default', ...attrs }, children: [createParagraph()] };
    case 'list':
    case 'bulletList':
    case 'orderedList':
    case 'checkList': {
      const listType: ListType =
        type === 'orderedList' || attrs?.listType === 'ordered'
          ? 'ordered'
          : type === 'checkList' || attrs?.listType === 'check'
            ? 'check'
            : 'bullet';
      return createListBlock(listType, [''], typeof attrs?.start === 'number' ? attrs.start : undefined);
    }
    case 'code':
      return {
        id: createNodeId('cod'),
        type: 'code',
        attrs: {
          language: normalizeCodeLanguage(typeof attrs?.language === 'string' ? attrs.language : 'typescript'),
          code: '',
          lineNumbers: true,
          wrapLines: false,
          ...attrs,
        },
      };
    case 'callout':
      return {
        id: createNodeId('clt'),
        type: 'callout',
        attrs: { calloutType: 'info', ...attrs },
        children: [createParagraph()],
      };
    case 'accordion':
      return {
        id: createNodeId('acc'),
        type: 'accordion',
        attrs: { title: 'Accordion item', open: true, ...attrs },
        children: [createParagraph()],
      };
    case 'table':
      return createTableBlock(
        typeof attrs?.rows === 'number' ? attrs.rows : 3,
        typeof attrs?.cols === 'number' ? attrs.cols : 3,
        attrs?.hasHeaderRow !== false
      );
    case 'columns':
      return createColumnsBlock(((attrs?.count as 2 | 3 | 4) ?? 2));
    case 'divider':
      return { id: createNodeId('hr'), type: 'divider', attrs: { style: 'solid', ...attrs } };
    case 'image':
      return { id: createNodeId('img'), type: 'image', attrs: { src: '', align: 'center', alt: '', ...attrs } };
    case 'video':
      return { id: createNodeId('vid'), type: 'video', attrs: { src: '', aspectRatio: '16:9', controls: true, ...attrs } };
    case 'linkPreview':
      return { id: createNodeId('lp'), type: 'linkPreview', attrs: { url: '', layout: 'card', status: 'idle', ...attrs } };
    case 'excalidraw':
      return { id: createNodeId('exc'), type: 'excalidraw', attrs: { ...attrs } };
    case 'math':
      return { id: createNodeId('mth'), type: 'math', attrs: { latex: 'E = mc^2', ...attrs } };
    case 'mermaid':
      return {
        id: createNodeId('mmd'),
        type: 'mermaid',
        attrs: { code: 'flowchart LR\n  A[Start] --> B[End]', theme: 'auto', ...attrs },
      };
    default:
      return createParagraph();
  }
}

export function transformTextUnicode(text: string, mode: TextCaseMode): string {
  switch (mode) {
    case 'uppercase':
      return text.toLocaleUpperCase();
    case 'lowercase':
      return text.toLocaleLowerCase();
    case 'titlecase':
      return text.replace(/(\p{L})(\p{L}*)/gu, (_, first: string, rest: string) =>
        first.toLocaleUpperCase() + rest.toLocaleLowerCase()
      );
    case 'sentencecase':
      return text
        .toLocaleLowerCase()
        .replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_, prefix: string, ch: string) => prefix + ch.toLocaleUpperCase());
  }
}

/**
 * Complete, zero-no-op Command Bus.
 * Every single command produces a typed, undoable Transaction on AuthorlyStore.
 */
export function executeAuthorlyCommand(
  store: AuthorlyStore,
  name: AuthorlyCommandName,
  payload: Record<string, unknown> = {}
): boolean {
  const doc = store.getDocument();

  switch (name) {
    case 'undo':
      return store.undo();

    case 'redo':
      return store.redo();

    case 'insertBlock': {
      const node =
        (payload.node as BlockNode | undefined) ??
        createDefaultBlock(String(payload.type ?? 'paragraph'), payload.attrs as Record<string, unknown> | undefined);
      const afterId = typeof payload.afterBlockId === 'string' ? payload.afterBlockId : undefined;
      if (afterId) {
        const loc = findBlockLocation(doc.blocks, afterId);
        if (loc) {
          return store.dispatch({
            ops: [{ type: 'insertBlock', parentId: loc.parentId, index: loc.index + 1, node }],
            selectionAfter: { type: 'text', anchor: { blockId: node.id, offset: 0 }, head: { blockId: node.id, offset: 0 } },
          });
        }
      }
      const index = typeof payload.index === 'number' ? payload.index : doc.blocks.length;
      const parentId = typeof payload.parentId === 'string' ? payload.parentId : null;
      return store.dispatch({
        ops: [{ type: 'insertBlock', parentId, index, node }],
        selectionAfter: { type: 'text', anchor: { blockId: node.id, offset: 0 }, head: { blockId: node.id, offset: 0 } },
      });
    }

    case 'deleteBlock': {
      const blockId = String(payload.blockId ?? '');
      if (!blockId) return false;
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc) return false;
      const ops: Operation[] = [{ type: 'deleteBlock', blockId }];
      // Never leave root document completely empty
      if (loc.parentId === null && doc.blocks.length === 1) {
        ops.push({ type: 'insertBlock', parentId: null, index: 0, node: createParagraph() });
      }
      return store.dispatch({ ops });
    }

    case 'duplicateBlock': {
      const blockId = String(payload.blockId ?? '');
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc) return false;
      const clone = cloneBlockWithNewIds(loc.node);
      return store.dispatch({
        ops: [{ type: 'insertBlock', parentId: loc.parentId, index: loc.index + 1, node: clone }],
      });
    }

    case 'moveBlockUp': {
      const blockId = String(payload.blockId ?? '');
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc || loc.index <= 0) return false;
      return store.dispatch({
        ops: [{ type: 'moveBlock', blockId, parentId: loc.parentId, index: loc.index - 1 }],
      });
    }

    case 'moveBlockDown': {
      const blockId = String(payload.blockId ?? '');
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc) return false;
      const siblings = loc.parentId === null ? doc.blocks : (findBlockLocation(doc.blocks, loc.parentId)?.node.children ?? []);
      if (loc.index >= siblings.length - 1) return false;
      return store.dispatch({
        ops: [{ type: 'moveBlock', blockId, parentId: loc.parentId, index: loc.index + 2 }],
      });
    }

    case 'transformBlock': {
      const blockId = String(payload.blockId ?? '');
      const targetType = String(payload.targetType ?? 'paragraph');
      const targetAttrs = (payload.attrs as Record<string, unknown> | undefined) ?? {};
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc) return false;

      const extractFirstInline = (node: BlockNode): InlineNode[] => {
        if (node.content && node.content.length > 0) return node.content;
        if (node.children) {
          for (const child of node.children) {
            const found = extractFirstInline(child);
            if (found.length > 0) return found;
          }
        }
        return [];
      };

      const source = loc.node;
      const existingContent = extractFirstInline(source);
      const base = createDefaultBlock(targetType, targetAttrs);
      const next: BlockNode = {
        ...base,
        id: source.id,
        attrs: {
          ...base.attrs,
          ...targetAttrs,
          ...(typeof source.attrs.align === 'string' ? { align: source.attrs.align } : {}),
        },
      };

      if (base.type === 'paragraph' || base.type === 'heading') {
        next.content = existingContent;
      } else if (base.type === 'quote' || base.type === 'callout' || base.type === 'accordion' || base.type === 'toggleHeading') {
        next.children = [{ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: existingContent }];
        if (base.type === 'toggleHeading') {
          next.attrs.level = ((targetAttrs.level as HeadingLevel) ?? 2);
        }
      } else if (base.type === 'list') {
        next.children = [
          {
            id: createNodeId('li'),
            type: 'listItem',
            attrs: base.attrs.listType === 'check' ? { checked: false } : {},
            children: [{ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: existingContent }],
          },
        ];
      } else if (base.type === 'code') {
        const plain = existingContent.map((n) => (n.type === 'text' ? n.text : '')).join('');
        next.attrs = { ...next.attrs, code: plain };
      }

      return store.dispatch({ ops: [{ type: 'replaceBlock', blockId, node: next }] });
    }

    case 'setAlignment': {
      const rawId = String(payload.blockId ?? '');
      const align = payload.align as TextAlign | ImageAlign;
      if (!rawId || !align) return false;
      const targetId = resolveAlignmentTargetId(doc.blocks, rawId);
      const loc = findBlockLocation(doc.blocks, targetId);
      if (!loc) return false;
      if (['code', 'divider', 'math', 'mermaid', 'columns', 'column', 'table', 'tableRow', 'linkPreview'].includes(loc.node.type)) {
        return false;
      }
      if (['image', 'video', 'excalidraw'].includes(loc.node.type) && align === 'justify') {
        return false;
      }
      const ops: Operation[] = [{ type: 'updateBlockAttrs', blockId: targetId, attrs: { align } }];
      // Clear conflicting child paragraph alignment when promoted to listItem, tableCell, or single-paragraph quote
      if (
        loc.node.type === 'listItem' ||
        loc.node.type === 'tableCell' ||
        (loc.node.type === 'quote' && (loc.node.children?.length ?? 0) === 1)
      ) {
        for (const child of loc.node.children ?? []) {
          if (child.type === 'paragraph' && child.attrs.align !== undefined) {
            ops.push({ type: 'updateBlockAttrs', blockId: child.id, attrs: { align: undefined } });
          }
        }
      }
      return store.dispatch({ ops });
    }

    case 'setMark': {
      const blockId = String(payload.blockId ?? '');
      const start = Number(payload.start);
      const end = Number(payload.end);
      const mark = payload.mark as Mark;
      if (!blockId || !mark || end <= start) return false;
      return store.dispatch({ ops: [{ type: 'addMark', blockId, start, end, mark }] });
    }

    case 'removeMark': {
      const blockId = String(payload.blockId ?? '');
      const start = Number(payload.start);
      const end = Number(payload.end);
      const markType = payload.markType as Mark['type'];
      if (!blockId || !markType || end <= start) return false;
      return store.dispatch({ ops: [{ type: 'removeMark', blockId, start, end, markType }] });
    }

    case 'toggleMark': {
      const blockId = String(payload.blockId ?? '');
      const start = Number(payload.start);
      const end = Number(payload.end);
      const mark = payload.mark as Mark;
      if (!blockId || !mark || end <= start) return false;
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc?.node.content) return false;

      // Check whether full range already has mark
      let cursor = 0;
      let allHave = true;
      let covered = false;
      for (const n of loc.node.content) {
        const len = n.type === 'text' ? n.text.length : 1;
        if (cursor + len > start && cursor < end && n.type === 'text') {
          covered = true;
          if (!(n.marks ?? []).some((m) => m.type === mark.type)) {
            allHave = false;
            break;
          }
        }
        cursor += len;
      }

      const op: Operation =
        covered && allHave
          ? { type: 'removeMark', blockId, start, end, markType: mark.type }
          : { type: 'addMark', blockId, start, end, mark };
      return store.dispatch({ ops: [op] });
    }

    case 'clearFormatting': {
      const blockId = String(payload.blockId ?? '');
      const start = Number(payload.start);
      const end = Number(payload.end);
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc?.node.content) return false;
      const s = Number.isFinite(start) ? start : 0;
      const e = Number.isFinite(end) ? end : Number.MAX_SAFE_INTEGER;
      let cursor = 0;
      const next: InlineNode[] = [];
      for (const n of loc.node.content) {
        const len = n.type === 'text' ? n.text.length : 1;
        if (n.type === 'text' && cursor + len > s && cursor < e) {
          next.push({ type: 'text', text: n.text });
        } else {
          next.push(n);
        }
        cursor += len;
      }
      return store.dispatch({ ops: [{ type: 'replaceInline', blockId, content: normalizeInlineNodes(next) }] });
    }

    case 'insertLink': {
      const blockId = String(payload.blockId ?? '');
      const start = Number(payload.start);
      const end = Number(payload.end);
      const href = String(payload.href ?? '');
      const label = typeof payload.label === 'string' ? payload.label : undefined;
      const target = payload.target === '_blank' ? '_blank' : undefined;
      if (!blockId || !href) return false;
      const linkMark: Mark = { type: 'link', attrs: { href, ...(target ? { target } : {}) } };
      if (end > start) {
        return store.dispatch({ ops: [{ type: 'addMark', blockId, start, end, mark: linkMark }] });
      }
      return store.dispatch({
        ops: [
          {
            type: 'insertInline',
            blockId,
            index: Math.max(0, start),
            nodes: [{ type: 'text', text: label || href, marks: [linkMark] }],
          },
        ],
      });
    }

    case 'removeLink': {
      const blockId = String(payload.blockId ?? '');
      const start = Number(payload.start);
      const end = Number(payload.end);
      if (!blockId || end <= start) return false;
      return store.dispatch({ ops: [{ type: 'removeMark', blockId, start, end, markType: 'link' }] });
    }

    case 'insertInlineToken': {
      const blockId = String(payload.blockId ?? '');
      const index = Math.max(0, Number(payload.index) || 0);
      const token = payload.token as InlineNode;
      const addTrailingSpace = payload.trailingSpace !== false;
      if (!blockId || !token) return false;
      const nodes: InlineNode[] = addTrailingSpace ? [token, { type: 'text', text: ' ' }] : [token];
      return store.dispatch({ ops: [{ type: 'insertInline', blockId, index, nodes }] });
    }

    case 'transformTextCase': {
      const blockId = String(payload.blockId ?? '');
      const mode = payload.mode as TextCaseMode;
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc?.node.content || !mode) return false;
      const next = loc.node.content.map((n) =>
        n.type === 'text' ? { ...n, text: transformTextUnicode(n.text, mode) } : n
      );
      return store.dispatch({ ops: [{ type: 'replaceInline', blockId, content: next }] });
    }

    case 'toggleChecklistItem': {
      const listId = String(payload.listId ?? '');
      const itemId = String(payload.itemId ?? '') as NodeId;
      const loc = findBlockLocation(doc.blocks, listId);
      if (!loc || loc.node.type !== 'list') return false;
      return store.dispatch({
        ops: [{ type: 'replaceBlock', blockId: listId, node: toggleChecklistItemNode(loc.node, itemId) }],
      });
    }

    case 'indentListItem': {
      const listId = String(payload.listId ?? '');
      const itemId = String(payload.itemId ?? '') as NodeId;
      const loc = findBlockLocation(doc.blocks, listId);
      if (!loc || loc.node.type !== 'list') return false;
      return store.dispatch({
        ops: [{ type: 'replaceBlock', blockId: listId, node: indentListItemInList(loc.node, itemId) }],
      });
    }

    case 'outdentListItem': {
      const listId = String(payload.listId ?? '');
      const itemId = String(payload.itemId ?? '') as NodeId;
      const loc = findBlockLocation(doc.blocks, listId);
      if (!loc || loc.node.type !== 'list') return false;
      return store.dispatch({
        ops: [{ type: 'replaceBlock', blockId: listId, node: outdentListItemInList(loc.node, itemId) }],
      });
    }

    case 'moveCompletedDown': {
      const listId = String(payload.listId ?? '');
      const loc = findBlockLocation(doc.blocks, listId);
      if (!loc || loc.node.type !== 'list') return false;
      return store.dispatch({
        ops: [{ type: 'replaceBlock', blockId: listId, node: moveCompletedChecklistItemsDown(loc.node) }],
      });
    }

    case 'setCodeLanguage': {
      const blockId = String(payload.blockId ?? '');
      const language = normalizeCodeLanguage(String(payload.language ?? 'plaintext'));
      return store.dispatch({ ops: [{ type: 'updateBlockAttrs', blockId, attrs: { language } }] });
    }

    case 'updateCodeAttrs': {
      const blockId = String(payload.blockId ?? '');
      const attrs = (payload.attrs as Record<string, unknown>) ?? {};
      if (typeof attrs.language === 'string') {
        attrs.language = normalizeCodeLanguage(attrs.language);
      }
      return store.dispatch({ ops: [{ type: 'updateBlockAttrs', blockId, attrs }] });
    }

    case 'setCalloutType': {
      const blockId = String(payload.blockId ?? '');
      const calloutType = payload.calloutType as CalloutType;
      return store.dispatch({ ops: [{ type: 'updateBlockAttrs', blockId, attrs: { calloutType } }] });
    }

    case 'toggleAccordion': {
      const blockId = String(payload.blockId ?? '');
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc) return false;
      return store.dispatch({ ops: [{ type: 'updateBlockAttrs', blockId, attrs: { open: !loc.node.attrs.open } }] });
    }

    case 'toggleHeadingOpen': {
      const blockId = String(payload.blockId ?? '');
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc) return false;
      return store.dispatch({ ops: [{ type: 'updateBlockAttrs', blockId, attrs: { open: !loc.node.attrs.open } }] });
    }

    case 'setDividerStyle': {
      const blockId = String(payload.blockId ?? '');
      const style = payload.style as DividerStyle;
      return store.dispatch({ ops: [{ type: 'updateBlockAttrs', blockId, attrs: { style } }] });
    }

    case 'setQuoteCitation': {
      const blockId = String(payload.blockId ?? '');
      return store.dispatch({
        ops: [
          {
            type: 'updateBlockAttrs',
            blockId,
            attrs: {
              citation: payload.citation,
              citationUrl: payload.citationUrl,
            },
          },
        ],
      });
    }

    case 'tableAddRow': {
      const blockId = String(payload.blockId ?? '');
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc || loc.node.type !== 'table') return false;
      return store.dispatch({
        ops: [{ type: 'replaceBlock', blockId, node: addTableRow(loc.node, payload.afterRowIndex as number | undefined) }],
      });
    }

    case 'tableDeleteRow': {
      const blockId = String(payload.blockId ?? '');
      const rowIndex = Number(payload.rowIndex ?? 0);
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc || loc.node.type !== 'table') return false;
      const next = deleteTableRow(loc.node, rowIndex, { allowDeleteHeader: Boolean(payload.allowDeleteHeader) });
      if (next === loc.node) return false;
      return store.dispatch({ ops: [{ type: 'replaceBlock', blockId, node: next }] });
    }

    case 'tableAddColumn': {
      const blockId = String(payload.blockId ?? '');
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc || loc.node.type !== 'table') return false;
      return store.dispatch({
        ops: [{ type: 'replaceBlock', blockId, node: addTableColumn(loc.node, payload.afterColIndex as number | undefined) }],
      });
    }

    case 'tableDeleteColumn': {
      const blockId = String(payload.blockId ?? '');
      const colIndex = Number(payload.colIndex ?? 0);
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc || loc.node.type !== 'table') return false;
      const next = deleteTableColumn(loc.node, colIndex);
      if (next === loc.node) return false;
      return store.dispatch({ ops: [{ type: 'replaceBlock', blockId, node: next }] });
    }

    case 'tableToggleHeader': {
      const blockId = String(payload.blockId ?? '');
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc || loc.node.type !== 'table') return false;
      return store.dispatch({ ops: [{ type: 'replaceBlock', blockId, node: toggleTableHeaderRow(loc.node) }] });
    }

    case 'tableSetCellAttrs': {
      const blockId = String(payload.blockId ?? '');
      const rowIndex = Number(payload.rowIndex ?? 0);
      const colIndex = Number(payload.colIndex ?? 0);
      const loc = findBlockLocation(doc.blocks, blockId);
      if (!loc || loc.node.type !== 'table') return false;
      return store.dispatch({
        ops: [
          {
            type: 'replaceBlock',
            blockId,
            node: setTableCellAttrs(
              loc.node,
              rowIndex,
              colIndex,
              (payload.attrs as { align?: TextAlign; bgColor?: string; valign?: 'top' | 'middle' | 'bottom' }) ?? {}
            ),
          },
        ],
      });
    }
  }
}
