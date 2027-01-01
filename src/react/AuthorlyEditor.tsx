import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { GripVertical, Plus } from 'lucide-react';
import {
  createColumnsBlock,
  createDefaultBlock,
  executeAuthorlyCommand,
  getEffectiveBlockAlign,
  type AuthorlyCommandName,
} from '../core/commands/bus';
import {
  getChecklistProgress,
  indentListItemInList,
  outdentListItemInList,
} from '../core/commands/list-ops';
import {
  addTableColumn,
  addTableRow,
  deleteTableColumn,
  deleteTableRow,
  getTableColumnCount,
  toggleTableHeaderRow,
} from '../core/commands/table-ops';
import { createNodeId } from '../core/model/ids';
import { getBlockPlainText, getDocumentMetrics } from '../core/model/metrics';
import { createEmptyDocument, createParagraph, normalizeInlineNodes } from '../core/model/schema';
import { cloneBlockWithNewIds, findBlockLocation } from '../core/model/traversal';
import type {
  AuthorlyDocument,
  AuthorlySelection,
  BlockNode,
  DocumentMetrics,
  EditorPreset,
  HeadingLevel,
  InlineNode,
  LinkPreviewFetcher,
  Mark,
  NodeId,
  SlashMenuItem,
  StorageAdapter,
  TextAlign,
  ThemeMode,
  UploadAdapter,
} from '../core/model/types';
import { createDefaultRegistry } from '../core/registry/default-blocks';
import type { BlockRegistry } from '../core/registry/create-registry';
import {
  extractBlocksPlainText,
  readBlocksFromClipboard,
  writeBlocksToClipboard,
} from '../core/serialization/clipboard';
import { serializeDocumentToHtml, type SerializeHtmlOptions } from '../core/serialization/html-emitter';
import { parseHtmlToDocument } from '../core/serialization/html-parser';
import { AuthorlyStore } from '../core/state/store';
import type { Operation } from '../core/state/operations';
import { parseMarkdownToDocument } from '../markdown/parser';
import { serializeDocumentToMarkdown } from '../markdown/serializer';
import { createLocalDataUrlAdapter } from '../media/adapters';
import { createLinkPreviewClient } from '../media/opengraph';
import { exportToPdf } from '../pdf/export-pdf';
import { EditableInline } from './blocks/EditableInline';
import {
  ExcalidrawBlockView,
  ImageBlockView,
  LinkPreviewBlockView,
  VideoBlockView,
} from './blocks/MediaBlockViews';
import {
  AccordionBlockView,
  CalloutHeaderView,
  CodeBlockView,
  DividerBlockView,
  MathBlockView,
  MermaidBlockView,
  TableToolbarView,
} from './blocks/RichBlockViews';
import {
  getDomSelectionOffsets,
  getInlineLogicalLength,
  mergeInlineArrays,
  setDomSelectionOffsets,
  splitInlineAtOffset,
  type SlashQueryMatch,
} from './dom/selection-offsets';
import { BlockActionMenu } from './ui/BlockActionMenu';
import { SelectionToolbar } from './ui/SelectionToolbar';
import { filterSlashItems, SlashMenu } from './ui/SlashMenu';
import { StatusBar } from './ui/StatusBar';
import { Toolbar } from './ui/Toolbar';

export interface AuthorlyEditorProps {
  initialContent?: string;
  initialDocument?: AuthorlyDocument;
  initialMarkdown?: string;
  preset?: EditorPreset;
  theme?: ThemeMode;
  darkMode?: boolean;
  toolbarPosition?: 'top' | 'bottom' | 'floating';
  showToolbar?: boolean;
  showStatusBar?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  enabledBlocks?: string[];
  registry?: BlockRegistry;
  uploadAdapter?: UploadAdapter;
  onFetchLinkPreview?: LinkPreviewFetcher;
  storageAdapter?: StorageAdapter;
  storageKey?: string;
  autoSaveMs?: number;
  maxHistory?: number;
  className?: string;
  style?: React.CSSProperties;
  onChange?: (html: string, doc: AuthorlyDocument) => void;
  onSave?: (html: string, doc: AuthorlyDocument) => Promise<void> | void;
  onFocus?: () => void;
  onBlur?: () => void;
  onReady?: (api: AuthorlyEditorRef) => void;
}

export interface AuthorlyEditorRef {
  getHTML: (options?: SerializeHtmlOptions) => string;
  setHTML: (html: string) => void;
  getJSON: () => AuthorlyDocument;
  setJSON: (doc: AuthorlyDocument) => void;
  getMarkdown: () => string;
  setMarkdown: (md: string) => void;
  getMetrics: () => DocumentMetrics;
  insertBlock: (type: string, attrs?: Record<string, unknown>, afterBlockId?: NodeId) => void;
  executeCommand: (name: AuthorlyCommandName, payload?: Record<string, unknown>) => boolean;
  undo: () => boolean;
  redo: () => boolean;
  focus: () => void;
  blur: () => void;
  getStore: () => AuthorlyStore;
}

interface PendingFocus {
  blockId: NodeId;
  start: number;
  end: number;
  fallbackSelector?: string;
}

interface SlashState {
  open: boolean;
  mode: 'inline' | 'button';
  blockId: NodeId | null;
  query: string;
  slashStart: number;
  caretEnd: number;
  activeIndex: number;
  anchor: HTMLElement | { getBoundingClientRect: () => DOMRect } | null;
}

interface DragState {
  blockId: NodeId;
  label: string;
  pointerX: number;
  pointerY: number;
  dropBlockId: NodeId | null;
  dropSide: 'top' | 'bottom';
}

const CLOSED_SLASH: SlashState = {
  open: false,
  mode: 'inline',
  blockId: null,
  query: '',
  slashStart: 0,
  caretEnd: 0,
  activeIndex: 0,
  anchor: null,
};

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getFirstEditableLeafId(block: BlockNode): NodeId {
  if (block.type === 'paragraph' || block.type === 'heading') return block.id;
  if (block.children && block.children.length > 0) {
    return getFirstEditableLeafId(block.children[0]);
  }
  return block.id;
}

function getLastEditableLeafId(block: BlockNode): NodeId {
  if (block.type === 'paragraph' || block.type === 'heading') return block.id;
  if (block.children && block.children.length > 0) {
    return getLastEditableLeafId(block.children[block.children.length - 1]);
  }
  return block.id;
}

function collectEditableOrder(blocks: BlockNode[], out: NodeId[] = []): NodeId[] {
  for (const b of blocks) {
    if (b.type === 'paragraph' || b.type === 'heading') {
      out.push(b.id);
    } else if (b.children && b.children.length > 0) {
      collectEditableOrder(b.children, out);
    }
  }
  return out;
}

/**
 * Authorly v2 Editor — professionally engineered model-first orchestration shell:
 * - True `Enter` split + exact focus move across paragraphs, headings, lists, quotes, callouts & tables.
 * - True `Backspace` merge / outdent / unwrap (never destroys compound media/table blocks).
 * - Zero-clobber `EditableInline` with IME safety + live inline Markdown rules + clean mark exit.
 * - Live inline `/` SlashMenu anchored to caret (never steals focus or drops keystrokes!).
 * - Minimal LEFT-only gutter (`+` and `⋮⋮` — right-side clutter removed!).
 * - Pointer-Event drag-and-drop reorder with top/bottom drop line, ghost pill, and auto-scroll.
 * - Model-driven inline marks (`toggleMark`, zero nested `<code><code>`) + exact Undo/Redo caret restore.
 */
