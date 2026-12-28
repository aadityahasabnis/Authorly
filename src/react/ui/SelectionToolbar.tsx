import React, { useEffect, useState } from 'react';
import {
  Bold,
  Code,
  Highlighter,
  Italic,
  Link2,
  RemoveFormatting,
  Strikethrough,
  Subscript,
  Superscript,
  Underline,
  Unlink,
} from 'lucide-react';
import type { ThemeMode } from '../../core/model/types';
import { sanitizeUrl } from '../../core/serialization/sanitize-shared';
import { FloatingPortal } from './FloatingPortal';

export interface SelectionToolbarProps {
  containerRef: React.RefObject<HTMLElement | null>;
  readOnly: boolean;
  theme: ThemeMode;
  onExecFormat: (cmd: string, value?: string, useSavedSelection?: boolean) => void;
}

const HIGHLIGHT_COLORS = ['#fef08a', '#bbf7d0', '#bfdbfe', '#ddd6fe', '#fecdd3', '#fed7aa'];

/**
 * Viewport-clamped Floating Selection Toolbar powered by `@floating-ui/dom`.
 * - NEVER clips off left/right viewport edges (fixes `left: -13.66px` & mobile `404.6px > 390px`!).
 * - NEVER renders inside code, math, or mermaid blocks!
 * - Active `aria-pressed` states + inline Link/Unlink input!
 */
