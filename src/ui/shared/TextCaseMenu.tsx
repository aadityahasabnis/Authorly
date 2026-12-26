/**
 * Shared Text Case Menu for Toolbar & SelectionToolbar
 */
import React from 'react';
import { RotateCcw, Strikethrough, X } from 'lucide-react';
import type { TextCaseMode } from '../../inline/text-case';

export interface TextCaseMenuProps {
  onSelectCase: (mode: TextCaseMode) => void;
  onToggleStrikethrough?: () => void;
  onClose: () => void;
}

export const TextCaseMenu: React.FC<TextCaseMenuProps> = ({
  onSelectCase,
  onToggleStrikethrough,
  onClose,
}) => {
  const title = onToggleStrikethrough ? 'Text Case & Strikethrough' : 'Text Case';
  return (
    <div className="cb-popover-content cb-case-popover">
      <div className="cb-popover-header">
        <span className="cb-popover-title">{title}</span>
        <button
          type="button"
          className="cb-popover-close"
          onClick={onClose}
          aria-label="Close text case menu"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="cb-popover-body">
        <div className="cb-case-options">
          <button
            type="button"
            className="cb-case-option-btn"
            onClick={() => onSelectCase('lowercase')}
          >
            <span>abc</span>
            <span className="cb-case-label">lowercase</span>
          </button>
          <button
            type="button"
            className="cb-case-option-btn"
            onClick={() => onSelectCase('uppercase')}
          >
            <span>ABC</span>
            <span className="cb-case-label">UPPERCASE</span>
          </button>
          <button
            type="button"
            className="cb-case-option-btn"
            onClick={() => onSelectCase('titlecase')}
          >
            <span>Abc</span>
            <span className="cb-case-label">Title Case</span>
          </button>
          <button
            type="button"
            className="cb-case-option-btn"
            onClick={() => onSelectCase('sentencecase')}
          >
            <span>Aa.</span>
            <span className="cb-case-label">Sentence</span>
          </button>
          <button
            type="button"
            className="cb-case-option-btn"
            onClick={() => onSelectCase('original')}
          >
            <RotateCcw size={16} aria-hidden="true" />
            <span className="cb-case-label">Original</span>
          </button>
          {onToggleStrikethrough && (
            <button
              type="button"
              className="cb-case-option-btn"
              onClick={onToggleStrikethrough}
            >
              <Strikethrough size={18} aria-hidden="true" />
              <span className="cb-case-label">Strikethrough</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