export const AuthorlyEditor = forwardRef<AuthorlyEditorRef, AuthorlyEditorProps>(
  (props, ref) => {
    const {
      initialContent,
      initialDocument,
      initialMarkdown,
      preset = 'full',
      theme,
      darkMode,
      toolbarPosition = 'top',
      showToolbar = true,
      showStatusBar = true,
      readOnly = false,
      placeholder = 'Type "/" for commands…',
      enabledBlocks,
      registry: registryProp,
      uploadAdapter,
      onFetchLinkPreview,
      storageAdapter,
      storageKey,
      autoSaveMs = 1500,
      maxHistory = 200,
      className = '',
      style,
      onChange,
      onSave,
      onFocus,
      onBlur,
      onReady,
    } = props;

    const resolvedTheme: ThemeMode = theme ?? (darkMode ? 'dark' : 'light');
    const effectivePreset: EditorPreset = toolbarPosition === 'floating' ? 'floating' : preset;

    const canvasRef = useRef<HTMLDivElement>(null);
    const editableRefs = useRef<Map<NodeId, HTMLElement>>(new Map());
    const pendingFocusRef = useRef<PendingFocus | null>(null);
    const activeBlockIdRef = useRef<NodeId | null>(null);
    const savedSelectionRef = useRef<{ blockId: NodeId; start: number; end: number } | null>(null);
    const lastTypingGroupKeyRef = useRef<string | null>(null);
    const typingBurstStartSelRef = useRef<AuthorlySelection>(null);
    const lastSelectedBlockIdRef = useRef<NodeId | null>(null);
    const activeTableCellRef = useRef<{ tableId: NodeId; row: number; col: number } | null>(null);
    const typingWordSeqRef = useRef(0);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const onSaveRef = useRef(onSave);
    onSaveRef.current = onSave;

    const registry = useMemo(() => registryProp ?? createDefaultRegistry(), [registryProp]);
    const enabledSet = useMemo(
      () => (enabledBlocks && enabledBlocks.length > 0 ? new Set(enabledBlocks) : undefined),
      [enabledBlocks]
    );
    const slashItems = useMemo(() => registry.getSlashItems(enabledSet), [registry, enabledSet]);

    const linkPreviewClient = useMemo(
      () => createLinkPreviewClient({ fetcher: onFetchLinkPreview }),
      [onFetchLinkPreview]
    );

    const storeRef = useRef<AuthorlyStore | null>(null);
    if (!storeRef.current) {
      let seed: AuthorlyDocument;
      if (initialDocument) {
        seed = initialDocument;
      } else if (initialMarkdown) {
        seed = parseMarkdownToDocument(initialMarkdown);
      } else if (initialContent && typeof DOMParser !== 'undefined') {
        seed = parseHtmlToDocument(initialContent);
      } else {
        seed = createEmptyDocument();
      }
      storeRef.current = new AuthorlyStore({
        initialDocument: seed,
        readOnly,
        history: { maxHistory, coalesceMs: 650, maxWaitMs: 3000 },
      });
    }
    const store = storeRef.current;

    const [doc, setDoc] = useState<AuthorlyDocument>(() => store.getDocument());
    const [syncVersion, setSyncVersion] = useState(0);
    const [canUndo, setCanUndo] = useState(() => store.canUndo());
    const [canRedo, setCanRedo] = useState(() => store.canRedo());
    const [activeBlockId, setActiveBlockId] = useState<NodeId | null>(null);
    const [selectedBlockIds, setSelectedBlockIds] = useState<Set<NodeId>>(() => new Set());
    const [slash, setSlash] = useState<SlashState>(CLOSED_SLASH);
    const slashRef = useRef<SlashState>(CLOSED_SLASH);
    slashRef.current = slash;
    const [blockMenu, setBlockMenu] = useState<{ open: boolean; blockId: NodeId | null; anchor: HTMLElement | null }>({
      open: false,
      blockId: null,
      anchor: null,
    });
    const [drag, setDrag] = useState<DragState | null>(null);
    const [saveStatus, setSaveStatus] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>('idle');
    const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);

    const registerEditable = useCallback((blockId: NodeId, el: HTMLElement | null) => {
      if (el) {
        editableRefs.current.set(blockId, el);
      } else {
        editableRefs.current.delete(blockId);
      }
    }, []);

    const scheduleFocus = useCallback((target: PendingFocus) => {
      pendingFocusRef.current = target;
    }, []);

    const applyPendingFocus = useCallback(() => {
      const target = pendingFocusRef.current;
      if (!target) return;
      pendingFocusRef.current = null;

      const editable = editableRefs.current.get(target.blockId);
      if (editable) {
        activeBlockIdRef.current = target.blockId;
        setActiveBlockId(target.blockId);
        setDomSelectionOffsets(editable, target.start, target.end);
        return;
      }

      if (canvasRef.current) {
        const escaped =
          typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(target.blockId)
            : target.blockId;
        const row = canvasRef.current.querySelector<HTMLElement>(`[data-authorly-node-id="${escaped}"]`);
        // Respect strict priority order (querySelector returns DOM order, which put Code filename <input> before <textarea>!)
        const selectors = target.fallbackSelector
          ? [target.fallbackSelector]
          : ['[contenteditable="true"]', 'textarea', 'input[type="url"]', 'input[type="text"]'];
        let focusable: HTMLElement | null = null;
        for (const sel of selectors) {
          focusable = row?.querySelector<HTMLElement>(sel) ?? null;
          if (focusable) break;
        }
        focusable?.focus();
        activeBlockIdRef.current = target.blockId;
        setActiveBlockId(target.blockId);
      }
    }, []);

    // Continuously snapshot latest valid editor selection so Link/Color/Date/Time popovers never lose it!
    useEffect(() => {
      const onSelChange = () => {
        const sel = window.getSelection();
        const root = canvasRef.current;
        if (!sel || sel.rangeCount === 0 || !root) return;
        const range = sel.getRangeAt(0);
        const startEl =
          range.startContainer.nodeType === 1
            ? (range.startContainer as HTMLElement)
            : range.startContainer.parentElement;
        if (!startEl || startEl.closest('input, textarea, select')) return;
        const editable = startEl.closest<HTMLElement>('[data-authorly-editable]');
        const blockId = editable?.dataset.authorlyEditable;
        if (!editable || !blockId || !root.contains(editable)) return;
        const offsets = getDomSelectionOffsets(editable);
        if (!offsets) return;
        savedSelectionRef.current = { blockId, start: offsets.start, end: offsets.end };
        activeBlockIdRef.current = blockId;

        // Close inline SlashMenu cleanly if the caret leaves the `/query` token or moves to another block
        const s = slashRef.current;
        if (s.open && s.mode === 'inline') {
          const textNow = (editable.textContent ?? '').replace(/\u200B/g, '');
          const afterSlash = textNow.slice(0, offsets.end);
          if (blockId !== s.blockId || !/(?:^|[\s\u00a0])\/[a-zA-Z0-9_-]*$/.test(afterSlash)) {
            setSlash(CLOSED_SLASH);
          }
        }
      };
      document.addEventListener('selectionchange', onSelChange);
      return () => document.removeEventListener('selectionchange', onSelChange);
    }, []);

    // Consume pending focus synchronously right after React commits DOM mutations
    useLayoutEffect(() => {
      applyPendingFocus();
    }, [doc, syncVersion, applyPendingFocus]);

    // Hydrate HTML initialContent on client if SSR had no DOMParser
    useEffect(() => {
      if (initialContent && !initialDocument && !initialMarkdown && store.getDocument().blocks.length === 1) {
        const first = store.getDocument().blocks[0];
        if (first.type === 'paragraph' && (!first.content || first.content.length === 0)) {
          store.replaceDocument(parseHtmlToDocument(initialContent), { resetHistory: true, source: 'programmatic' });
        }
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      store.setReadOnly(readOnly);
    }, [readOnly, store]);

    // Optional StorageAdapter initial load
    useEffect(() => {
      if (!storageAdapter || !storageKey) return;
      let active = true;
      void storageAdapter.load(storageKey).then((rec) => {
        if (active && rec?.doc) {
          store.replaceDocument(rec.doc, { resetHistory: true, source: 'programmatic' });
          setLastSavedAt(new Date(rec.updatedAt));
          setSaveStatus('saved');
        }
      });
      return () => {
        active = false;
      };
    }, [storageAdapter, storageKey, store]);

    // Subscribe to EVERY store event (including Undo & Redo -> syncs DOM, caret & Preview!)
    const skipNextDomSyncRef = useRef(false);
    useEffect(() => {
      let saveTimer: number | undefined;
      const unsub = store.subscribe((ev) => {
        setDoc(ev.doc);
        setCanUndo(ev.canUndo);
        setCanRedo(ev.canRedo);

        const skipSync = skipNextDomSyncRef.current;
        skipNextDomSyncRef.current = false;

        // Bump DOM syncVersion ONLY on external/structural/history/toolbar changes (never active typing echo!)
        if (!skipSync) {
          setSyncVersion((v) => v + 1);
        }

        // Restore exact caret selection on Undo / Redo!
        if (ev.source === 'history' && ev.selection?.type === 'text') {
          scheduleFocus({
            blockId: ev.selection.anchor.blockId,
            start: ev.selection.anchor.offset,
            end: ev.selection.head.offset,
          });
        }

        if (ev.source !== 'programmatic') {
          const html = serializeDocumentToHtml(ev.doc, { mode: 'publish' });
          onChangeRef.current?.(html, ev.doc);

          if (storageAdapter && storageKey && ev.source !== 'remote') {
            setSaveStatus('dirty');
            if (saveTimer !== undefined) window.clearTimeout(saveTimer);
            saveTimer = window.setTimeout(() => {
              setSaveStatus('saving');
              void storageAdapter
                .save(storageKey, store.getDocument())
                .then((rec) => {
                  store.markSaved();
                  setLastSavedAt(new Date(rec.updatedAt));
                  setSaveStatus('saved');
                })
                .catch(() => setSaveStatus('error'));
            }, autoSaveMs);
          }
        }
      });
      return () => {
        unsub();
        if (saveTimer !== undefined) window.clearTimeout(saveTimer);
      };
    }, [store, storageAdapter, storageKey, autoSaveMs, scheduleFocus]);

    const captureCurrentSelection = useCallback((): AuthorlySelection => {
      const id = activeBlockIdRef.current;
      if (!id) return null;
      const el = editableRefs.current.get(id);
      if (!el) return null;
      const offsets = getDomSelectionOffsets(el);
      if (!offsets) return null;
      return {
        type: 'text',
        anchor: { blockId: id, offset: offsets.start },
        head: { blockId: id, offset: offsets.end },
      };
    }, []);

    const metrics = useMemo(() => getDocumentMetrics(doc), [doc]);

    const triggerSave = useCallback(async () => {
      const current = store.getDocument();
      const html = serializeDocumentToHtml(current, { mode: 'publish' });
      try {
        setSaveStatus('saving');
        await onSaveRef.current?.(html, current);
        if (storageAdapter && storageKey) {
          await storageAdapter.save(storageKey, current);
        }
        store.markSaved();
        setLastSavedAt(new Date());
        setSaveStatus('saved');
      } catch {
        setSaveStatus('error');
      }
    }, [store, storageAdapter, storageKey]);

    const focusAndInsert = useCallback(
      (node: BlockNode, afterBlockId?: NodeId) => {
        const selBefore = captureCurrentSelection();
        const leafId = getFirstEditableLeafId(node);
        const selAfter: AuthorlySelection = {
          type: 'text',
          anchor: { blockId: leafId, offset: 0 },
          head: { blockId: leafId, offset: 0 },
        };
        const currentDoc = store.getDocument();
        const loc = afterBlockId ? findBlockLocation(currentDoc.blocks, afterBlockId) : null;
        const parentId = loc ? loc.parentId : null;
        const index = loc ? loc.index + 1 : currentDoc.blocks.length;

        scheduleFocus({ blockId: leafId, start: 0, end: 0 });
        store.dispatch({
          ops: [{ type: 'insertBlock', parentId, index, node }],
          selectionBefore: selBefore,
          selectionAfter: selAfter,
        });
      },
      [captureCurrentSelection, store, scheduleFocus]
    );

    const api = useMemo<AuthorlyEditorRef>(
      () => ({
        getHTML: (options) => serializeDocumentToHtml(store.getDocument(), options),
        setHTML: (html) => store.replaceDocument(parseHtmlToDocument(html), { source: 'programmatic' }),
        getJSON: () => store.getDocument(),
        setJSON: (next) => store.replaceDocument(next, { source: 'programmatic' }),
        getMarkdown: () => serializeDocumentToMarkdown(store.getDocument()),
        setMarkdown: (md) => store.replaceDocument(parseMarkdownToDocument(md), { source: 'programmatic' }),
        getMetrics: () => store.getMetrics(),
        insertBlock: (type, attrs, afterId) => {
          const node =
            type === 'columns'
              ? createColumnsBlock((attrs?.count as 2 | 3 | 4) ?? 2)
              : createDefaultBlock(type, attrs);
          focusAndInsert(node, afterId ?? activeBlockIdRef.current ?? undefined);
        },
        executeCommand: (name, payload) => executeAuthorlyCommand(store, name, payload),
        undo: () => store.undo(),
        redo: () => store.redo(),
        focus: () => {
          const first = store.getDocument().blocks[0];
          if (first) {
            const leafId = getFirstEditableLeafId(first);
            scheduleFocus({ blockId: leafId, start: 0, end: 0 });
            applyPendingFocus();
          }
        },
        blur: () => {
          (document.activeElement as HTMLElement | null)?.blur();
        },
        getStore: () => store,
      }),
      [store, focusAndInsert, scheduleFocus, applyPendingFocus]
    );

    useImperativeHandle(ref, () => api, [api]);

    const onReadyFiredRef = useRef(false);
    useEffect(() => {
      if (!onReadyFiredRef.current && onReady) {
        onReadyFiredRef.current = true;
        onReady(api);
      }
    }, [onReady, api]);

    // Cleanly model-driven inline formatting (ZERO nested <code><code>, 100% Undo/Redo-able!)
    const handleInlineFormat = useCallback(
      (cmd: string, value?: string, useSavedSelection = false) => {
        if (readOnly) return;
        let target: { blockId: NodeId; start: number; end: number } | null = null;

        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          const startEl =
            range.startContainer.nodeType === 1
              ? (range.startContainer as HTMLElement)
              : range.startContainer.parentElement;
          const editable = startEl?.closest<HTMLElement>('[data-authorly-editable]');
          const liveId = editable?.dataset.authorlyEditable;
          if (editable && liveId && canvasRef.current?.contains(editable)) {
            const offsets = getDomSelectionOffsets(editable);
            if (offsets) {
              target = { blockId: liveId, start: offsets.start, end: offsets.end };
              savedSelectionRef.current = target;
            }
          }
        }

        if (!target && useSavedSelection && savedSelectionRef.current) {
          target = savedSelectionRef.current;
        }
        if (!target) return;

        const { blockId, start, end } = target;
        const collapsed = start === end;

        const loc = findBlockLocation(store.getDocument().blocks, blockId);
        if (!loc?.node.content) return;

        // Clear all marks over range
        if (cmd === 'clear') {
          if (end <= start) return;
          scheduleFocus({ blockId, start, end });
          executeAuthorlyCommand(store, 'clearFormatting', { blockId, start, end });
          return;
        }

        if (cmd === 'unlink') {
          const targetStart = collapsed ? 0 : start;
          const targetEnd = collapsed ? getInlineLogicalLength(loc.node.content) : end;
          scheduleFocus({ blockId, start, end });
          executeAuthorlyCommand(store, 'removeMark', { blockId, start: targetStart, end: targetEnd, markType: 'link' });
          return;
        }

        if (cmd === 'clearColor' || cmd === 'clearHighlight') {
          const markType: Mark['type'] = cmd === 'clearColor' ? 'textColor' : 'highlight';
          const targetStart = collapsed ? 0 : start;
          const targetEnd = collapsed ? getInlineLogicalLength(loc.node.content) : end;
          scheduleFocus({ blockId, start, end });
          executeAuthorlyCommand(store, 'removeMark', { blockId, start: targetStart, end: targetEnd, markType });
          return;
        }

        let mark: Mark | null = null;
        switch (cmd) {
          case 'bold': mark = { type: 'bold' }; break;
          case 'italic': mark = { type: 'italic' }; break;
          case 'underline': mark = { type: 'underline' }; break;
          case 'strikethrough': mark = { type: 'strikethrough' }; break;
          case 'code': mark = { type: 'code' }; break;
          case 'sup': mark = { type: 'sup' }; break;
          case 'sub': mark = { type: 'sub' }; break;
          case 'highlight': if (value) mark = { type: 'highlight', attrs: { color: value } }; break;
          case 'textColor': if (value) mark = { type: 'textColor', attrs: { color: value } }; break;
          case 'link':
            if (value) mark = { type: 'link', attrs: { href: value, target: '_blank' } };
            break;
          default: return;
        }
        if (!mark) return;

        // If collapsed cursor inside a link/code/mark, apply/toggle over the enclosing word
        let s = start;
        let e = end;
        if (collapsed) {
          const plain = getBlockPlainText(loc.node);
          while (s > 0 && !/\s/.test(plain[s - 1])) s -= 1;
          while (e < plain.length && !/\s/.test(plain[e])) e += 1;
          if (e <= s) return;
        }

        const selBefore: AuthorlySelection = {
          type: 'text',
          anchor: { blockId, offset: start },
          head: { blockId, offset: end },
        };
        const selAfter: AuthorlySelection = {
          type: 'text',
          anchor: { blockId, offset: s },
          head: { blockId, offset: e },
        };

        // Check if entire range already has mark (toggle off cleanly!)
        let cursor = 0;
        let allHave = true;
        let covered = false;
        for (const n of loc.node.content) {
          const len = n.type === 'text' ? n.text.length : 1;
          if (cursor + len > s && cursor < e && n.type === 'text') {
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
            ? { type: 'removeMark', blockId, start: s, end: e, markType: mark.type }
            : { type: 'addMark', blockId, start: s, end: e, mark };

        savedSelectionRef.current = { blockId, start: s, end: e };
        scheduleFocus({ blockId, start: s, end: e });
        store.dispatch({ ops: [op], selectionBefore: selBefore, selectionAfter: selAfter });
      },
      [readOnly, store, scheduleFocus]
    );

    const insertInlineToken = useCallback(
      (token: InlineNode) => {
        if (readOnly) return;
        const saved = savedSelectionRef.current;
        const targetId = saved?.blockId ?? activeBlockIdRef.current ?? doc.blocks[doc.blocks.length - 1]?.id;
        if (!targetId) return;
        const el = editableRefs.current.get(targetId);
        const loc = findBlockLocation(store.getDocument().blocks, targetId);
        if (!loc?.node.content) return;
        const offsets = el ? getDomSelectionOffsets(el) : null;
        const index = offsets?.end ?? saved?.end ?? getInlineLogicalLength(loc.node.content);
        scheduleFocus({ blockId: targetId, start: index + 2, end: index + 2 });
        executeAuthorlyCommand(store, 'insertInlineToken', { blockId: targetId, index, token });
      },
      [readOnly, doc.blocks, store, scheduleFocus]
    );

    const transformAndFocus = useCallback(
      (blockId: NodeId, targetType: string, attrs?: Record<string, unknown>) => {
        if (!executeAuthorlyCommand(store, 'transformBlock', { blockId, targetType, attrs })) return;
        const nextLoc = findBlockLocation(store.getDocument().blocks, blockId);
        if (nextLoc) {
          const leafId = getFirstEditableLeafId(nextLoc.node);
          scheduleFocus({ blockId: leafId, start: 0, end: 0 });
        }
      },
      [store, scheduleFocus]
    );

    // True inline `/` selection: deletes exact `/query` slice, transforms empty para or inserts after, and FOCUSES new block!
    const handleSlashSelect = useCallback(
      (item: SlashMenuItem) => {
        const s = slashRef.current;
        const targetId = s.blockId ?? activeBlockIdRef.current;
        const newNode = createDefaultBlock(item.blockType, item.attrs);
        const currentDoc = store.getDocument();

        setSlash(CLOSED_SLASH);

        // Empty paragraph (root OR inside container like Callout/Quote/Accordion/Column) -> replace directly!
        if (targetId) {
          const loc = findBlockLocation(currentDoc.blocks, targetId);
          if (loc) {
            const isInlineMode = s.mode === 'inline';
            const cleanedInline = isInlineMode && loc.node.content
              ? normalizeInlineNodes([
                  ...splitInlineAtOffset(loc.node.content, s.slashStart).before,
                  ...splitInlineAtOffset(loc.node.content, s.caretEnd).after,
                ])
              : (loc.node.content ?? []);

            const becomesEmptyPara =
              loc.node.type === 'paragraph' &&
              cleanedInline.length === 0 &&
              (loc.parentId === null ||
                ['callout', 'quote', 'accordion', 'toggleHeading', 'column'].includes(
                  findBlockLocation(currentDoc.blocks, loc.parentId)?.node.type ?? ''
                ));

            const leafId = getFirstEditableLeafId(newNode);
            scheduleFocus({ blockId: leafId, start: 0, end: 0 });

            if (becomesEmptyPara) {
              store.dispatch({
                ops: [{ type: 'replaceBlock', blockId: targetId, node: newNode }],
                selectionAfter: { type: 'text', anchor: { blockId: leafId, offset: 0 }, head: { blockId: leafId, offset: 0 } },
              });
              return;
            }

            const ops: Operation[] = [];
            if (isInlineMode && loc.node.content) {
              ops.push({ type: 'replaceInline', blockId: targetId, content: cleanedInline });
            }
            ops.push({
              type: 'insertBlock',
              parentId: loc.parentId,
              index: loc.index + 1,
              node: newNode,
            });
            store.dispatch({
              ops,
              selectionAfter: { type: 'text', anchor: { blockId: leafId, offset: 0 }, head: { blockId: leafId, offset: 0 } },
            });
            return;
          }
        }

        focusAndInsert(newNode);
      },
      [store, scheduleFocus, focusAndInsert]
    );

    const handleSlashKeyDown = useCallback(
      (key: string): boolean => {
        const s = slashRef.current;
        if (!s.open) return false;
        const filtered = filterSlashItems(slashItems, s.query);
        const safeIdx = filtered.length > 0 ? Math.max(0, Math.min(s.activeIndex, filtered.length - 1)) : 0;

        if (key === 'ArrowDown') {
          const nextIdx = filtered.length > 0 ? (safeIdx + 1) % filtered.length : 0;
          setSlash((prev) => ({ ...prev, activeIndex: nextIdx }));
          return true;
        }
        if (key === 'ArrowUp') {
          const nextIdx = filtered.length > 0 ? (safeIdx - 1 + filtered.length) % filtered.length : 0;
          setSlash((prev) => ({ ...prev, activeIndex: nextIdx }));
          return true;
        }
        if (key === 'Home') {
          setSlash((prev) => ({ ...prev, activeIndex: 0 }));
          return true;
        }
        if (key === 'End') {
          setSlash((prev) => ({ ...prev, activeIndex: Math.max(0, filtered.length - 1) }));
          return true;
        }
        if ((key === 'Enter' || key === 'Tab') && filtered[safeIdx]) {
          handleSlashSelect(filtered[safeIdx]);
          return true;
        }
        if (key === 'Escape') {
          setSlash(CLOSED_SLASH);
          return true;
        }
        return false;
      },
      [slashItems, handleSlashSelect]
    );

    // True Pointer-Event Drag-and-Drop Reorder (click opens BlockActionMenu; >4px drag reorders!)
    const startHandlePointerDown = useCallback(
      (e: React.PointerEvent<HTMLButtonElement>, block: BlockNode) => {
        if (readOnly || e.button !== 0) return;

        // Shift+Click range-selects contiguous root blocks (or toggles single block!)
        if (e.shiftKey) {
          e.preventDefault();
          const rootIds = store.getDocument().blocks.map((b) => b.id);
          const anchorId = lastSelectedBlockIdRef.current;
          if (anchorId && rootIds.includes(anchorId) && rootIds.includes(block.id)) {
            const a = rootIds.indexOf(anchorId);
            const b = rootIds.indexOf(block.id);
            const lo = Math.min(a, b);
            const hi = Math.max(a, b);
            setSelectedBlockIds(new Set(rootIds.slice(lo, hi + 1)));
          } else {
            setSelectedBlockIds((prev) => {
              const next = new Set(prev);
              if (next.has(block.id)) next.delete(block.id);
              else next.add(block.id);
              return next;
            });
            lastSelectedBlockIdRef.current = block.id;
          }
          return;
        }

        e.preventDefault();
        const anchorBtn = e.currentTarget;
        const startX = e.clientX;
        const startY = e.clientY;
        const previewText = getBlockPlainText(block).trim().slice(0, 40) || block.type;
        let dragging = false;
        let latestDropId: NodeId | null = null;
        let latestDropSide: 'top' | 'bottom' = 'bottom';

        const computeDropTarget = (clientY: number) => {
          const canvas = canvasRef.current;
          if (!canvas) return null;
          const rows = Array.from(canvas.querySelectorAll<HTMLElement>(':scope > .authorly-block-row'));
          if (rows.length === 0) return null;
          for (const row of rows) {
            const rect = row.getBoundingClientRect();
            if (clientY >= rect.top && clientY <= rect.bottom) {
              const id = row.dataset.authorlyNodeId;
              if (!id) continue;
              return { id, side: (clientY < rect.top + rect.height / 2 ? 'top' : 'bottom') as 'top' | 'bottom' };
            }
          }
          const firstRect = rows[0].getBoundingClientRect();
          if (clientY < firstRect.top) {
            return { id: rows[0].dataset.authorlyNodeId ?? null, side: 'top' as const };
          }
          return { id: rows[rows.length - 1].dataset.authorlyNodeId ?? null, side: 'bottom' as const };
        };

        const onMove = (ev: PointerEvent) => {
          if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) {
            dragging = true;
          }
          if (!dragging) return;

          // Smooth auto-scroll near viewport top/bottom edges
          if (ev.clientY < 64) window.scrollBy(0, -10);
          else if (ev.clientY > window.innerHeight - 64) window.scrollBy(0, 10);

          const hit = computeDropTarget(ev.clientY);
          const rootBlocks = store.getDocument().blocks;
          const fromIdx = rootBlocks.findIndex((b) => b.id === block.id);
          const hitIdx = hit?.id ? rootBlocks.findIndex((b) => b.id === hit.id) : -1;
          const rawIdx = hitIdx >= 0 ? (hit!.side === 'bottom' ? hitIdx + 1 : hitIdx) : -1;
          const isNoOp = hitIdx === -1 || hit!.id === block.id || rawIdx === fromIdx || rawIdx === fromIdx + 1;
          latestDropId = isNoOp ? null : (hit?.id ?? null);
          latestDropSide = hit?.side ?? 'bottom';
          setDrag({
            blockId: block.id,
            label: previewText,
            pointerX: ev.clientX,
            pointerY: ev.clientY,
            dropBlockId: latestDropId,
            dropSide: latestDropSide,
          });
        };

        const cleanup = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('keydown', onEsc);
        };

        const onEsc = (ev: KeyboardEvent) => {
          if (ev.key === 'Escape') {
            dragging = false;
            setDrag(null);
            cleanup();
          }
        };

        const onUp = () => {
          cleanup();
          if (!dragging) {
            // Simple click on `⋮⋮` opens the clean Block Action Menu!
            setBlockMenu((curr) =>
              curr.open && curr.blockId === block.id
                ? { open: false, blockId: null, anchor: null }
                : { open: true, blockId: block.id, anchor: anchorBtn }
            );
            return;
          }

          setDrag(null);
          if (!latestDropId || latestDropId === block.id) return;

          const blocks = store.getDocument().blocks;
          const targetIdx = blocks.findIndex((b) => b.id === latestDropId);
          if (targetIdx === -1) return;

          // Exact insert position (moveBlockTo adjusts automatically when moving downward!)
          const rawInsertIdx = latestDropSide === 'bottom' ? targetIdx + 1 : targetIdx;
          store.dispatch({
            ops: [{ type: 'moveBlock', blockId: block.id, parentId: null, index: rawInsertIdx }],
          });
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('keydown', onEsc);
      },
      [readOnly, store]
    );

    // True Enter / Split Handler for EVERY block context!
    const handleBlockEnter = useCallback(
      (blockId: NodeId, split: { before: InlineNode[]; after: InlineNode[]; caretOffset: number }) => {
        const currentDoc = store.getDocument();
        const loc = findBlockLocation(currentDoc.blocks, blockId);
        if (!loc) return;

        const selBefore: AuthorlySelection = {
          type: 'text',
          anchor: { blockId, offset: split.caretOffset },
          head: { blockId, offset: split.caretOffset },
        };

        const parentLoc = loc.parentId ? findBlockLocation(currentDoc.blocks, loc.parentId) : null;

        // 1. Inside a listItem -> create sibling listItem OR exit list cleanly on empty item!
        if (parentLoc?.node.type === 'listItem') {
          const listLoc = parentLoc.parentId ? findBlockLocation(currentDoc.blocks, parentLoc.parentId) : null;
          if (listLoc?.node.type === 'list') {
            const isEmpty = split.before.length === 0 && split.after.length === 0;
            const listItems = listLoc.node.children ?? [];

            if (isEmpty && (parentLoc.node.children?.length ?? 0) === 1) {
              // Empty nested item -> outdent!
              if (listLoc.parentId !== null) {
                const parentListItem = findBlockLocation(currentDoc.blocks, listLoc.parentId);
                const grandList = parentListItem?.parentId ? findBlockLocation(currentDoc.blocks, parentListItem.parentId) : null;
                if (grandList?.node.type === 'list') {
                  scheduleFocus({ blockId, start: 0, end: 0 });
                  store.dispatch({
                    ops: [{ type: 'replaceBlock', blockId: grandList.node.id, node: outdentListItemInList(grandList.node, parentLoc.node.id) }],
                    selectionBefore: selBefore,
                  });
                  return;
                }
              }

              // Empty top-level item -> exit list into a new root Paragraph!
              const exitPara = createParagraph();
              const ops: Operation[] = [];
              if (listItems.length <= 1) {
                ops.push({ type: 'replaceBlock', blockId: listLoc.node.id, node: exitPara });
              } else {
                ops.push({ type: 'deleteBlock', blockId: parentLoc.node.id });
                ops.push({ type: 'insertBlock', parentId: listLoc.parentId, index: listLoc.index + 1, node: exitPara });
              }
              scheduleFocus({ blockId: exitPara.id, start: 0, end: 0 });
              store.dispatch({
                ops,
                selectionBefore: selBefore,
                selectionAfter: { type: 'text', anchor: { blockId: exitPara.id, offset: 0 }, head: { blockId: exitPara.id, offset: 0 } },
              });
              return;
            }

            // Non-empty list item -> split into NEW sibling <li> & focus it at offset 0!
            const itemAlign = typeof parentLoc.node.attrs.align === 'string' ? parentLoc.node.attrs.align : undefined;
            const newPara: BlockNode = { id: createNodeId('p'), type: 'paragraph', attrs: {}, content: split.after };
            const newItem: BlockNode = {
              id: createNodeId('li'),
              type: 'listItem',
              attrs: {
                ...(listLoc.node.attrs.listType === 'check' ? { checked: false } : {}),
                ...(itemAlign ? { align: itemAlign } : {}),
              },
              children: [newPara],
            };
            scheduleFocus({ blockId: newPara.id, start: 0, end: 0 });
            store.dispatch({
              ops: [
                { type: 'replaceInline', blockId, content: split.before },
                { type: 'insertBlock', parentId: listLoc.node.id, index: parentLoc.index + 1, node: newItem },
              ],
              selectionBefore: selBefore,
              selectionAfter: { type: 'text', anchor: { blockId: newPara.id, offset: 0 }, head: { blockId: newPara.id, offset: 0 } },
            });
            return;
          }
        }

        // 2. Inside quote / callout / accordion / toggleHeading -> exit on empty trailing line!
        if (parentLoc && ['quote', 'callout', 'accordion', 'toggleHeading', 'column'].includes(parentLoc.node.type)) {
          const isEmpty = split.before.length === 0 && split.after.length === 0;
          const siblings = parentLoc.node.children ?? [];
          if (isEmpty && loc.index === siblings.length - 1 && parentLoc.node.type !== 'column') {
            const exitPara = createParagraph();
            const ops: Operation[] = [];
            if (siblings.length > 1) {
              ops.push({ type: 'deleteBlock', blockId });
            }
            ops.push({
              type: 'insertBlock',
              parentId: parentLoc.parentId,
              index: parentLoc.index + 1,
              node: exitPara,
            });
            scheduleFocus({ blockId: exitPara.id, start: 0, end: 0 });
            store.dispatch({
              ops,
              selectionBefore: selBefore,
              selectionAfter: { type: 'text', anchor: { blockId: exitPara.id, offset: 0 }, head: { blockId: exitPara.id, offset: 0 } },
            });
            return;
          }
        }

        // 3. Heading or Paragraph -> ALWAYS split cleanly into new Paragraph and focus offset 0!
        const nextAlign =
          loc.node.type === 'paragraph' && typeof loc.node.attrs.align === 'string'
            ? loc.node.attrs.align
            : undefined;
        const nextBlock: BlockNode = {
          id: createNodeId('p'),
          type: 'paragraph',
          attrs: nextAlign ? { align: nextAlign } : {},
          content: split.after,
        };
        scheduleFocus({ blockId: nextBlock.id, start: 0, end: 0 });
        store.dispatch({
          ops: [
            { type: 'replaceInline', blockId, content: split.before },
            { type: 'insertBlock', parentId: loc.parentId, index: loc.index + 1, node: nextBlock },
          ],
          selectionBefore: selBefore,
          selectionAfter: { type: 'text', anchor: { blockId: nextBlock.id, offset: 0 }, head: { blockId: nextBlock.id, offset: 0 } },
        });
      },
      [store, scheduleFocus]
    );

    // True Backspace-at-start Merge / Outdent / Unwrap Handler!
    const handleBackspaceAtStart = useCallback(
      (blockId: NodeId, currentInline: InlineNode[]) => {
        const currentDoc = store.getDocument();
        const loc = findBlockLocation(currentDoc.blocks, blockId);
        if (!loc) return;

        // 1. Heading at start -> convert cleanly to Paragraph keeping text!
        if (loc.node.type === 'heading') {
          scheduleFocus({ blockId, start: 0, end: 0 });
          store.dispatch({
            ops: [{ type: 'replaceBlock', blockId, node: { id: blockId, type: 'paragraph', attrs: {}, content: currentInline } }],
          });
          return;
        }

        const parentLoc = loc.parentId ? findBlockLocation(currentDoc.blocks, loc.parentId) : null;

        // 2. List item at start -> outdent or unwrap to paragraph or merge with prev item!
        if (parentLoc?.node.type === 'listItem') {
          const listLoc = parentLoc.parentId ? findBlockLocation(currentDoc.blocks, parentLoc.parentId) : null;
          if (listLoc?.node.type === 'list') {
            if (parentLoc.index === 0) {
              // First item inside a NESTED list -> outdent up one level instead of breaking list structure!
              if (listLoc.parentId !== null) {
                let rootList = listLoc.node;
                for (const ancId of [...listLoc.ancestors].reverse()) {
                  const anc = findBlockLocation(currentDoc.blocks, ancId);
                  if (anc?.node.type === 'list') rootList = anc.node;
                }
                const nextList = outdentListItemInList(rootList, parentLoc.node.id);
                if (nextList !== rootList) {
                  scheduleFocus({ blockId, start: 0, end: 0 });
                  store.dispatch({ ops: [{ type: 'replaceBlock', blockId: rootList.id, node: nextList }] });
                  return;
                }
              }
              // First top-level list item -> unwrap to paragraph before list (or replace single-item list)
              const para: BlockNode = { id: blockId, type: 'paragraph', attrs: {}, content: currentInline };
              const ops: Operation[] =
                (listLoc.node.children?.length ?? 0) <= 1
                  ? [{ type: 'replaceBlock', blockId: listLoc.node.id, node: para }]
                  : [
                      { type: 'deleteBlock', blockId: parentLoc.node.id },
                      { type: 'insertBlock', parentId: listLoc.parentId, index: listLoc.index, node: para },
                    ];
              scheduleFocus({ blockId, start: 0, end: 0 });
              store.dispatch({ ops });
              return;
            }
            const prevItem = listLoc.node.children?.[parentLoc.index - 1];
            const prevLeafId = prevItem ? getLastEditableLeafId(prevItem) : null;
            const prevLeaf = prevLeafId ? findBlockLocation(currentDoc.blocks, prevLeafId)?.node : null;
            if (prevLeaf && (prevLeaf.type === 'paragraph' || prevLeaf.type === 'heading')) {
              const joinOffset = getInlineLogicalLength(prevLeaf.content ?? []);
              const merged = mergeInlineArrays(prevLeaf.content ?? [], currentInline);
              scheduleFocus({ blockId: prevLeaf.id, start: joinOffset, end: joinOffset });
              store.dispatch({
                ops: [
                  { type: 'replaceInline', blockId: prevLeaf.id, content: merged },
                  { type: 'deleteBlock', blockId: parentLoc.node.id },
                ],
                selectionAfter: { type: 'text', anchor: { blockId: prevLeaf.id, offset: joinOffset }, head: { blockId: prevLeaf.id, offset: joinOffset } },
              });
              return;
            }
          }
        }

        // 3. Do NOT destroy compound containers (tableCell, accordion, callout) from inner Backspace!
        if (parentLoc && ['tableCell', 'accordion', 'toggleHeading', 'callout', 'column'].includes(parentLoc.node.type)) {
          if (loc.index > 0) {
            const prevSib = parentLoc.node.children?.[loc.index - 1];
            if (prevSib && (prevSib.type === 'paragraph' || prevSib.type === 'heading')) {
              const joinOffset = getInlineLogicalLength(prevSib.content ?? []);
              scheduleFocus({ blockId: prevSib.id, start: joinOffset, end: joinOffset });
              store.dispatch({
                ops: [
                  { type: 'replaceInline', blockId: prevSib.id, content: mergeInlineArrays(prevSib.content ?? [], currentInline) },
                  { type: 'deleteBlock', blockId },
                ],
              });
            }
          }
          return;
        }

        // 4. First child of quote -> unwrap quote safely into paragraph keeping text
        if (parentLoc?.node.type === 'quote' && loc.index === 0 && (parentLoc.node.children?.length ?? 0) === 1) {
          scheduleFocus({ blockId, start: 0, end: 0 });
          store.dispatch({
            ops: [{ type: 'replaceBlock', blockId: parentLoc.node.id, node: { id: blockId, type: 'paragraph', attrs: {}, content: currentInline } }],
          });
          return;
        }

        // 5. Root paragraph -> merge into previous editable block (or delete empty when preceded by media/code!)
        if (loc.parentId === null && loc.index > 0) {
          const prevBlock = currentDoc.blocks[loc.index - 1];
          const prevLeafId = getLastEditableLeafId(prevBlock);
          const prevLeaf = findBlockLocation(currentDoc.blocks, prevLeafId)?.node;
          if (prevLeaf && (prevLeaf.type === 'paragraph' || prevLeaf.type === 'heading')) {
            const joinOffset = getInlineLogicalLength(prevLeaf.content ?? []);
            const merged = mergeInlineArrays(prevLeaf.content ?? [], currentInline);
            scheduleFocus({ blockId: prevLeaf.id, start: joinOffset, end: joinOffset });
            store.dispatch({
              ops: [
                { type: 'replaceInline', blockId: prevLeaf.id, content: merged },
                { type: 'deleteBlock', blockId },
              ],
              selectionAfter: { type: 'text', anchor: { blockId: prevLeaf.id, offset: joinOffset }, head: { blockId: prevLeaf.id, offset: joinOffset } },
            });
            return;
          }
          if (currentInline.length === 0) {
            store.dispatch({ ops: [{ type: 'deleteBlock', blockId }] });
            scheduleFocus({ blockId: prevBlock.id, start: 0, end: 0 });
          }
        }
      },
      [store, scheduleFocus]
    );

    // True Tab / Shift+Tab inside Lists & Tables!
    const handleBlockTab = useCallback(
      (blockId: NodeId, shiftKey: boolean, caretOffset: number): boolean => {
        const currentDoc = store.getDocument();
        const loc = findBlockLocation(currentDoc.blocks, blockId);
        if (!loc) return false;
        const parentLoc = loc.parentId ? findBlockLocation(currentDoc.blocks, loc.parentId) : null;

        // Lists: indent / outdent preserving focus & exact caret!
        if (parentLoc?.node.type === 'listItem') {
          const listLoc = parentLoc.parentId ? findBlockLocation(currentDoc.blocks, parentLoc.parentId) : null;
          if (!listLoc || listLoc.node.type !== 'list') return false;
          // Find root-most list ancestor for lossless nested outdent
          let rootList = listLoc.node;
          const walkAncestors = [...listLoc.ancestors].reverse();
          for (const ancId of walkAncestors) {
            const anc = findBlockLocation(currentDoc.blocks, ancId);
            if (anc?.node.type === 'list') rootList = anc.node;
          }
          const nextList = shiftKey
            ? outdentListItemInList(rootList, parentLoc.node.id)
            : indentListItemInList(listLoc.node, parentLoc.node.id);
          const targetListId = shiftKey ? rootList.id : listLoc.node.id;
          scheduleFocus({ blockId, start: caretOffset, end: caretOffset });
          if (nextList !== (shiftKey ? rootList : listLoc.node)) {
            store.dispatch({ ops: [{ type: 'replaceBlock', blockId: targetListId, node: nextList }] });
          }
          return true;
        }

        // Tables: Tab / Shift+Tab navigates cells (and auto-adds new row at end!)
        if (parentLoc?.node.type === 'tableCell') {
          const rowLoc = parentLoc.parentId ? findBlockLocation(currentDoc.blocks, parentLoc.parentId) : null;
          const tableLoc = rowLoc?.parentId ? findBlockLocation(currentDoc.blocks, rowLoc.parentId) : null;
          if (!rowLoc || !tableLoc) return false;

          const cells: NodeId[] = [];
          for (const r of tableLoc.node.children ?? []) {
            for (const c of r.children ?? []) {
              cells.push(getFirstEditableLeafId(c));
            }
          }
          const pos = cells.indexOf(blockId);
          if (pos === -1) return false;
          if (shiftKey && pos > 0) {
            scheduleFocus({ blockId: cells[pos - 1], start: 0, end: 0 });
            applyPendingFocus();
            return true;
          }
          if (!shiftKey && pos < cells.length - 1) {
            scheduleFocus({ blockId: cells[pos + 1], start: 0, end: 0 });
            applyPendingFocus();
            return true;
          }
          if (!shiftKey && pos === cells.length - 1) {
            const nextTable = addTableRow(tableLoc.node);
            const newRow = nextTable.children?.[nextTable.children.length - 1];
            const firstNewCell = newRow?.children?.[0];
            if (firstNewCell) {
              scheduleFocus({ blockId: getFirstEditableLeafId(firstNewCell), start: 0, end: 0 });
            }
            store.dispatch({ ops: [{ type: 'replaceBlock', blockId: tableLoc.node.id, node: nextTable }] });
            return true;
          }
        }
        return false;
      },
      [store, scheduleFocus, applyPendingFocus]
    );

    const handleArrowNavigate = useCallback(
      (blockId: NodeId, dir: 'up' | 'down' | 'left' | 'right'): boolean => {
        const order = collectEditableOrder(store.getDocument().blocks);
        const idx = order.indexOf(blockId);
        if (idx === -1) return false;

        if ((dir === 'up' || dir === 'left') && idx > 0) {
          const targetId = order[idx - 1];
          const el = editableRefs.current.get(targetId);
          const endOffset = dir === 'left' ? (el?.textContent?.length ?? 0) : 0;
          scheduleFocus({ blockId: targetId, start: endOffset, end: endOffset });
          applyPendingFocus();
          return true;
        }
        if ((dir === 'down' || dir === 'right') && idx < order.length - 1) {
          const targetId = order[idx + 1];
          scheduleFocus({ blockId: targetId, start: 0, end: 0 });
          applyPendingFocus();
          return true;
        }
        return false;
      },
      [store, scheduleFocus, applyPendingFocus]
    );

    const handleSelectAllDocument = useCallback(() => {
      const rootIds = store.getDocument().blocks.map((b) => b.id);
      if (rootIds.length === 0) return;
      window.getSelection()?.removeAllRanges();
      setSelectedBlockIds(new Set(rootIds));
      lastSelectedBlockIdRef.current = rootIds[0];
    }, [store]);

    const getOrderedSelectedBlocks = useCallback((): BlockNode[] => {
      if (selectedBlockIds.size === 0) return [];
      return store.getDocument().blocks.filter((b) => selectedBlockIds.has(b.id));
    }, [selectedBlockIds, store]);

    const copyBlocksToSystemClipboard = useCallback(async (blocks: BlockNode[], format: 'rich' | 'markdown' | 'html' = 'rich') => {
      if (blocks.length === 0) return;
      const docSlice: AuthorlyDocument = { schemaVersion: 2, blocks };
      try {
        if (format === 'markdown') {
          await navigator.clipboard.writeText(serializeDocumentToMarkdown(docSlice));
          return;
        }
        if (format === 'html') {
          await navigator.clipboard.writeText(serializeDocumentToHtml(docSlice, { mode: 'publish' }));
          return;
        }
        const plain = extractBlocksPlainText(blocks);
        const html = serializeDocumentToHtml(docSlice, { mode: 'roundtrip' });
        if (typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function') {
          await navigator.clipboard.write([
            new ClipboardItem({
              'text/plain': new Blob([plain], { type: 'text/plain' }),
              'text/html': new Blob([html], { type: 'text/html' }),
            }),
          ]);
        } else {
          await navigator.clipboard.writeText(plain);
        }
      } catch {
        // Clipboard permission denied — ignore silently
      }
    }, []);

    // Unified cross-block Copy / Cut / Paste handler (lossless JSON + HTML + Markdown + Plain + Image files!)
    const extractCrossBlockRange = useCallback((): BlockNode[] | null => {
      const sel = window.getSelection();
      const canvas = canvasRef.current;
      if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !canvas) return null;
      const range = sel.getRangeAt(0);
      if (!canvas.contains(range.commonAncestorContainer)) return null;
      const touched = Array.from(canvas.querySelectorAll<HTMLElement>(':scope > .authorly-block-row')).filter((row) =>
        range.intersectsNode(row)
      );
      if (touched.length < 2) return null;
      const docBlocks = store.getDocument().blocks;
      const ids = new Set(touched.map((r) => r.dataset.authorlyNodeId).filter((v): v is string => Boolean(v)));
      return docBlocks.filter((b) => ids.has(b.id));
    }, [store]);

    const handleCopy = useCallback(
      (e: React.ClipboardEvent<HTMLDivElement>) => {
        const target = e.target as HTMLElement;
        if (target.closest('input, textarea, select')) return;

        if (selectedBlockIds.size > 0) {
          e.preventDefault();
          writeBlocksToClipboard(e.clipboardData, getOrderedSelectedBlocks());
          return;
        }

        const crossBlocks = extractCrossBlockRange();
        if (crossBlocks && crossBlocks.length > 0) {
          e.preventDefault();
          writeBlocksToClipboard(e.clipboardData, crossBlocks);
        }
      },
      [selectedBlockIds, getOrderedSelectedBlocks, extractCrossBlockRange]
    );

    const handleCut = useCallback(
      (e: React.ClipboardEvent<HTMLDivElement>) => {
        if (readOnly) return;
        const target = e.target as HTMLElement;
        if (target.closest('input, textarea, select')) return;

        if (selectedBlockIds.size > 0) {
          e.preventDefault();
          const picked = getOrderedSelectedBlocks();
          writeBlocksToClipboard(e.clipboardData, picked);
          const remaining = store.getDocument().blocks.filter((b) => !selectedBlockIds.has(b.id));
          const ops: Operation[] = picked.map((b) => ({ type: 'deleteBlock', blockId: b.id }));
          if (remaining.length === 0) ops.push({ type: 'insertBlock', parentId: null, index: 0, node: createParagraph() });
          store.dispatch({ ops });
          setSelectedBlockIds(new Set());
          return;
        }

        const crossBlocks = extractCrossBlockRange();
        if (crossBlocks && crossBlocks.length > 0) {
          e.preventDefault();
          writeBlocksToClipboard(e.clipboardData, crossBlocks);
          const pickedIds = new Set(crossBlocks.map((b) => b.id));
          const remaining = store.getDocument().blocks.filter((b) => !pickedIds.has(b.id));
          const ops: Operation[] = crossBlocks.map((b) => ({ type: 'deleteBlock', blockId: b.id }));
          if (remaining.length === 0) ops.push({ type: 'insertBlock', parentId: null, index: 0, node: createParagraph() });
          store.dispatch({ ops });
        }
      },
      [readOnly, selectedBlockIds, getOrderedSelectedBlocks, extractCrossBlockRange, store]
    );

    const handlePaste = useCallback(
      (e: React.ClipboardEvent<HTMLDivElement>) => {
        if (readOnly) return;
        const target = e.target as HTMLElement;
        if (target.closest('input, textarea, select')) return;

        // 1. OS clipboard image files -> insert uploaded / local Image block!
        const imageFile = Array.from(e.clipboardData.files ?? []).find((f) => f.type.startsWith('image/'));
        if (imageFile) {
          e.preventDefault();
          const adapter = uploadAdapter ?? createLocalDataUrlAdapter();
          const anchorId = activeBlockIdRef.current ?? store.getDocument().blocks[store.getDocument().blocks.length - 1]?.id;
          void adapter.upload(imageFile, { kind: 'image', filename: imageFile.name }).then((res) => {
            focusAndInsert(
              createDefaultBlock('image', {
                src: res.url,
                alt: imageFile.name.replace(/\.[^.]+$/, ''),
                provider: res.provider,
                publicId: res.publicId,
                width: res.width,
                height: res.height,
              }),
              anchorId
            );
          });
          return;
        }

        // 2. Replace active multi-block selection cleanly with pasted blocks!
        if (selectedBlockIds.size > 0) {
          const pasted = readBlocksFromClipboard(e.clipboardData).map((b) => cloneBlockWithNewIds(b));
          if (pasted.length === 0) return;
          e.preventDefault();
          const blocks = store.getDocument().blocks;
          const firstIdx = blocks.findIndex((b) => selectedBlockIds.has(b.id));
          const ops: Operation[] = Array.from(selectedBlockIds).map((id) => ({ type: 'deleteBlock', blockId: id }));
          pasted.forEach((node, offset) => {
            ops.push({ type: 'insertBlock', parentId: null, index: Math.max(0, firstIdx) + offset, node });
          });
          const last = pasted[pasted.length - 1];
          const leafId = getFirstEditableLeafId(last);
          scheduleFocus({ blockId: leafId, start: getInlineLogicalLength(last.content ?? []), end: getInlineLogicalLength(last.content ?? []) });
          store.dispatch({ ops });
          setSelectedBlockIds(new Set());
          return;
        }

        // 3. Inside an editable block: check for structured Authorly JSON / HTML / Markdown / multi-line paste!
        const pastedBlocks = readBlocksFromClipboard(e.clipboardData).map((b) => cloneBlockWithNewIds(b));
        if (pastedBlocks.length === 0) return;

        const hasCustom = Boolean(e.clipboardData.getData('application/x-authorly+json'));
        const html = e.clipboardData.getData('text/html');
        const plain = e.clipboardData.getData('text/plain');
        const isPlainSingleLine =
          !hasCustom &&
          !html.trim() &&
          !plain.includes('\n') &&
          pastedBlocks.length === 1 &&
          pastedBlocks[0].type === 'paragraph' &&
          (pastedBlocks[0].content ?? []).every((n) => n.type === 'text' && (!n.marks || n.marks.length === 0));

        const activeId = activeBlockIdRef.current;
        const loc = activeId ? findBlockLocation(store.getDocument().blocks, activeId) : null;
        if (!loc) return;

        e.preventDefault();

        const el = editableRefs.current.get(loc.node.id);
        const offsets = el ? getDomSelectionOffsets(el) : { start: 0, end: 0, collapsed: true };
        const currentInline = loc.node.content ?? [];
        const safeStart = offsets?.start ?? getInlineLogicalLength(currentInline);
        const safeEnd = offsets?.end ?? safeStart;

        // Simple single-line unformatted text -> splice inline in 1 Undoable op!
        if (isPlainSingleLine) {
          const textToInsert = plain;
          const before = splitInlineAtOffset(currentInline, safeStart).before;
          const after = splitInlineAtOffset(currentInline, safeEnd).after;
          const merged = normalizeInlineNodes([...before, { type: 'text', text: textToInsert }, ...after]);
          const caretAfter = safeStart + textToInsert.length;
          scheduleFocus({ blockId: loc.node.id, start: caretAfter, end: caretAfter });
          store.dispatch({
            ops: [{ type: 'replaceInline', blockId: loc.node.id, content: merged }],
          });
          return;
        }

        // Single inline-formatted paragraph pasted inside an existing paragraph -> splice inline preserving marks!
        if (
          pastedBlocks.length === 1 &&
          pastedBlocks[0].type === 'paragraph' &&
          (loc.node.type === 'paragraph' || loc.node.type === 'heading') &&
          !hasCustom
        ) {
          const inlinePaste = pastedBlocks[0].content ?? [];
          const before = splitInlineAtOffset(currentInline, safeStart).before;
          const after = splitInlineAtOffset(currentInline, safeEnd).after;
          const merged = normalizeInlineNodes([...before, ...inlinePaste, ...after]);
          const caretAfter = safeStart + getInlineLogicalLength(inlinePaste);
          scheduleFocus({ blockId: loc.node.id, start: caretAfter, end: caretAfter });
          store.dispatch({
            ops: [{ type: 'replaceInline', blockId: loc.node.id, content: merged }],
          });
          return;
        }

        // Multi-block / rich HTML / Markdown / Authorly JSON paste -> split current block & insert blocks cleanly!
        const before = splitInlineAtOffset(currentInline, safeStart).before;
        const after = splitInlineAtOffset(currentInline, safeEnd).after;
        const isCurrentEmpty = before.length === 0 && after.length === 0 && loc.node.type === 'paragraph';
        const ops: Operation[] = [];

        if (isCurrentEmpty) {
          ops.push({ type: 'replaceBlock', blockId: loc.node.id, node: pastedBlocks[0] });
          pastedBlocks.slice(1).forEach((b, i) => {
            ops.push({ type: 'insertBlock', parentId: loc.parentId, index: loc.index + 1 + i, node: b });
          });
        } else {
          ops.push({ type: 'replaceInline', blockId: loc.node.id, content: before });
          const trailing: BlockNode[] =
            after.length > 0 ? [{ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: after }] : [];
          [...pastedBlocks, ...trailing].forEach((b, i) => {
            ops.push({ type: 'insertBlock', parentId: loc.parentId, index: loc.index + 1 + i, node: b });
          });
        }

        const lastPasted = pastedBlocks[pastedBlocks.length - 1];
        const focusLeaf = getLastEditableLeafId(lastPasted);
        const focusLeafNode = lastPasted.type === 'paragraph' || lastPasted.type === 'heading' ? lastPasted : null;
        const endOff = focusLeafNode ? getInlineLogicalLength(focusLeafNode.content ?? []) : 0;
        scheduleFocus({ blockId: focusLeaf, start: endOff, end: endOff });
        store.dispatch({ ops });
      },
      [readOnly, uploadAdapter, selectedBlockIds, store, focusAndInsert, scheduleFocus]
    );

    // Single centralized keyboard shortcut handler (zero double undo/redo!)
    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (key === 'escape') {
        if (slash.open) {
          setSlash(CLOSED_SLASH);
          return;
        }
        if (selectedBlockIds.size > 0) {
          setSelectedBlockIds(new Set());
          return;
        }
      }

      // Multi-block selection Delete / Backspace
      if (!readOnly && selectedBlockIds.size > 0 && !mod && (e.key === 'Delete' || e.key === 'Backspace')) {
        const target = e.target as HTMLElement;
        if (!target.closest('[contenteditable="true"], input, textarea')) {
          e.preventDefault();
          const remaining = store.getDocument().blocks.filter((b) => !selectedBlockIds.has(b.id));
          const ops: Operation[] = Array.from(selectedBlockIds).map((id) => ({ type: 'deleteBlock', blockId: id }));
          if (remaining.length === 0) ops.push({ type: 'insertBlock', parentId: null, index: 0, node: createParagraph() });
          store.dispatch({ ops });
          setSelectedBlockIds(new Set());
          return;
        }
      }

      if (!mod) return;

      if (key === 's' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        void triggerSave();
        return;
      }

      if (readOnly) return;

      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        store.undo();
        return;
      }
      if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        e.stopPropagation();
        store.redo();
        return;
      }
      if (key === 'd') {
        e.preventDefault();
        if (selectedBlockIds.size > 0) {
          const blocks = store.getDocument().blocks;
          const picked = blocks.filter((b) => selectedBlockIds.has(b.id));
          const lastIdx = blocks.reduce((max, b, i) => (selectedBlockIds.has(b.id) ? i : max), -1);
          const ops: Operation[] = picked.map((b, i) => ({
            type: 'insertBlock',
            parentId: null,
            index: lastIdx + 1 + i,
            node: cloneBlockWithNewIds(b),
          }));
          store.dispatch({ ops });
          return;
        }
        const blockId = activeBlockIdRef.current;
        if (blockId) executeAuthorlyCommand(store, 'duplicateBlock', { blockId });
        return;
      }
      // Ctrl+Shift+ArrowUp / ArrowDown moves active block smoothly!
      if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        const blockId = activeBlockIdRef.current;
        if (blockId) {
          e.preventDefault();
          executeAuthorlyCommand(store, e.key === 'ArrowUp' ? 'moveBlockUp' : 'moveBlockDown', { blockId });
          return;
        }
      }
      // Ctrl+] / Ctrl+[ indent / outdent list items!
      if (e.key === ']' || e.key === '[') {
        const blockId = activeBlockIdRef.current;
        if (blockId && handleBlockTab(blockId, e.key === '[', 0)) {
          e.preventDefault();
          return;
        }
      }
      if (key === 'b') { e.preventDefault(); handleInlineFormat('bold'); return; }
      if (key === 'i') { e.preventDefault(); handleInlineFormat('italic'); return; }
      if (key === 'u') { e.preventDefault(); handleInlineFormat('underline'); return; }
      if (key === 'e') { e.preventDefault(); handleInlineFormat('code'); return; }
      if (e.shiftKey && key === 's') { e.preventDefault(); handleInlineFormat('strikethrough'); return; }

      const blockId = activeBlockIdRef.current;
      if (!blockId) return;

      if (/^[1-6]$/.test(key)) {
        e.preventDefault();
        transformAndFocus(blockId, 'heading', { level: Number(key) as HeadingLevel });
      } else if (key === '0') {
        e.preventDefault();
        transformAndFocus(blockId, 'paragraph');
      } else if (e.shiftKey && key === '8') {
        e.preventDefault();
        transformAndFocus(blockId, 'list', { listType: 'bullet' });
      } else if (e.shiftKey && key === '7') {
        e.preventDefault();
        transformAndFocus(blockId, 'list', { listType: 'ordered' });
      } else if (e.shiftKey && key === '9') {
        e.preventDefault();
        transformAndFocus(blockId, 'list', { listType: 'check' });
      } else if (e.shiftKey && key === 'c') {
        e.preventDefault();
        transformAndFocus(blockId, 'code');
      } else if (e.shiftKey && (key === '.' || key === '>')) {
        e.preventDefault();
        transformAndFocus(blockId, 'quote');
      } else if (e.shiftKey && (key === '-' || key === '_')) {
        e.preventDefault();
        focusAndInsert(createDefaultBlock('divider'), blockId);
      }
    };

    const handleTypingChange = useCallback(
      (blockId: NodeId, content: InlineNode[], opts: { breakGroup: boolean; caretOffset: number }) => {
        if (opts.breakGroup) typingWordSeqRef.current += 1;
        const groupKey = `typing:${blockId}:${typingWordSeqRef.current}`;
        if (groupKey !== lastTypingGroupKeyRef.current) {
          lastTypingGroupKeyRef.current = groupKey;
          const prevOffset = Math.max(0, opts.caretOffset - 1);
          typingBurstStartSelRef.current = {
            type: 'text',
            anchor: { blockId, offset: prevOffset },
            head: { blockId, offset: prevOffset },
          };
        }
        skipNextDomSyncRef.current = true;
        store.dispatch({
          ops: [{ type: 'replaceInline', blockId, content }],
          groupKey,
          selectionBefore: typingBurstStartSelRef.current,
          selectionAfter: { type: 'text', anchor: { blockId, offset: opts.caretOffset }, head: { blockId, offset: opts.caretOffset } },
        });
      },
      [store]
    );

    const updateAttrs = (blockId: NodeId, attrs: Record<string, unknown>) => {
      skipNextDomSyncRef.current = true;
      store.dispatch({
        ops: [{ type: 'updateBlockAttrs', blockId, attrs }],
        groupKey: `attrs:${blockId}:${Object.keys(attrs).sort().join(',')}`,
      });
    };

    const renderNode = (block: BlockNode, isRoot = false): React.ReactNode => {
      const focusBlock = () => {
        activeBlockIdRef.current = block.id;
        setActiveBlockId(block.id);
      };

      const renderChildren = () => (block.children ?? []).map((child) => renderNode(child, false));

      let inner: React.ReactNode;
      switch (block.type) {
        case 'paragraph':
          inner = (
            <EditableInline
              blockId={block.id}
              tag="p"
              content={block.content ?? []}
              syncVersion={syncVersion}
              placeholder={isRoot && doc.blocks.length === 1 ? placeholder : ''}
              className={`authorly-p${block.attrs.variant && block.attrs.variant !== 'default' ? ` authorly-p-${String(block.attrs.variant)}` : ''}`}
              style={{
                textAlign: typeof block.attrs.align === 'string' ? (block.attrs.align as TextAlign) : undefined,
                backgroundColor: typeof block.attrs.tint === 'string' ? block.attrs.tint : undefined,
              }}
              readOnly={readOnly}
              isSlashOpen={slash.open && slash.mode === 'inline' && slash.blockId === block.id}
              registerEditable={registerEditable}
              onFocus={focusBlock}
              onChange={(next, opts) => handleTypingChange(block.id, next, opts)}
              onEnter={(split) => handleBlockEnter(block.id, split)}
              onBackspaceAtStart={(curr) => handleBackspaceAtStart(block.id, curr)}
              onTab={(shiftKey, offset) => handleBlockTab(block.id, shiftKey, offset)}
              onArrowNavigate={(dir) => handleArrowNavigate(block.id, dir)}
              onSlashStateChange={(match: SlashQueryMatch | null, caretRect: DOMRect | null) => {
                if (!match || !caretRect) {
                  setSlash((s) => (s.mode === 'inline' && s.blockId === block.id ? CLOSED_SLASH : s));
                  return;
                }
                const snapRect = caretRect;
                setSlash((prev) => ({
                  open: true,
                  mode: 'inline',
                  blockId: block.id,
                  query: match.query,
                  slashStart: match.slashStart,
                  caretEnd: match.caretEnd,
                  activeIndex:
                    prev.open && prev.mode === 'inline' && prev.blockId === block.id && prev.query === match.query
                      ? prev.activeIndex
                      : 0,
                  anchor: { getBoundingClientRect: () => snapRect },
                }));
              }}
              onSlashKeyDown={handleSlashKeyDown}
              onMarkdownRule={(replacement) => {
                const nextNode: BlockNode = { ...replacement, id: block.id };
                const leafId = getFirstEditableLeafId(nextNode);
                scheduleFocus({ blockId: leafId, start: 0, end: 0 });
                store.dispatch({ ops: [{ type: 'replaceBlock', blockId: block.id, node: nextNode }] });
              }}
              onInlineMarkdownCommit={(next, caretAfter) => {
                typingWordSeqRef.current += 1;
                scheduleFocus({ blockId: block.id, start: caretAfter, end: caretAfter });
                store.dispatch({
                  ops: [{ type: 'replaceInline', blockId: block.id, content: next }],
                });
              }}
              onSelectAllBlock={handleSelectAllDocument}
            />
          );
          break;

        case 'heading': {
          const level = Math.min(6, Math.max(1, Number(block.attrs.level) || 2)) as HeadingLevel;
          inner = (
            <EditableInline
              blockId={block.id}
              tag={`h${level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'}
              content={block.content ?? []}
              syncVersion={syncVersion}
              placeholder={`Heading ${level}`}
              className={`authorly-h authorly-h${level}`}
              style={{ textAlign: typeof block.attrs.align === 'string' ? (block.attrs.align as TextAlign) : undefined }}
              readOnly={readOnly}
              allowMarkdownRules={false}
              registerEditable={registerEditable}
              onFocus={focusBlock}
              onChange={(next, opts) => handleTypingChange(block.id, next, opts)}
              onEnter={(split) => handleBlockEnter(block.id, split)}
              onBackspaceAtStart={(curr) => handleBackspaceAtStart(block.id, curr)}
              onArrowNavigate={(dir) => handleArrowNavigate(block.id, dir)}
              onInlineMarkdownCommit={(next, caretAfter) => {
                scheduleFocus({ blockId: block.id, start: caretAfter, end: caretAfter });
                store.dispatch({ ops: [{ type: 'replaceInline', blockId: block.id, content: next }] });
              }}
              onSelectAllBlock={handleSelectAllDocument}
            />
          );
          break;
        }

        case 'toggleHeading':
          inner = (
            <AccordionBlockView block={block} readOnly={readOnly} isToggleHeading onUpdateAttrs={(a) => updateAttrs(block.id, a)}>
              {renderChildren()}
              {!readOnly && (
                <button
                  type="button"
                  className="authorly-container-add-btn"
                  onClick={() => {
                    const p = createParagraph();
                    scheduleFocus({ blockId: p.id, start: 0, end: 0 });
                    store.dispatch({ ops: [{ type: 'insertBlock', parentId: block.id, index: (block.children ?? []).length, node: p }] });
                  }}
                >
                  <Plus size={12} aria-hidden="true" />
                  Add block inside
                </button>
              )}
            </AccordionBlockView>
          );
          break;

        case 'accordion':
          inner = (
            <AccordionBlockView block={block} readOnly={readOnly} onUpdateAttrs={(a) => updateAttrs(block.id, a)}>
              {renderChildren()}
              {!readOnly && (
                <button
                  type="button"
                  className="authorly-container-add-btn"
                  onClick={() => {
                    const p = createParagraph();
                    scheduleFocus({ blockId: p.id, start: 0, end: 0 });
                    store.dispatch({ ops: [{ type: 'insertBlock', parentId: block.id, index: (block.children ?? []).length, node: p }] });
                  }}
                >
                  <Plus size={12} aria-hidden="true" />
                  Add block inside
                </button>
              )}
            </AccordionBlockView>
          );
          break;

        case 'quote': {
          const quoteAlign = typeof block.attrs.align === 'string' ? (block.attrs.align as TextAlign) : undefined;
          inner = (
            <blockquote
              className="authorly-quote"
              data-authorly-align={quoteAlign}
              style={quoteAlign ? { textAlign: quoteAlign } : undefined}
            >
              {renderChildren()}
              {!readOnly ? (
                <div className="authorly-quote-cite-row">
                  <span aria-hidden="true">—</span>
                  <input
                    type="text"
                    name={`quote-cite-${block.id}`}
                    className="authorly-quote-cite-input"
                    placeholder="Add citation (optional)…"
                    value={String(block.attrs.citation ?? '')}
                    aria-label="Quote citation"
                    onChange={(e) => updateAttrs(block.id, { citation: e.target.value })}
                  />
                </div>
              ) : (
                typeof block.attrs.citation === 'string' && block.attrs.citation.trim() && (
                  <cite className="authorly-quote-citation">{block.attrs.citation}</cite>
                )
              )}
            </blockquote>
          );
          break;
        }

        case 'list': {
          const listType = block.attrs.listType === 'ordered' ? 'ordered' : block.attrs.listType === 'check' ? 'check' : 'bullet';
          const ListTag = listType === 'ordered' ? 'ol' : 'ul';
          const start = listType === 'ordered' && typeof block.attrs.start === 'number' && block.attrs.start !== 1 ? block.attrs.start : undefined;
          const progress = listType === 'check' ? getChecklistProgress(block) : null;
          const listAlign = typeof block.attrs.align === 'string' ? (block.attrs.align as TextAlign) : undefined;
          const listEl = (
            <ListTag
              start={start}
              className={`authorly-list authorly-list-${listType}`}
              data-authorly-align={listAlign}
              style={listAlign ? { textAlign: listAlign } : undefined}
            >
              {(block.children ?? []).map((item) => {
                const checked = Boolean(item.attrs.checked);
                const itemAlign = typeof item.attrs.align === 'string' ? (item.attrs.align as TextAlign) : undefined;
                if (listType === 'check') {
                  return (
                    <li
                      key={item.id}
                      className={`authorly-checklist-item${checked ? ' authorly-checked' : ''}`}
                      data-authorly-align={itemAlign}
                      style={itemAlign ? { textAlign: itemAlign } : undefined}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={readOnly}
                        aria-label="Toggle task item"
                        onChange={() => {
                          executeAuthorlyCommand(store, 'toggleChecklistItem', { listId: block.id, itemId: item.id });
                        }}
                      />
                      <div className="authorly-checklist-body">
                        {(item.children ?? []).map((c) => renderNode(c, false))}
                      </div>
                    </li>
                  );
                }
                return (
                  <li
                    key={item.id}
                    className="authorly-list-item"
                    data-authorly-align={itemAlign}
                    style={itemAlign ? { textAlign: itemAlign } : undefined}
                  >
                    {(item.children ?? []).map((c) => renderNode(c, false))}
                  </li>
                );
              })}
            </ListTag>
          );
          inner = progress && progress.total > 0 ? (
            <>
              <div className="authorly-checklist-progress" data-authorly-align={listAlign}>
                {progress.completed}/{progress.total} completed
              </div>
              {listEl}
            </>
          ) : (
            listEl
          );
          break;
        }

        case 'code':
          inner = (
            <CodeBlockView
              block={block}
              readOnly={readOnly}
              onUpdateAttrs={(a) => updateAttrs(block.id, a)}
              onExitBelow={() => focusAndInsert(createParagraph(), block.id)}
            />
          );
          break;

        case 'callout':
          inner = (
            <CalloutHeaderView block={block} readOnly={readOnly} theme={resolvedTheme} onUpdateAttrs={(a) => updateAttrs(block.id, a)}>
              {renderChildren()}
              {!readOnly && (
                <button
                  type="button"
                  className="authorly-container-add-btn"
                  onClick={() => {
                    const p = createParagraph();
                    scheduleFocus({ blockId: p.id, start: 0, end: 0 });
                    store.dispatch({ ops: [{ type: 'insertBlock', parentId: block.id, index: (block.children ?? []).length, node: p }] });
                  }}
                >
                  <Plus size={12} aria-hidden="true" />
                  Add block inside
                </button>
              )}
            </CalloutHeaderView>
          );
          break;

        case 'table': {
          const rows = block.children ?? [];
          const hasHeaderRow = block.attrs.hasHeaderRow !== false;
          const striped = Boolean(block.attrs.striped);
          const colCount = getTableColumnCount(block);
          const headRows = hasHeaderRow && rows.length > 0 ? [rows[0]] : [];
          const bodyRows = hasHeaderRow && rows.length > 0 ? rows.slice(1) : rows;

          const renderTableRow = (row: BlockNode, rIdx: number, isHeader: boolean) => (
            <tr key={row.id}>
              {(row.children ?? []).map((cell, cIdx) => {
                const CellTag = isHeader || cell.attrs.header ? 'th' : 'td';
                const cellAlign = typeof cell.attrs.align === 'string' ? (cell.attrs.align as TextAlign) : undefined;
                const cellBg = typeof cell.attrs.bgColor === 'string' ? cell.attrs.bgColor : undefined;
                const cellValign = typeof cell.attrs.valign === 'string' ? (cell.attrs.valign as React.CSSProperties['verticalAlign']) : undefined;
                return (
                  <CellTag
                    key={cell.id}
                    colSpan={typeof cell.attrs.colSpan === 'number' && cell.attrs.colSpan > 1 ? cell.attrs.colSpan : undefined}
                    rowSpan={typeof cell.attrs.rowSpan === 'number' && cell.attrs.rowSpan > 1 ? cell.attrs.rowSpan : undefined}
                    scope={CellTag === 'th' ? (isHeader ? 'col' : 'row') : undefined}
                    data-authorly-align={cellAlign}
                    style={{
                      textAlign: cellAlign,
                      backgroundColor: cellBg,
                      verticalAlign: cellValign,
                    }}
                    onFocusCapture={() => {
                      activeTableCellRef.current = { tableId: block.id, row: rIdx, col: cIdx };
                    }}
                  >
                    {(cell.children ?? []).map((c) => renderNode(c, false))}
                  </CellTag>
                );
              })}
            </tr>
          );

          inner = (
            <div className="authorly-table-scroll">
              <table className={`authorly-table${striped ? ' authorly-table-striped' : ''}`}>
                {headRows.length > 0 && <thead>{headRows.map((r, i) => renderTableRow(r, i, true))}</thead>}
                {bodyRows.length > 0 && (
                  <tbody>{bodyRows.map((r, i) => renderTableRow(r, hasHeaderRow ? i + 1 : i, false))}</tbody>
                )}
              </table>
              {!readOnly && (
                <TableToolbarView
                  hasHeaderRow={hasHeaderRow}
                  striped={striped}
                  rowCount={rows.length}
                  colCount={colCount}
                  onAddRow={() => {
                    const after = activeTableCellRef.current?.tableId === block.id ? activeTableCellRef.current.row : undefined;
                    store.dispatch({ ops: [{ type: 'replaceBlock', blockId: block.id, node: addTableRow(block, after) }] });
                  }}
                  onDeleteRow={() => {
                    const idx = activeTableCellRef.current?.tableId === block.id ? activeTableCellRef.current.row : rows.length - 1;
                    const next = deleteTableRow(block, idx);
                    if (next !== block) store.dispatch({ ops: [{ type: 'replaceBlock', blockId: block.id, node: next }] });
                  }}
                  onAddCol={() => {
                    const after = activeTableCellRef.current?.tableId === block.id ? activeTableCellRef.current.col : undefined;
                    store.dispatch({ ops: [{ type: 'replaceBlock', blockId: block.id, node: addTableColumn(block, after) }] });
                  }}
                  onDeleteCol={() => {
                    const idx = activeTableCellRef.current?.tableId === block.id ? activeTableCellRef.current.col : colCount - 1;
                    const next = deleteTableColumn(block, idx);
                    if (next !== block) store.dispatch({ ops: [{ type: 'replaceBlock', blockId: block.id, node: next }] });
                  }}
                  onToggleHeader={() => {
                    store.dispatch({ ops: [{ type: 'replaceBlock', blockId: block.id, node: toggleTableHeaderRow(block) }] });
                  }}
                  onToggleStriped={() => updateAttrs(block.id, { striped: !striped })}
                />
              )}
            </div>
          );
          break;
        }

        case 'columns': {
          const cols = block.children ?? [];
          inner = (
            <div className="authorly-columns-wrapper">
              <div className={`authorly-columns authorly-gap-${String(block.attrs.gap ?? 'md')}`} data-authorly-stack="true">
                {cols.map((col) => (
                  <div key={col.id} className="authorly-column">
                    {(col.children ?? []).map((c) => renderNode(c, false))}
                    {!readOnly && (
                      <button
                        type="button"
                        className="authorly-container-add-btn"
                        onClick={() => {
                          const p = createParagraph();
                          scheduleFocus({ blockId: p.id, start: 0, end: 0 });
                          store.dispatch({ ops: [{ type: 'insertBlock', parentId: col.id, index: (col.children ?? []).length, node: p }] });
                        }}
                      >
                        <Plus size={12} aria-hidden="true" />
                        Add
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {!readOnly && (
                <div className="authorly-columns-toolbar authorly-hover-controls" role="toolbar" aria-label="Column layout controls">
                  <button
                    type="button"
                    className="authorly-btn authorly-btn-sm"
                    disabled={cols.length >= 4}
                    onClick={() => {
                      const nextCount = Math.min(4, cols.length + 1);
                      const width = Math.round((100 / nextCount) * 100) / 100;
                      const newCol: BlockNode = { id: createNodeId('col'), type: 'column', attrs: { width }, children: [createParagraph()] };
                      store.dispatch({
                        ops: [
                          {
                            type: 'replaceBlock',
                            blockId: block.id,
                            node: {
                              ...block,
                              attrs: { ...block.attrs, count: nextCount },
                              children: [...cols.map((c) => ({ ...c, attrs: { ...c.attrs, width } })), newCol],
                            },
                          },
                        ],
                      });
                    }}
                  >
                    <Plus size={12} aria-hidden="true" />
                    Column
                  </button>
                  <button
                    type="button"
                    className="authorly-btn authorly-btn-sm"
                    disabled={cols.length <= 2}
                    onClick={() => {
                      const nextCols = cols.slice(0, -1);
                      const width = Math.round((100 / nextCols.length) * 100) / 100;
                      store.dispatch({
                        ops: [
                          {
                            type: 'replaceBlock',
                            blockId: block.id,
                            node: {
                              ...block,
                              attrs: { ...block.attrs, count: nextCols.length },
                              children: nextCols.map((c) => ({ ...c, attrs: { ...c.attrs, width } })),
                            },
                          },
                        ],
                      });
                    }}
                  >
                    Remove Column
                  </button>
                </div>
              )}
            </div>
          );
          break;
        }

        case 'divider':
          inner = <DividerBlockView block={block} readOnly={readOnly} onUpdateAttrs={(a) => updateAttrs(block.id, a)} />;
          break;

        case 'image':
          inner = (
            <ImageBlockView
              block={block}
              readOnly={readOnly}
              theme={resolvedTheme}
              uploadAdapter={uploadAdapter}
              onUpdateAttrs={(a) => updateAttrs(block.id, a)}
              onDelete={() => executeAuthorlyCommand(store, 'deleteBlock', { blockId: block.id })}
            />
          );
          break;

        case 'video':
          inner = (
            <VideoBlockView
              block={block}
              readOnly={readOnly}
              theme={resolvedTheme}
              onUpdateAttrs={(a) => updateAttrs(block.id, a)}
              onDelete={() => executeAuthorlyCommand(store, 'deleteBlock', { blockId: block.id })}
            />
          );
          break;

        case 'linkPreview':
          inner = (
            <LinkPreviewBlockView
              block={block}
              readOnly={readOnly}
              theme={resolvedTheme}
              fetchLinkPreview={(url, sig) => linkPreviewClient.fetch(url, sig)}
              onUpdateAttrs={(a) => updateAttrs(block.id, a)}
              onDelete={() => executeAuthorlyCommand(store, 'deleteBlock', { blockId: block.id })}
            />
          );
          break;

        case 'excalidraw':
          inner = (
            <ExcalidrawBlockView
              block={block}
              readOnly={readOnly}
              theme={resolvedTheme}
              uploadAdapter={uploadAdapter}
              onUpdateAttrs={(a) => updateAttrs(block.id, a)}
              onDelete={() => executeAuthorlyCommand(store, 'deleteBlock', { blockId: block.id })}
            />
          );
          break;

        case 'math':
          inner = <MathBlockView block={block} readOnly={readOnly} onUpdateAttrs={(a) => updateAttrs(block.id, a)} />;
          break;

        case 'mermaid':
          inner = <MermaidBlockView block={block} readOnly={readOnly} theme={resolvedTheme} onUpdateAttrs={(a) => updateAttrs(block.id, a)} />;
          break;

        default:
          inner = (
            <EditableInline
              blockId={block.id}
              tag="div"
              content={block.content ?? []}
              syncVersion={syncVersion}
              readOnly={readOnly}
              registerEditable={registerEditable}
              onFocus={focusBlock}
              onChange={(next, opts) => handleTypingChange(block.id, next, opts)}
              onEnter={(split) => handleBlockEnter(block.id, split)}
              onBackspaceAtStart={(curr) => handleBackspaceAtStart(block.id, curr)}
              onArrowNavigate={(dir) => handleArrowNavigate(block.id, dir)}
            />
          );
      }

      if (!isRoot) {
        const isNestedMenuOpen = blockMenu.open && blockMenu.blockId === block.id;
        return (
          <div
            key={block.id}
            className="authorly-nested-row"
            data-authorly-node-id={block.id}
            data-menu-open={isNestedMenuOpen ? 'true' : undefined}
            onClick={(e) => {
              e.stopPropagation();
              focusBlock();
            }}
          >
            {!readOnly && effectivePreset !== 'headless' && (
              <div className="authorly-nested-gutter">
                <button
                  type="button"
                  className="authorly-btn authorly-btn-sm"
                  aria-label="Nested block options"
                  title="Block options (Turn into, Duplicate, Move, Delete)"
                  aria-haspopup="menu"
                  aria-expanded={isNestedMenuOpen}
                  onClick={(e) => {
                    e.stopPropagation();
                    const anchor = e.currentTarget;
                    setBlockMenu((curr) =>
                      curr.open && curr.blockId === block.id
                        ? { open: false, blockId: null, anchor: null }
                        : { open: true, blockId: block.id, anchor }
                    );
                  }}
                >
                  <GripVertical size={12} aria-hidden="true" />
                </button>
              </div>
            )}
            {inner}
          </div>
        );
      }

      const isDragging = drag?.blockId === block.id;
      const isDropTop = drag !== null && drag.dropBlockId === block.id && drag.dropSide === 'top' && drag.blockId !== block.id;
      const isDropBottom = drag !== null && drag.dropBlockId === block.id && drag.dropSide === 'bottom' && drag.blockId !== block.id;
      const isSelected = selectedBlockIds.has(block.id);
      const isMenuOpen = blockMenu.open && blockMenu.blockId === block.id;

      return (
        <div
          key={block.id}
          className="authorly-block-row"
          data-authorly-node-id={block.id}
          data-block-type={block.type}
          data-dragging={isDragging ? 'true' : undefined}
          data-selected={isSelected ? 'true' : undefined}
          data-menu-open={isMenuOpen ? 'true' : undefined}
        >
          {isDropTop && <div className="authorly-drop-line authorly-drop-line-top" aria-hidden="true" />}

          {!readOnly && effectivePreset !== 'headless' && (
            <div className="authorly-block-gutter-left">
              <button
                type="button"
                className="authorly-btn authorly-btn-sm"
                aria-label="Insert block below"
                title="Insert block below"
                onClick={(e) => {
                  setSlash({
                    open: true,
                    mode: 'button',
                    blockId: block.id,
                    query: '',
                    slashStart: 0,
                    caretEnd: 0,
                    activeIndex: 0,
                    anchor: e.currentTarget,
                  });
                }}
              >
                <Plus size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="authorly-btn authorly-btn-sm authorly-drag-handle"
                aria-label="Drag to reorder or click for block actions"
                title="Drag to reorder · Click for options · Shift+Click to select"
                aria-haspopup="menu"
                aria-expanded={isMenuOpen}
                onPointerDown={(e) => startHandlePointerDown(e, block)}
              >
                <GripVertical size={14} aria-hidden="true" />
              </button>
            </div>
          )}

          {inner}

          {isDropBottom && <div className="authorly-drop-line authorly-drop-line-bottom" aria-hidden="true" />}
        </div>
      );
    };

    const toolbarEl = showToolbar ? (
      <Toolbar
        preset={effectivePreset}
        position={toolbarPosition === 'bottom' ? 'bottom' : 'top'}
        readOnly={readOnly}
        theme={resolvedTheme}
        canUndo={canUndo}
        canRedo={canRedo}
        activeAlign={
          selectedBlockIds.size > 0
            ? getEffectiveBlockAlign(doc.blocks, Array.from(selectedBlockIds)[0])
            : activeBlockId
              ? getEffectiveBlockAlign(doc.blocks, activeBlockId)
              : 'left'
        }
        onUndo={() => store.undo()}
        onRedo={() => store.redo()}
        onInlineFormat={handleInlineFormat}
        onInsertBlock={(type, attrs) => api.insertBlock(type, attrs)}
        onSetHeading={(level) => {
          const targetId = savedSelectionRef.current?.blockId ?? activeBlockIdRef.current ?? doc.blocks[0]?.id;
          if (targetId) transformAndFocus(targetId, 'heading', { level });
        }}
        onSetAlign={(align) => {
          if (selectedBlockIds.size > 0) {
            const ops: Operation[] = [];
            for (const id of selectedBlockIds) {
              const loc = findBlockLocation(store.getDocument().blocks, id);
              if (!loc) continue;
              if (['code', 'divider', 'math', 'mermaid', 'columns', 'column', 'table', 'tableRow', 'linkPreview'].includes(loc.node.type)) {
                continue;
              }
              if (['image', 'video', 'excalidraw'].includes(loc.node.type) && align === 'justify') {
                continue;
              }
              ops.push({ type: 'updateBlockAttrs', blockId: id, attrs: { align } });
            }
            if (ops.length > 0) store.dispatch({ ops });
            return;
          }
          const targetId = savedSelectionRef.current?.blockId ?? activeBlockIdRef.current ?? doc.blocks[0]?.id;
          if (targetId) executeAuthorlyCommand(store, 'setAlignment', { blockId: targetId, align });
        }}
        onIndent={() => {
          const targetId = savedSelectionRef.current?.blockId ?? activeBlockIdRef.current;
          if (targetId) handleBlockTab(targetId, false, savedSelectionRef.current?.end ?? 0);
        }}
        onOutdent={() => {
          const targetId = savedSelectionRef.current?.blockId ?? activeBlockIdRef.current;
          if (targetId) handleBlockTab(targetId, true, savedSelectionRef.current?.end ?? 0);
        }}
        onInsertDate={(iso) => insertInlineToken({ type: 'date', attrs: { iso, format: 'medium' } })}
        onInsertTime={(hour, minute, period, timezone) =>
          insertInlineToken({ type: 'time', attrs: { hour, minute, period, timezone } })
        }
        onExportHtml={() => downloadTextFile('document.html', api.getHTML({ mode: 'publish' }), 'text/html')}
        onExportMarkdown={() => downloadTextFile('document.md', api.getMarkdown(), 'text/markdown')}
        onExportPdf={() => void exportToPdf(store.getDocument())}
      />
    ) : null;

  const menuBlockLoc = blockMenu.blockId ? findBlockLocation(doc.blocks, blockMenu.blockId) : null;
  const menuSiblings = menuBlockLoc
    ? menuBlockLoc.parentId === null
      ? doc.blocks
      : (findBlockLocation(doc.blocks, menuBlockLoc.parentId)?.node.children ?? [])
    : [];

    return (
      <div
        className={`authorly-root authorly-editor authorly-editor-${effectivePreset} ${className}`.trim()}
        data-authorly-theme={resolvedTheme}
        data-authorly-readonly={readOnly ? 'true' : undefined}
        style={style}
        onKeyDown={handleKeyDown}
        onFocusCapture={onFocus}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onBlur?.();
        }}
      >
        {toolbarPosition !== 'bottom' && toolbarEl}

        <div
          ref={canvasRef}
          className="authorly-canvas authorly-prose"
          onCopy={handleCopy}
          onCut={handleCut}
          onPaste={handlePaste}
        >
          {doc.blocks.map((block) => renderNode(block, true))}
        </div>

        {toolbarPosition === 'bottom' && toolbarEl}

        {showStatusBar && effectivePreset !== 'headless' && (
          <StatusBar
            metrics={metrics}
            selectedCount={selectedBlockIds.size}
            lastSavedAt={lastSavedAt}
            saveStatus={saveStatus}
          />
        )}

        <SelectionToolbar
          containerRef={canvasRef}
          readOnly={readOnly || slash.open || drag !== null}
          theme={resolvedTheme}
          onExecFormat={handleInlineFormat}
        />

        <SlashMenu
          open={slash.open && !readOnly}
          anchorEl={slash.anchor}
          mode={slash.mode}
          query={slash.query}
          activeIndex={slash.activeIndex}
          items={slashItems}
          theme={resolvedTheme}
          onQueryChange={(q) => setSlash((s) => ({ ...s, query: q }))}
          onActiveIndexChange={(idx) => setSlash((s) => ({ ...s, activeIndex: idx }))}
          onSelect={handleSlashSelect}
          onClose={() => setSlash(CLOSED_SLASH)}
        />

        <BlockActionMenu
          open={blockMenu.open && !readOnly}
          anchorEl={blockMenu.anchor}
          theme={resolvedTheme}
          canMoveUp={Boolean(menuBlockLoc && menuBlockLoc.index > 0)}
          canMoveDown={Boolean(menuBlockLoc && menuBlockLoc.index < menuSiblings.length - 1)}
          onTurnInto={(type, attrs) => {
            if (blockMenu.blockId) transformAndFocus(blockMenu.blockId, type, attrs);
          }}
          onDuplicate={() => {
            if (blockMenu.blockId) executeAuthorlyCommand(store, 'duplicateBlock', { blockId: blockMenu.blockId });
          }}
          onCopy={() => {
            if (!blockMenu.blockId) return;
            const loc = findBlockLocation(store.getDocument().blocks, blockMenu.blockId);
            if (loc) void copyBlocksToSystemClipboard([loc.node], 'rich');
          }}
          onCut={() => {
            if (!blockMenu.blockId) return;
            const loc = findBlockLocation(store.getDocument().blocks, blockMenu.blockId);
            if (loc) {
              void copyBlocksToSystemClipboard([loc.node], 'rich');
              executeAuthorlyCommand(store, 'deleteBlock', { blockId: blockMenu.blockId });
            }
          }}
          onCopyMarkdown={() => {
            if (!blockMenu.blockId) return;
            const loc = findBlockLocation(store.getDocument().blocks, blockMenu.blockId);
            if (loc) void copyBlocksToSystemClipboard([loc.node], 'markdown');
          }}
          onCopyHtml={() => {
            if (!blockMenu.blockId) return;
            const loc = findBlockLocation(store.getDocument().blocks, blockMenu.blockId);
            if (loc) void copyBlocksToSystemClipboard([loc.node], 'html');
          }}
          onMoveUp={() => {
            if (blockMenu.blockId) executeAuthorlyCommand(store, 'moveBlockUp', { blockId: blockMenu.blockId });
          }}
          onMoveDown={() => {
            if (blockMenu.blockId) executeAuthorlyCommand(store, 'moveBlockDown', { blockId: blockMenu.blockId });
          }}
          onDelete={() => {
            if (!blockMenu.blockId) return;
            const blocks = store.getDocument().blocks;
            const idx = blocks.findIndex((b) => b.id === blockMenu.blockId);
            const fallbackBlock = blocks[idx - 1] ?? blocks[idx + 1] ?? null;
            executeAuthorlyCommand(store, 'deleteBlock', { blockId: blockMenu.blockId });
            if (fallbackBlock) {
              scheduleFocus({ blockId: getFirstEditableLeafId(fallbackBlock), start: 0, end: 0 });
            }
          }}
          onClose={() => setBlockMenu({ open: false, blockId: null, anchor: null })}
        />

        {drag && (
          <div
            className="authorly-drag-ghost"
            style={{ top: `${drag.pointerY + 12}px`, left: `${drag.pointerX + 12}px` }}
            aria-hidden="true"
          >
            {drag.label}
          </div>
        )}
      </div>
    );
  }
);

AuthorlyEditor.displayName = 'AuthorlyEditor';
export default AuthorlyEditor;
