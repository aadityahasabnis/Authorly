/**
 * Shared Alignment Menu for Toolbar & SelectionToolbar
 */
import React from 'react';
import { AlignLeft, AlignCenter, AlignRight, AlignJustify, X } from 'lucide-react';

export type TextAlignment = 'left' | 'center' | 'right' | 'justify';

export interface AlignmentMenuProps {
  onSelect: (align: TextAlignment) => void;
  onClose: () => void;
  compact?: boolean;
}

const ALIGN_OPTIONS: Array<{ value: TextAlignment; label: string; Icon: typeof AlignLeft }> = [
  { value: 'left', label: 'Left', Icon: AlignLeft },
  { value: 'center', label: 'Center', Icon: AlignCenter },
  { value: 'right', label: 'Right', Icon: AlignRight },
  { value: 'justify', label: 'Justify', Icon: AlignJustify },
];

export const AlignmentMenu: React.FC<AlignmentMenuProps> = ({ onSelect, onClose }) => {
  return (
    <div className="cb-popover-content cb-alignment-popover">
      <div className="cb-popover-header">
        <span className="cb-popover-title">Text Alignment</span>
        <button
          type="button"
          className="cb-popover-close"
          onClick={onClose}
          aria-label="Close alignment menu"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="cb-popover-body">
        <div className="cb-alignment-options">
          {ALIGN_OPTIONS.map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              className="cb-alignment-option-btn"
              onClick={() => onSelect(value)}
              title={`Align ${label}`}
              aria-label={`Align ${label.toLowerCase()}`}
            >
              <Icon size={18} aria-hidden="true" />
              <span className="cb-alignment-label">{label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
