/**
 * Block Menu Component - Slash command menu for inserting blocks
 * Registry-driven (includes Excalidraw & H1-H6), respects `enabledBlocks`,
 * supports space-insensitive matching (`/heading1`), combobox ARIA, viewport clamp & flip.
 */

import React, { useState, useEffect, useRef, useCallback, useMemo, useId } from 'react';
import type { BlockMenuProps, BlockType } from '../core/types';
import { blockRegistry } from '../core/block-registry';
import { getIcon, Heading1, Heading2, Heading3, Heading4, Heading5, Heading6, type LucideIcon } from '../icons';

interface BlockMenuItem {
  key: string;
  type: BlockType;
  label: string;
  description: string;
  icon: LucideIcon;
  keywords: string[];
  data?: Record<string, unknown>;
  inline?: boolean;
}

const HEADING_ICONS: Record<number, LucideIcon> = {
  1: Heading1,
  2: Heading2,
  3: Heading3,
  4: Heading4,
  5: Heading5,
  6: Heading6,
};

const BLOCK_METADATA: Partial<Record<BlockType, { description: string; keywords: string[]; inline?: boolean }>> = {
  paragraph: { description: 'Plain text paragraph', keywords: ['text', 'paragraph', 'p'] },
  bulletList: { description: 'Create a bulleted list', keywords: ['bullet', 'list', 'ul', 'unordered'] },
  numberedList: { description: 'Create a numbered list', keywords: ['number', 'list', 'ol', 'ordered'] },
  checkList: { description: 'Track tasks with checkboxes', keywords: ['check', 'todo', 'task', 'checkbox'] },
  quote: { description: 'Capture a quote', keywords: ['quote', 'blockquote', 'citation'] },
  code: { description: 'Display code with syntax highlighting', keywords: ['code', 'pre', 'syntax', 'programming'] },
  image: { description: 'Upload or embed an image', keywords: ['image', 'picture', 'photo', 'img'] },
  video: { description: 'Embed YouTube, Vimeo, Dailymotion, or MP4', keywords: ['video', 'youtube', 'vimeo', 'dailymotion', 'embed'] },
  divider: { description: 'Visual separator between sections', keywords: ['divider', 'hr', 'line', 'separator'] },
  callout: { description: 'Highlight important information', keywords: ['callout', 'alert', 'info', 'warning', 'note'] },
  accordion: { description: 'Collapsible content section', keywords: ['accordion', 'collapse', 'toggle', 'details'] },
  date: { description: 'Insert formatted date', keywords: ['date', 'time', 'calendar', 'today'], inline: true },
  table: { description: 'Add a table', keywords: ['table', 'grid', 'rows', 'columns'] },
  linkPreview: { description: 'Rich preview card for URLs', keywords: ['link', 'url', 'preview', 'embed', 'opengraph'] },
  excalidraw: { description: 'Draw diagrams and sketches', keywords: ['excalidraw', 'draw', 'drawing', 'sketch', 'diagram', 'whiteboard'] },
};

function buildMenuItems(enabledBlocks?: BlockType[]): BlockMenuItem[] {
  const allowed = enabledBlocks ? new Set(enabledBlocks) : null;
  const items: BlockMenuItem[] = [];

  for (const def of blockRegistry.getAll()) {
    if (allowed && !allowed.has(def.name)) continue;

    if (def.name === 'heading') {
      for (let level = 1; level <= 6; level++) {
        items.push({
          key: `heading-${level}`,
          type: 'heading',
          label: `Heading ${level}`,
          description: level === 1 ? 'Large section heading' : level === 2 ? 'Medium section heading' : `Level ${level} heading`,
          icon: HEADING_ICONS[level],
          keywords: [`h${level}`, `heading${level}`, `heading ${level}`, 'heading', 'title', 'header'],
          data: { level },
        });
      }
      continue;
    }

    const meta = BLOCK_METADATA[def.name];
    items.push({
      key: def.name,
      type: def.name,
      label: def.label,
      description: meta?.description || `Insert ${def.label.toLowerCase()}`,
      icon: getIcon((def.icon || def.name) as Parameters<typeof getIcon>[0]),
      keywords: meta?.keywords || [def.name.toLowerCase(), def.label.toLowerCase()],
      inline: meta?.inline,
    });
  }

  return items;
}

