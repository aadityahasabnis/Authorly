/**
 * Shared Link Popover for Toolbar & SelectionToolbar
 */
import React from 'react';
import { X } from 'lucide-react';

export interface LinkPopoverProps {
  url: string;
  onChangeUrl: (next: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}

export const LinkPopover: React.FC<LinkPopoverProps> = ({
  url,
  onChangeUrl,
  onSubmit,
  onClose,
}) => {
  return (
    <div className="cb-popover-content cb-link-popover">
      <div className="cb-popover-header">
        <span className="cb-popover-title">Insert Link</span>
        <button
          type="button"
          className="cb-popover-close"
          onClick={onClose}
          aria-label="Close link popover"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="cb-popover-body">
        <input
          type="url"
          value={url}
          onChange={(e) => onChangeUrl(e.target.value)}
          placeholder="https://example.com"
          aria-label="Link URL"
          className="cb-popover-input"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onSubmit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            }
          }}
        />
        <button
          type="button"
          className="cb-popover-btn-primary"
          onClick={onSubmit}
          disabled={!url.trim()}
        >
          Insert Link
        </button>
      </div>
    </div>
  );
};