export const SelectionToolbar: React.FC<SelectionToolbarProps> = ({
  containerRef,
  readOnly,
  theme,
  onExecFormat,
}) => {
  const [anchor, setAnchor] = useState<{ getBoundingClientRect: () => DOMRect } | null>(null);
  const [showLink, setShowLink] = useState(false);
  const [showHighlight, setShowHighlight] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [active, setActive] = useState({
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    code: false,
    sup: false,
    sub: false,
    link: false,
  });

  useEffect(() => {
    if (readOnly) {
      setAnchor(null);
      return;
    }

    const updateSelection = () => {
      const sel = window.getSelection();
      const root = containerRef.current;
      if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !root) {
        if (!showLink && !showHighlight) setAnchor(null);
        return;
      }

      const range = sel.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) {
        if (!showLink && !showHighlight) setAnchor(null);
        return;
      }

      // Exclude code blocks, math, mermaid, and form inputs!
      const commonEl =
        range.commonAncestorContainer.nodeType === 1
          ? (range.commonAncestorContainer as HTMLElement)
          : range.commonAncestorContainer.parentElement;
      if (
        commonEl?.closest(
          '.authorly-code-card, .authorly-math-block, .authorly-mermaid-figure, input, textarea, select'
        )
      ) {
        setAnchor(null);
        return;
      }

      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setAnchor(null);
        return;
      }

      const startEl =
        range.startContainer.nodeType === 1
          ? (range.startContainer as HTMLElement)
          : range.startContainer.parentElement;
      const checkTag = (selector: string) =>
        Boolean(commonEl?.closest(selector) || startEl?.closest(selector) || range.cloneContents().querySelector(selector));

      setActive({
        bold: checkTag('strong, b'),
        italic: checkTag('em, i'),
        underline: checkTag('u'),
        strike: checkTag('s, del, strike'),
        code: checkTag('code'),
        sup: checkTag('sup'),
        sub: checkTag('sub'),
        link: checkTag('a'),
      });

      const snapshotRect = rect;
      setAnchor({ getBoundingClientRect: () => snapshotRect });
    };

    document.addEventListener('selectionchange', updateSelection);
    return () => document.removeEventListener('selectionchange', updateSelection);
  }, [containerRef, readOnly, showLink, showHighlight]);

  const applyFormat = (e: React.MouseEvent, cmd: string, value?: string) => {
    e.preventDefault();
    onExecFormat(cmd, value, true);
  };

  return (
    <FloatingPortal
      open={Boolean(anchor) && !readOnly}
      anchorEl={anchor}
      placement="top"
      offsetPx={10}
      theme={theme}
      onClose={() => {
        setShowLink(false);
        setShowHighlight(false);
        setLinkUrl('');
        setLinkError(null);
        setAnchor(null);
      }}
    >
      <div className="authorly-selection-toolbar" role="toolbar" aria-label="Text formatting">
        <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={active.bold} aria-label="Bold" title="Bold (Ctrl+B)" onMouseDown={(e) => applyFormat(e, 'bold')}>
          <Bold size={14} aria-hidden="true" />
        </button>
        <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={active.italic} aria-label="Italic" title="Italic (Ctrl+I)" onMouseDown={(e) => applyFormat(e, 'italic')}>
          <Italic size={14} aria-hidden="true" />
        </button>
        <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={active.underline} aria-label="Underline" title="Underline (Ctrl+U)" onMouseDown={(e) => applyFormat(e, 'underline')}>
          <Underline size={14} aria-hidden="true" />
        </button>
        <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={active.strike} aria-label="Strikethrough" title="Strikethrough (Ctrl+Shift+S)" onMouseDown={(e) => applyFormat(e, 'strikethrough')}>
          <Strikethrough size={14} aria-hidden="true" />
        </button>
        <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={active.code} aria-label="Inline code" title="Inline code (Ctrl+E)" onMouseDown={(e) => applyFormat(e, 'code')}>
          <Code size={14} aria-hidden="true" />
        </button>
        <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={active.sup} aria-label="Superscript" onMouseDown={(e) => applyFormat(e, 'sup')}>
          <Superscript size={14} aria-hidden="true" />
        </button>
        <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={active.sub} aria-label="Subscript" onMouseDown={(e) => applyFormat(e, 'sub')}>
          <Subscript size={14} aria-hidden="true" />
        </button>
        <span className="authorly-toolbar-divider" />
        <button
          type="button"
          className="authorly-btn authorly-btn-sm"
          aria-pressed={showHighlight}
          aria-label="Highlight color"
          onMouseDown={(e) => {
            e.preventDefault();
            setShowLink(false);
            setShowHighlight((v) => !v);
          }}
        >
          <Highlighter size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="authorly-btn authorly-btn-sm"
          aria-pressed={active.link || showLink}
          aria-label="Insert or edit link"
          onMouseDown={(e) => {
            e.preventDefault();
            setShowHighlight(false);
            setShowLink((v) => !v);
          }}
        >
          <Link2 size={14} aria-hidden="true" />
        </button>
        {active.link && (
          <button type="button" className="authorly-btn authorly-btn-sm" aria-label="Remove link" onMouseDown={(e) => applyFormat(e, 'unlink')}>
            <Unlink size={14} aria-hidden="true" />
          </button>
        )}
        <button type="button" className="authorly-btn authorly-btn-sm" aria-label="Clear formatting" onMouseDown={(e) => applyFormat(e, 'clear')}>
          <RemoveFormatting size={14} aria-hidden="true" />
        </button>
      </div>

      {showHighlight && (
        <div className="authorly-popover" style={{ marginTop: '0.35rem', minWidth: 'auto', padding: '0.45rem' }}>
          <div className="authorly-color-grid">
            {HIGHLIGHT_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                className="authorly-swatch"
                style={{ backgroundColor: hex }}
                aria-label={`Highlight ${hex}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onExecFormat('highlight', hex, true);
                  setShowHighlight(false);
                }}
              />
            ))}
          </div>
        </div>
      )}

      {showLink && (
        <form
          className="authorly-popover"
          style={{ marginTop: '0.35rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}
          onSubmit={(e) => {
            e.preventDefault();
            const safe = sanitizeUrl(linkUrl, 'link');
            if (!safe) {
              setLinkError('Enter a valid http(s)://, mailto:, or #anchor URL.');
              return;
            }
            setLinkError(null);
            onExecFormat('link', safe, true);
            setLinkUrl('');
            setShowLink(false);
          }}
        >
          <div className="authorly-inline-form">
            <input
              type="text"
              name="selection-link-url"
              className="authorly-input"
              placeholder="https://example.com"
              value={linkUrl}
              aria-label="Link URL"
              onChange={(e) => {
                setLinkUrl(e.target.value);
                setLinkError(null);
              }}
            />
            <button type="submit" className="authorly-btn authorly-btn-sm authorly-btn-primary">
              Apply
            </button>
          </div>
          {linkError && <span className="authorly-field-error">{linkError}</span>}
        </form>
      )}
    </FloatingPortal>
  );
};