export const BlockMenu: React.FC<BlockMenuProps> = ({
  editor: _editor,
  position,
  onSelect,
  onClose,
  enabledBlocks,
  darkMode = false,
}) => {
  const [search, setSearch] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const listboxId = useId();

  const allItems = useMemo(() => buildMenuItems(enabledBlocks), [enabledBlocks]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return allItems;
    const compactQuery = query.replace(/\s+/g, '');
    return allItems.filter((item) => {
      const compactLabel = item.label.toLowerCase().replace(/\s+/g, '');
      return (
        item.label.toLowerCase().includes(query) ||
        compactLabel.includes(compactQuery) ||
        item.description.toLowerCase().includes(query) ||
        item.keywords.some((k) => k.includes(query) || k.replace(/\s+/g, '').includes(compactQuery))
      );
    });
  }, [allItems, search]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [search]);

  useEffect(() => {
    const selectedElement = itemRefs.current.get(selectedIndex);
    selectedElement?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [selectedIndex]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          if (filteredItems.length > 0) {
            setSelectedIndex((prev) => (prev < filteredItems.length - 1 ? prev + 1 : 0));
          }
          break;
        case 'ArrowUp':
          e.preventDefault();
          if (filteredItems.length > 0) {
            setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredItems.length - 1));
          }
          break;
        case 'Home':
          e.preventDefault();
          setSelectedIndex(0);
          break;
        case 'End':
          e.preventDefault();
          setSelectedIndex(Math.max(0, filteredItems.length - 1));
          break;
        case 'Enter':
          e.preventDefault();
          if (filteredItems[selectedIndex]) {
            const item = filteredItems[selectedIndex];
            onSelect(item.type, item.data, item.inline);
          }
          break;
        case 'Escape':
          e.preventDefault();
          onClose();
          break;
      }
    },
    [filteredItems, selectedIndex, onSelect, onClose],
  );

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const menuWidth = 320;
  const menuHeight = 380;
  const flipAbove = position.y + menuHeight > vh - 12 && position.y > menuHeight;

  const style: React.CSSProperties = {
    position: 'fixed',
    left: Math.max(8, Math.min(position.x, vw - menuWidth - 8)),
    top: flipAbove
      ? Math.max(8, position.y - menuHeight - 8)
      : Math.max(8, Math.min(position.y, vh - menuHeight - 8)),
    zIndex: 1000,
  };

  const activeOptionId = filteredItems[selectedIndex]
    ? `${listboxId}-opt-${selectedIndex}`
    : undefined;

  return (
    <div
      ref={menuRef}
      className={`cb-block-menu ${darkMode ? 'cb-dark' : ''}`.trim()}
      style={style}
    >
      <div className="cb-block-menu-search">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search blocks..."
          className="cb-block-menu-input"
          aria-label="Search blocks"
        />
      </div>

      <div id={listboxId} className="cb-block-menu-list" role="listbox" aria-label="Insert block">
        {filteredItems.length === 0 ? (
          <div className="cb-block-menu-empty">No matching blocks</div>
        ) : (
          filteredItems.map((item, index) => (
            <button
              key={item.key}
              id={`${listboxId}-opt-${index}`}
              ref={(el) => {
                if (el) itemRefs.current.set(index, el);
                else itemRefs.current.delete(index);
              }}
              type="button"
              className={`cb-block-menu-item ${
                index === selectedIndex ? 'cb-block-menu-item-selected' : ''
              }`}
              onClick={() => onSelect(item.type, item.data, item.inline)}
              onMouseEnter={() => setSelectedIndex(index)}
              role="option"
              aria-selected={index === selectedIndex}
            >
              <div className="cb-block-menu-item-icon" aria-hidden="true">
                <item.icon size={20} />
              </div>
              <div className="cb-block-menu-item-content">
                <span className="cb-block-menu-item-label">{item.label}</span>
                <span className="cb-block-menu-item-description">{item.description}</span>
              </div>
            </button>
          ))
        )}
      </div>

      <div className="cb-block-menu-footer">
        <span>↑↓ Navigate</span>
        <span>↵ Select</span>
        <span>Esc Close</span>
      </div>
    </div>
  );
};
