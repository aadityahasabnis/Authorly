/**
 * Shared Color Palette for Toolbar & SelectionToolbar
 */
import React from 'react';
import { X } from 'lucide-react';

export const TEXT_COLOR_SWATCHES = [
  { color: '#000000', label: 'Black' },
  { color: '#374151', label: 'Gray' },
  { color: '#dc2626', label: 'Red' },
  { color: '#ea580c', label: 'Orange' },
  { color: '#ca8a04', label: 'Yellow' },
  { color: '#16a34a', label: 'Green' },
  { color: '#0891b2', label: 'Cyan' },
  { color: '#2563eb', label: 'Blue' },
  { color: '#7c3aed', label: 'Purple' },
  { color: '#db2777', label: 'Pink' },
] as const;

export const HIGHLIGHT_COLOR_SWATCHES = [
  { color: '#fef08a', label: 'Yellow' },
  { color: '#bbf7d0', label: 'Green' },
  { color: '#bfdbfe', label: 'Blue' },
  { color: '#fecaca', label: 'Red' },
  { color: '#e9d5ff', label: 'Purple' },
  { color: '#fed7aa', label: 'Orange' },
  { color: '#99f6e4', label: 'Teal' },
  { color: '#fce7f3', label: 'Pink' },
  { color: '#e5e7eb', label: 'Gray' },
  { color: 'transparent', label: 'None' },
] as const;

export interface ColorPaletteProps {
  title: string;
  mode: 'text' | 'highlight';
  onSelect: (color: string) => void;
  onClose: () => void;
}

export const ColorPalette: React.FC<ColorPaletteProps> = ({
  title,
  mode,
  onSelect,
  onClose,
}) => {
  const swatches = mode === 'text' ? TEXT_COLOR_SWATCHES : HIGHLIGHT_COLOR_SWATCHES;
  return (
    <div className="cb-popover-content cb-color-popover">
      <div className="cb-popover-header">
        <span className="cb-popover-title">{title}</span>
        <button
          type="button"
          className="cb-popover-close"
          onClick={onClose}
          aria-label={`Close ${title.toLowerCase()} popover`}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="cb-color-grid">
        {swatches.map(({ color, label }) => {
          const isTransparent = color === 'transparent';
          return (
            <button
              key={color}
              type="button"
              className={`cb-color-swatch${isTransparent ? ' cb-color-swatch-clear' : ''}`}
              style={isTransparent ? undefined : { backgroundColor: color }}
              onClick={() => onSelect(color)}
              title={label}
              aria-label={
                isTransparent
                  ? `Clear ${mode === 'highlight' ? 'highlight' : 'color'}`
                  : `Set ${mode === 'highlight' ? 'highlight' : 'text color'} to ${label}`
              }
            >
              {isTransparent && <X size={12} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
};
