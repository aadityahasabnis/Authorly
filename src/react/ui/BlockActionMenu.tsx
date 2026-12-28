import React from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckSquare,
  ChevronDown,
  ChevronsDown,
  Code,
  Copy,
  FileCode,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Pilcrow,
  Quote,
  Scissors,
  Trash2,
} from 'lucide-react';
import type { ThemeMode } from '../../core/model/types';
import { FloatingPortal } from './FloatingPortal';

export interface BlockActionMenuProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  theme: ThemeMode;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onTurnInto: (type: string, attrs?: Record<string, unknown>) => void;
  onDuplicate: () => void;
  onCopy?: () => void;
  onCut?: () => void;
  onCopyMarkdown?: () => void;
  onCopyHtml?: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
  onClose: () => void;
}

const TURN_INTO_OPTIONS: Array<{
  label: string;
  type: string;
  attrs?: Record<string, unknown>;
  Icon: React.ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;
}> = [
  { label: 'Text', type: 'paragraph', Icon: Pilcrow },
  { label: 'Heading 1', type: 'heading', attrs: { level: 1 }, Icon: Heading1 },
  { label: 'Heading 2', type: 'heading', attrs: { level: 2 }, Icon: Heading2 },
  { label: 'Heading 3', type: 'heading', attrs: { level: 3 }, Icon: Heading3 },
  { label: 'Bullet List', type: 'list', attrs: { listType: 'bullet' }, Icon: List },
  { label: 'Numbered List', type: 'list', attrs: { listType: 'ordered' }, Icon: ListOrdered },
  { label: 'Checklist', type: 'list', attrs: { listType: 'check' }, Icon: CheckSquare },
  { label: 'Quote', type: 'quote', Icon: Quote },
  { label: 'Callout', type: 'callout', Icon: AlertCircle },
  { label: 'Accordion', type: 'accordion', Icon: ChevronDown },
  { label: 'Toggle H', type: 'toggleHeading', Icon: ChevronsDown },
  { label: 'Code Block', type: 'code', Icon: Code },
];

/**
 * Clean Notion/Linear-style Block Action Menu opened from the single left `⋮⋮` handle.
 * Replaces the cluttered right-side `↑ / ↓ / Duplicate / Trash` gutter!
 */
export const BlockActionMenu: React.FC<BlockActionMenuProps> = ({
  open,
  anchorEl,
  theme,
  canMoveUp,
  canMoveDown,
  onTurnInto,
  onDuplicate,
  onCopy,
  onCut,
  onCopyMarkdown,
  onCopyHtml,
  onMoveUp,
  onMoveDown,
  onDelete,
  onClose,
}) => {
  return (
    <FloatingPortal open={open} anchorEl={anchorEl} placement="bottom-start" offsetPx={6} theme={theme} onClose={onClose}>
      <div className="authorly-menu authorly-block-action-menu" role="menu" aria-label="Block actions">
        <div className="authorly-menu-list">
          <div className="authorly-menu-category">Turn into</div>
          <div className="authorly-turn-into-grid">
            {TURN_INTO_OPTIONS.map(({ label, type, attrs, Icon }) => (
              <button
                key={label}
                type="button"
                role="menuitem"
                className="authorly-menu-item authorly-menu-item-compact"
                onClick={() => {
                  onTurnInto(type, attrs);
                  onClose();
                }}
              >
                <Icon size={14} aria-hidden />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="authorly-menu-separator" />

          <button
            type="button"
            role="menuitem"
            className="authorly-menu-item authorly-menu-item-compact"
            onClick={() => {
              onDuplicate();
              onClose();
            }}
          >
            <Copy size={14} aria-hidden="true" />
            <span>Duplicate</span>
            <span className="authorly-shortcut-badge">Ctrl+D</span>
          </button>

          {onCopy && (
            <button
              type="button"
              role="menuitem"
              className="authorly-menu-item authorly-menu-item-compact"
              onClick={() => {
                onCopy();
                onClose();
              }}
            >
              <Copy size={14} aria-hidden="true" />
              <span>Copy block</span>
              <span className="authorly-shortcut-badge">Ctrl+C</span>
            </button>
          )}

          {onCut && (
            <button
              type="button"
              role="menuitem"
              className="authorly-menu-item authorly-menu-item-compact"
              onClick={() => {
                onCut();
                onClose();
              }}
            >
              <Scissors size={14} aria-hidden="true" />
              <span>Cut block</span>
              <span className="authorly-shortcut-badge">Ctrl+X</span>
            </button>
          )}

          {onCopyMarkdown && (
            <button
              type="button"
              role="menuitem"
              className="authorly-menu-item authorly-menu-item-compact"
              onClick={() => {
                onCopyMarkdown();
                onClose();
              }}
            >
              <FileText size={14} aria-hidden="true" />
              <span>Copy as Markdown</span>
            </button>
          )}

          {onCopyHtml && (
            <button
              type="button"
              role="menuitem"
              className="authorly-menu-item authorly-menu-item-compact"
              onClick={() => {
                onCopyHtml();
                onClose();
              }}
            >
              <FileCode size={14} aria-hidden="true" />
              <span>Copy as HTML</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            className="authorly-menu-item authorly-menu-item-compact"
            disabled={!canMoveUp}
            onClick={() => {
              onMoveUp();
              onClose();
            }}
          >
            <ArrowUp size={14} aria-hidden="true" />
            <span>Move up</span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="authorly-menu-item authorly-menu-item-compact"
            disabled={!canMoveDown}
            onClick={() => {
              onMoveDown();
              onClose();
            }}
          >
            <ArrowDown size={14} aria-hidden="true" />
            <span>Move down</span>
          </button>

          <div className="authorly-menu-separator" />

          <button
            type="button"
            role="menuitem"
            className="authorly-menu-item authorly-menu-item-compact authorly-menu-item-danger"
            onClick={() => {
              onDelete();
              onClose();
            }}
          >
            <Trash2 size={14} aria-hidden="true" />
            <span>Delete</span>
          </button>
        </div>
      </div>
    </FloatingPortal>
  );
};
