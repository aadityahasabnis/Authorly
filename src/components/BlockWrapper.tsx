/**
 * @deprecated Legacy BlockWrapper retained for 0.x compatibility.
 * Scheduled for removal in 0.2.0 (`DEC-006`).
 */

import React, { useState, useCallback } from 'react';
import {
  GripVertical,
  Plus,
  Trash2,
  Copy,
  MoveUp,
  MoveDown,
  MoreHorizontal,
} from 'lucide-react';
import type { BlockType } from '../core/types';

interface BlockWrapperProps {
  children: React.ReactNode;
  blockId: string;
  blockType: BlockType;
  isActive?: boolean;
  onAddBlock?: (position: 'before' | 'after') => void;
  onDeleteBlock?: () => void;
  onDuplicateBlock?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onDragStart?: (e: React.DragEvent) => void;
  className?: string;
}

export const BlockWrapper: React.FC<BlockWrapperProps> = ({
  children,
  blockId,
  blockType: _blockType,
  isActive = false,
  onAddBlock,
  onDeleteBlock,
  onDuplicateBlock,
  onMoveUp,
  onMoveDown,
  onDragStart,
  className = '',
}) => {
  const [showMenu, setShowMenu] = useState(false);

  const handleMenuToggle = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setShowMenu((prev) => !prev);
  }, []);

  const handleAction = useCallback(
    (action?: () => void) => (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setShowMenu(false);
      action?.();
    },
    [],
  );

  return (
    <div
      className={`cb-block-wrapper ${isActive ? 'cb-block-wrapper-active' : ''} ${className}`.trim()}
      data-block-wrapper={blockId}
    >
      <div className="cb-block-controls cb-block-controls-left">
        <button
          type="button"
          className="cb-block-btn cb-block-add"
          onClick={handleAction(() => onAddBlock?.('before'))}
          title="Add block above"
          aria-label="Add block above"
          tabIndex={-1}
        >
          <Plus size={14} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="cb-block-btn cb-block-drag"
          data-drag-handle
          draggable
          onDragStart={onDragStart}
          title="Drag to reorder"
          aria-label="Drag to reorder"
          tabIndex={-1}
        >
          <GripVertical size={14} aria-hidden="true" />
        </button>
      </div>

      <div className="cb-block-content">{children}</div>

      <div className="cb-block-controls cb-block-controls-right">
        <div className="cb-block-menu-container">
          <button
            type="button"
            className="cb-block-btn cb-block-more"
            onClick={handleMenuToggle}
            title="More options"
            aria-label="More options"
            tabIndex={-1}
          >
            <MoreHorizontal size={14} aria-hidden="true" />
          </button>

          {showMenu && (
            <div className="cb-block-dropdown">
              <button type="button" className="cb-block-dropdown-item" onClick={handleAction(onDuplicateBlock)}>
                <Copy size={14} aria-hidden="true" />
                <span>Duplicate</span>
              </button>
              <button type="button" className="cb-block-dropdown-item" onClick={handleAction(onMoveUp)}>
                <MoveUp size={14} aria-hidden="true" />
                <span>Move up</span>
              </button>
              <button type="button" className="cb-block-dropdown-item" onClick={handleAction(onMoveDown)}>
                <MoveDown size={14} aria-hidden="true" />
                <span>Move down</span>
              </button>
              <div className="cb-block-dropdown-divider" />
              <button
                type="button"
                className="cb-block-dropdown-item cb-block-dropdown-item-danger"
                onClick={handleAction(onDeleteBlock)}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
