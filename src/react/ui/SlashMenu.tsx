import React, { useEffect, useMemo, useRef } from 'react';
import {
  AlertCircle,
  CheckSquare,
  ChevronDown,
  ChevronsDown,
  Code,
  Columns2,
  GitBranch,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  Image,
  Link,
  List,
  ListOrdered,
  Minus,
  PenTool,
  Pilcrow,
  Quote,
  Sigma,
  Table,
  Video,
} from 'lucide-react';
import type { SlashMenuItem, ThemeMode } from '../../core/model/types';
import { FloatingPortal } from './FloatingPortal';

const ICON_MAP: Record<string, React.ComponentType<{ size?: number; 'aria-hidden'?: boolean }>> = {
  pilcrow: Pilcrow,
  heading1: Heading1,
  heading2: Heading2,
  heading3: Heading3,
  heading4: Heading4,
  heading5: Heading5,
  heading6: Heading6,
  chevronDown: ChevronDown,
  chevronsDown: ChevronsDown,
  quote: Quote,
  list: List,
  listOrdered: ListOrdered,
  checkSquare: CheckSquare,
  code: Code,
  info: AlertCircle,
  table: Table,
  columns: Columns2,
  minus: Minus,
  image: Image,
  video: Video,
  link: Link,
  penTool: PenTool,
  sigma: Sigma,
  gitBranch: GitBranch,
};

export interface SlashMenuProps {
  open: boolean;
  anchorEl: HTMLElement | { getBoundingClientRect: () => DOMRect } | null;
  mode: 'inline' | 'button';
  query: string;
  activeIndex: number;
  items: SlashMenuItem[];
  theme: ThemeMode;
  onQueryChange: (next: string) => void;
  onActiveIndexChange: (next: number) => void;
  onSelect: (item: SlashMenuItem) => void;
  onClose: () => void;
}

function scoreSlashItem(item: SlashMenuItem, q: string): number {
  const label = item.label.toLowerCase();
  const labelCompact = label.replace(/\s+/g, '');
  const id = item.id.toLowerCase();
  const keywords = item.keywords.map((k) => k.toLowerCase());

  if (labelCompact === q || id === q) return 100;
  if (label.startsWith(q) || labelCompact.startsWith(q) || id.startsWith(q)) return 85;
  if (keywords.some((k) => k === q)) return 75;
  if (label.split(/\s+/).some((w) => w.startsWith(q))) return 68;
  if (keywords.some((k) => k.startsWith(q))) return 58;
  if (labelCompact.includes(q)) return 42;
  if (keywords.some((k) => k.includes(q))) return 28;
  if (item.category.toLowerCase().startsWith(q)) return 18;
  if (item.description.toLowerCase().includes(q)) return 8;
  return 0;
}

/**
 * Relevance-ranked Slash Command filter:
 * - `/h` puts Heading 1–6 first.
 * - `/cal` puts Callout first.
 * - Exact and prefix matches always outrank keyword/description matches.
 */
export function filterSlashItems(items: SlashMenuItem[], query: string): SlashMenuItem[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, '');
  if (!q) return items;

  return items
    .map((item, idx) => ({ item, idx, score: scoreSlashItem(item, q) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((entry) => entry.item);
}

/**
 * Compact, high-density, Notion/Linear-grade Slash Command Palette:
 * - Full-width readable descriptions (zero ellipsis cutoff!) & dedicated right-aligned shortcut column.
 * - Viewport-aware height via `--authorly-portal-max-h` (shows 8–11 items at once, zero wasted padding).
 * - Unmistakable keyboard focus state (blue tint + 3px left accent bar in Light, Dark & High-Contrast).
 * - Pointer-move guard so keyboard `scrollIntoView` NEVER fights a stationary mouse cursor.
 * - `onMouseDown` `preventDefault()` on chrome keeps focus locked in the live caret (inline mode) or search box (button mode).
 */
export const SlashMenu: React.FC<SlashMenuProps> = ({
  open,
  anchorEl,
  mode,
  query,
  activeIndex,
  items,
  theme,
  onQueryChange,
  onActiveIndexChange,
  onSelect,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: -1, y: -1 });

  useEffect(() => {
    if (open && mode === 'button') {
      window.requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open, mode]);

  const filtered = useMemo(() => filterSlashItems(items, query), [items, query]);
  const isSearching = query.trim().length > 0;
  const safeActive = filtered.length > 0 ? Math.max(0, Math.min(activeIndex, filtered.length - 1)) : 0;

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>('[data-active="true"]');
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [open, safeActive, filtered.length]);

  const grouped = useMemo(() => {
    const map = new Map<string, SlashMenuItem[]>();
    for (const item of filtered) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const handleNavKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      onActiveIndexChange(filtered.length > 0 ? (safeActive + 1) % filtered.length : 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      onActiveIndexChange(filtered.length > 0 ? (safeActive - 1 + filtered.length) % filtered.length : 0);
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      onActiveIndexChange(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      onActiveIndexChange(Math.max(0, filtered.length - 1));
    } else if ((e.key === 'Enter' || e.key === 'Tab') && filtered[safeActive]) {
      e.preventDefault();
      e.stopPropagation();
      onSelect(filtered[safeActive]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  const handlePointerMove = (e: React.MouseEvent, idx: number) => {
    if (e.clientX === lastPointerRef.current.x && e.clientY === lastPointerRef.current.y) return;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    if (idx !== safeActive) onActiveIndexChange(idx);
  };

  const renderItem = (item: SlashMenuItem, idx: number) => {
    const Icon = ICON_MAP[item.icon] ?? Pilcrow;
    const isActive = idx === safeActive;
    return (
      <button
        key={item.id}
        id={`authorly-slash-${item.id}`}
        type="button"
        role="option"
        aria-selected={isActive}
        data-active={isActive ? 'true' : undefined}
        className="authorly-menu-item authorly-slash-row"
        onMouseMove={(e) => handlePointerMove(e, idx)}
        onMouseDown={(e) => {
          e.preventDefault();
          onSelect(item);
        }}
      >
        <span className="authorly-menu-item-icon">
          <Icon size={15} aria-hidden />
        </span>
        <span className="authorly-menu-item-text">
          <span className="authorly-slash-title">{item.label}</span>
          <span className="authorly-menu-item-desc">{item.description}</span>
        </span>
        <span className="authorly-slash-meta">
          {isSearching && !item.shortcut && <span className="authorly-slash-cat-tag">{item.category}</span>}
          {item.shortcut && <kbd className="authorly-shortcut-badge">{item.shortcut}</kbd>}
        </span>
      </button>
    );
  };

  let runningIndex = -1;

  return (
    <FloatingPortal open={open} anchorEl={anchorEl} placement="bottom-start" offsetPx={6} theme={theme} onClose={onClose}>
      <div
        className="authorly-menu authorly-slash-menu"
        role="dialog"
        aria-label="Insert block menu"
        tabIndex={-1}
        onKeyDown={handleNavKey}
        onMouseDown={(e) => {
          // Keep focus inside editor caret (inline mode) or search box (button mode) when clicking menu chrome/scrollbar!
          if ((e.target as HTMLElement).tagName !== 'INPUT') {
            e.preventDefault();
          }
        }}
      >
        {mode === 'button' ? (
          <div className="authorly-menu-search">
            <input
              ref={inputRef}
              type="text"
              name="slash-menu-search"
              className="authorly-input authorly-menu-search-input"
              placeholder="Search blocks…"
              value={query}
              role="combobox"
              aria-expanded={open}
              aria-controls="authorly-slash-listbox"
              aria-activedescendant={filtered[safeActive] ? `authorly-slash-${filtered[safeActive].id}` : undefined}
              onChange={(e) => {
                onQueryChange(e.target.value);
                onActiveIndexChange(0);
              }}
            />
          </div>
        ) : (
          <div className="authorly-menu-query-bar">
            <span className="authorly-slash-prefix">/</span>
            <span className="authorly-slash-query-text">{query || 'Insert block…'}</span>
            <span className="authorly-slash-count">
              {filtered.length} {filtered.length === 1 ? 'block' : 'blocks'}
            </span>
          </div>
        )}

        <div ref={listRef} id="authorly-slash-listbox" className="authorly-menu-list" role="listbox">
          {filtered.length === 0 ? (
            <div className="authorly-menu-empty">
              No blocks matching <strong>/{query}</strong>
            </div>
          ) : isSearching ? (
            filtered.map((item, idx) => renderItem(item, idx))
          ) : (
            grouped.map(([category, groupItems]) => (
              <div key={category} className="authorly-menu-group">
                <div className="authorly-menu-category">{category}</div>
                {groupItems.map((item) => {
                  runningIndex += 1;
                  return renderItem(item, runningIndex);
                })}
              </div>
            ))
          )}
        </div>

        <div className="authorly-menu-footer">
          <span><kbd className="authorly-kbd">↑↓</kbd> Move</span>
          <span><kbd className="authorly-kbd">↵</kbd> Insert</span>
          <span><kbd className="authorly-kbd">Esc</kbd> Close</span>
        </div>
      </div>
    </FloatingPortal>
  );
};
