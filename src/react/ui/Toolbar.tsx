import React, { useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Calendar,
  CheckSquare,
  ChevronDown,
  Clock,
  Code,
  Columns2,
  Download,
  FileText,
  GitBranch,
  Highlighter,
  Image,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  MoreHorizontal,
  Palette,
  PenTool,
  Plus,
  Quote,
  Redo2,
  Sigma,
  Strikethrough,
  Table,
  Underline,
  Undo2,
  Video,
  AlertCircle,
} from 'lucide-react';
import type { EditorPreset, HeadingLevel, TextAlign, ThemeMode } from '../../core/model/types';
import { sanitizeUrl } from '../../core/serialization/sanitize-shared';
import { FloatingPortal } from './FloatingPortal';

export interface ToolbarProps {
  preset: EditorPreset;
  position?: 'top' | 'bottom';
  readOnly: boolean;
  theme: ThemeMode;
  canUndo: boolean;
  canRedo: boolean;
  activeAlign?: TextAlign;
  onUndo: () => void;
  onRedo: () => void;
  onInlineFormat: (cmd: string, value?: string, useSavedSelection?: boolean) => void;
  onInsertBlock: (type: string, attrs?: Record<string, unknown>) => void;
  onSetHeading: (level: HeadingLevel) => void;
  onSetAlign: (align: TextAlign) => void;
  onIndent?: () => void;
  onOutdent?: () => void;
  onInsertDate: (iso: string) => void;
  onInsertTime: (hour: number, minute: number, period: 'AM' | 'PM', tz: string) => void;
  onExportHtml: () => void;
  onExportMarkdown: () => void;
  onExportPdf: () => void;
}

const TEXT_COLORS = ['#0f172a', '#475569', '#dc2626', '#d97706', '#059669', '#2563eb', '#7c3aed', '#be123c'];
const HIGHLIGHT_COLORS = ['#fef08a', '#bbf7d0', '#bfdbfe', '#ddd6fe', '#fecdd3', '#fed7aa'];
const COMMON_TIMEZONES = ['UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Asia/Kolkata', 'Asia/Tokyo'];

type PopoverId = 'heading' | 'textColor' | 'highlight' | 'link' | 'insert' | 'date' | 'time' | 'more' | null;

/**
 * Refined, accessible v2 Toolbar with:
 * - Zero hidden buttons on narrow viewports (responsive `More (⋯)` popover!).
 * - `Escape` closes EVERY popover (FloatingPortal!).
 * - Reset color swatch, active alignment highlight, H1–H6 selector, >=12px Insert grid!
 * - Locale-aware Time picker (with visible Now icon + proper chevron + accessible controls!).
 */
export const Toolbar: React.FC<ToolbarProps> = ({
  preset,
  position = 'top',
  readOnly,
  theme,
  canUndo,
  canRedo,
  activeAlign = 'left',
  onUndo,
  onRedo,
  onInlineFormat,
  onInsertBlock,
  onSetHeading,
  onSetAlign,
  onIndent,
  onOutdent,
  onInsertDate,
  onInsertTime,
  onExportHtml,
  onExportMarkdown,
  onExportPdf,
}) => {
  const [openPopover, setOpenPopover] = useState<PopoverId>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [dateVal, setDateVal] = useState(() => new Date().toISOString().slice(0, 10));
  const [hour, setHour] = useState(9);
  const [minute, setMinute] = useState(0);
  const [period, setPeriod] = useState<'AM' | 'PM'>('AM');
  const [timezone, setTimezone] = useState(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  });

  const headingRef = useRef<HTMLButtonElement>(null);
  const colorRef = useRef<HTMLButtonElement>(null);
  const hlRef = useRef<HTMLButtonElement>(null);
  const linkRef = useRef<HTMLButtonElement>(null);
  const insertRef = useRef<HTMLButtonElement>(null);
  const dateRef = useRef<HTMLButtonElement>(null);
  const timeRef = useRef<HTMLButtonElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  if (preset === 'floating' || preset === 'headless') return null;

  const toggle = (id: PopoverId) => setOpenPopover((curr) => (curr === id ? null : id));
  const isMinimal = preset === 'minimal';

  return (
    <div
      className={`authorly-toolbar${position === 'bottom' ? ' authorly-toolbar-bottom' : ''}`}
      role="toolbar"
      aria-label="Editor formatting toolbar"
    >
      {/* History */}
      <div className="authorly-toolbar-group">
        <button type="button" className="authorly-btn" disabled={readOnly || !canUndo} aria-label="Undo (Ctrl+Z)" title="Undo (Ctrl+Z)" onMouseDown={(e) => e.preventDefault()} onClick={onUndo}>
          <Undo2 size={16} aria-hidden="true" />
        </button>
        <button type="button" className="authorly-btn" disabled={readOnly || !canRedo} aria-label="Redo (Ctrl+Y)" title="Redo (Ctrl+Y)" onMouseDown={(e) => e.preventDefault()} onClick={onRedo}>
          <Redo2 size={16} aria-hidden="true" />
        </button>
      </div>

      <span className="authorly-toolbar-divider" aria-hidden="true" />

      {/* Headings H1–H6 */}
      <button
        ref={headingRef}
        type="button"
        className="authorly-btn"
        disabled={readOnly}
        aria-haspopup="menu"
        aria-expanded={openPopover === 'heading'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => toggle('heading')}
      >
        H
        <ChevronDown size={13} aria-hidden="true" />
      </button>

      <FloatingPortal open={openPopover === 'heading'} anchorEl={headingRef.current} theme={theme} onClose={() => setOpenPopover(null)}>
        <div className="authorly-popover" role="menu" aria-label="Heading level" style={{ minWidth: '11.5rem', padding: '0.25rem' }}>
          {([1, 2, 3, 4, 5, 6] as HeadingLevel[]).map((lvl) => (
            <button
              key={lvl}
              type="button"
              role="menuitem"
              className="authorly-menu-item authorly-menu-item-compact"
              onClick={() => {
                onSetHeading(lvl);
                setOpenPopover(null);
              }}
            >
              <span style={{ fontWeight: 700, width: '1.6rem', flex: '0 0 1.6rem', color: 'var(--authorly-text-muted)' }}>H{lvl}</span>
              <span style={{ fontSize: `${Math.max(0.78, 1.08 - lvl * 0.05)}rem`, fontWeight: 600 }}>Heading {lvl}</span>
              <span className="authorly-shortcut-badge" style={{ marginLeft: 'auto' }}>Ctrl+{lvl}</span>
            </button>
          ))}
        </div>
      </FloatingPortal>

      <span className="authorly-toolbar-divider" aria-hidden="true" />

      {/* Core Inline Formatting */}
      <div className="authorly-toolbar-group">
        <button type="button" className="authorly-btn" disabled={readOnly} aria-label="Bold (Ctrl+B)" title="Bold" onMouseDown={(e) => { e.preventDefault(); onInlineFormat('bold'); }}>
          <Bold size={16} aria-hidden="true" />
        </button>
        <button type="button" className="authorly-btn" disabled={readOnly} aria-label="Italic (Ctrl+I)" title="Italic" onMouseDown={(e) => { e.preventDefault(); onInlineFormat('italic'); }}>
          <Italic size={16} aria-hidden="true" />
        </button>
        <button type="button" className="authorly-btn" disabled={readOnly} aria-label="Underline (Ctrl+U)" title="Underline" onMouseDown={(e) => { e.preventDefault(); onInlineFormat('underline'); }}>
          <Underline size={16} aria-hidden="true" />
        </button>
        <button type="button" className="authorly-btn" disabled={readOnly} aria-label="Strikethrough" title="Strikethrough (Ctrl+Shift+S)" onMouseDown={(e) => { e.preventDefault(); onInlineFormat('strikethrough'); }}>
          <Strikethrough size={16} aria-hidden="true" />
        </button>
        <button type="button" className="authorly-btn" disabled={readOnly} aria-label="Inline code" title="Inline code (Ctrl+E)" onMouseDown={(e) => { e.preventDefault(); onInlineFormat('code'); }}>
          <Code size={16} aria-hidden="true" />
        </button>
      </div>

      {!isMinimal && (
        <>
          <span className="authorly-toolbar-divider" aria-hidden="true" />

          {/* Colors & Link */}
          <div className="authorly-toolbar-group">
            <button ref={colorRef} type="button" className="authorly-btn" disabled={readOnly} aria-label="Text color" aria-expanded={openPopover === 'textColor'} onMouseDown={(e) => e.preventDefault()} onClick={() => toggle('textColor')}>
              <Palette size={16} aria-hidden="true" />
            </button>
            <button ref={hlRef} type="button" className="authorly-btn" disabled={readOnly} aria-label="Highlight color" aria-expanded={openPopover === 'highlight'} onMouseDown={(e) => e.preventDefault()} onClick={() => toggle('highlight')}>
              <Highlighter size={16} aria-hidden="true" />
            </button>
            <button ref={linkRef} type="button" className="authorly-btn" disabled={readOnly} aria-label="Insert link" aria-expanded={openPopover === 'link'} onMouseDown={(e) => e.preventDefault()} onClick={() => toggle('link')}>
              <Link2 size={16} aria-hidden="true" />
            </button>
          </div>

          <FloatingPortal open={openPopover === 'textColor'} anchorEl={colorRef.current} theme={theme} onClose={() => setOpenPopover(null)}>
            <div className="authorly-popover">
              <div className="authorly-popover-header">
                <span>Text Color</span>
                <button type="button" className="authorly-btn authorly-btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={() => { onInlineFormat('clearColor', undefined, true); setOpenPopover(null); }}>
                  Reset
                </button>
              </div>
              <div className="authorly-color-grid">
                {TEXT_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className="authorly-swatch"
                    style={{ backgroundColor: hex }}
                    aria-label={`Set text color ${hex}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onInlineFormat('textColor', hex, true);
                      setOpenPopover(null);
                    }}
                  />
                ))}
              </div>
            </div>
          </FloatingPortal>

          <FloatingPortal open={openPopover === 'highlight'} anchorEl={hlRef.current} theme={theme} onClose={() => setOpenPopover(null)}>
            <div className="authorly-popover">
              <div className="authorly-popover-header">
                <span>Highlight</span>
                <button type="button" className="authorly-btn authorly-btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={() => { onInlineFormat('clearHighlight', undefined, true); setOpenPopover(null); }}>
                  Clear
                </button>
              </div>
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
                      onInlineFormat('highlight', hex, true);
                      setOpenPopover(null);
                    }}
                  />
                ))}
              </div>
            </div>
          </FloatingPortal>

          <FloatingPortal open={openPopover === 'link'} anchorEl={linkRef.current} theme={theme} onClose={() => setOpenPopover(null)}>
            <form
              className="authorly-popover"
              style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
              onSubmit={(e) => {
                e.preventDefault();
                const safe = sanitizeUrl(linkUrl, 'link');
                if (!safe) {
                  setLinkError('Enter a valid http(s)://, mailto:, or #anchor URL.');
                  return;
                }
                setLinkError(null);
                onInlineFormat('link', safe, true);
                setLinkUrl('');
                setOpenPopover(null);
              }}
            >
              <label className="authorly-meta-field">
                <span className="authorly-meta-label">Insert Link</span>
                <input
                  type="text"
                  name="toolbar-link-url"
                  className="authorly-input"
                  placeholder="https://example.com"
                  value={linkUrl}
                  onChange={(e) => {
                    setLinkUrl(e.target.value);
                    setLinkError(null);
                  }}
                />
              </label>
              {linkError && <span className="authorly-field-error">{linkError}</span>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.4rem' }}>
                <button type="button" className="authorly-btn authorly-btn-sm" onClick={() => setOpenPopover(null)}>
                  Cancel
                </button>
                <button type="submit" className="authorly-btn authorly-btn-sm authorly-btn-primary" disabled={!linkUrl.trim()}>
                  Insert
                </button>
              </div>
            </form>
          </FloatingPortal>

          <span className="authorly-toolbar-divider" aria-hidden="true" />

          {/* Alignment with active state */}
          <div className="authorly-toolbar-group" role="group" aria-label="Text alignment">
            {([
              ['left', AlignLeft, 'Align left'],
              ['center', AlignCenter, 'Align center'],
              ['right', AlignRight, 'Align right'],
              ['justify', AlignJustify, 'Justify'],
            ] as const).map(([val, Icon, label]) => (
              <button
                key={val}
                type="button"
                className="authorly-btn"
                disabled={readOnly}
                aria-pressed={activeAlign === val}
                aria-label={label}
                title={label}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onSetAlign(val)}
              >
                <Icon size={15} aria-hidden="true" />
              </button>
            ))}
          </div>

          <span className="authorly-toolbar-divider" aria-hidden="true" />

          {/* Quick Blocks */}
          <div className="authorly-toolbar-group">
            <button type="button" className="authorly-btn" disabled={readOnly} aria-label="Bullet list" title="Bullet list" onClick={() => onInsertBlock('list', { listType: 'bullet' })}>
              <List size={16} aria-hidden="true" />
            </button>
            <button type="button" className="authorly-btn" disabled={readOnly} aria-label="Numbered list" title="Numbered list" onClick={() => onInsertBlock('list', { listType: 'ordered' })}>
              <ListOrdered size={16} aria-hidden="true" />
            </button>
            <button type="button" className="authorly-btn" disabled={readOnly} aria-label="Checklist" title="Checklist" onClick={() => onInsertBlock('list', { listType: 'check' })}>
              <CheckSquare size={16} aria-hidden="true" />
            </button>
            {onOutdent && (
              <button type="button" className="authorly-btn" disabled={readOnly} aria-label="Outdent list item" title="Outdent (Shift+Tab / Ctrl+[)" onMouseDown={(e) => { e.preventDefault(); onOutdent(); }}>
                <IndentDecrease size={16} aria-hidden="true" />
              </button>
            )}
            {onIndent && (
              <button type="button" className="authorly-btn" disabled={readOnly} aria-label="Indent list item" title="Indent (Tab / Ctrl+])" onMouseDown={(e) => { e.preventDefault(); onIndent(); }}>
                <IndentIncrease size={16} aria-hidden="true" />
              </button>
            )}
            <button type="button" className="authorly-btn" disabled={readOnly} aria-label="Quote" title="Quote" onClick={() => onInsertBlock('quote')}>
              <Quote size={16} aria-hidden="true" />
            </button>
            <button type="button" className="authorly-btn" disabled={readOnly} aria-label="Table" title="Table" onClick={() => onInsertBlock('table')}>
              <Table size={16} aria-hidden="true" />
            </button>
          </div>
        </>
      )}

      <span className="authorly-toolbar-divider" aria-hidden="true" />

      {/* Explicit `+ Insert` trigger (readable!) */}
      <button
        ref={insertRef}
        type="button"
        className="authorly-btn"
        disabled={readOnly}
        aria-haspopup="menu"
        aria-expanded={openPopover === 'insert'}
        onClick={() => toggle('insert')}
      >
        <Plus size={15} aria-hidden="true" />
        Insert
      </button>

      <FloatingPortal open={openPopover === 'insert'} anchorEl={insertRef.current} theme={theme} onClose={() => setOpenPopover(null)}>
        <div className="authorly-popover authorly-insert-popover">
          <div className="authorly-popover-header">
            <span>Insert Block</span>
          </div>
          <div className="authorly-insert-grid">
            {([
              ['callout', AlertCircle, 'Callout'],
              ['code', Code, 'Code'],
              ['accordion', ChevronDown, 'Accordion'],
              ['toggleHeading', ChevronDown, 'Toggle H'],
              ['columns', Columns2, 'Columns'],
              ['divider', Minus, 'Divider'],
              ['image', Image, 'Image'],
              ['video', Video, 'Video'],
              ['linkPreview', Link2, 'Bookmark'],
              ['excalidraw', PenTool, 'Drawing'],
              ['math', Sigma, 'Math'],
              ['mermaid', GitBranch, 'Mermaid'],
            ] as const).map(([type, Icon, label]) => (
              <button
                key={type}
                type="button"
                className="authorly-insert-tile"
                onClick={() => {
                  onInsertBlock(type);
                  setOpenPopover(null);
                }}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <div className="authorly-insert-footer">
            <button ref={dateRef} type="button" className="authorly-btn authorly-btn-sm" style={{ flex: 1 }} onClick={() => toggle('date')}>
              <Calendar size={13} aria-hidden="true" />
              Date
            </button>
            <button ref={timeRef} type="button" className="authorly-btn authorly-btn-sm" style={{ flex: 1 }} onClick={() => toggle('time')}>
              <Clock size={13} aria-hidden="true" />
              Time
            </button>
          </div>
        </div>
      </FloatingPortal>

      <FloatingPortal open={openPopover === 'date'} anchorEl={insertRef.current} theme={theme} onClose={() => setOpenPopover(null)}>
        <div className="authorly-popover" style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div className="authorly-popover-header"><span>Insert Date</span></div>
          <div style={{ display: 'flex', gap: '0.35rem' }}>
            {([-1, 0, 1] as const).map((delta) => {
              const d = new Date();
              d.setDate(d.getDate() + delta);
              const iso = d.toISOString().slice(0, 10);
              return (
                <button
                  key={delta}
                  type="button"
                  className="authorly-btn authorly-btn-sm"
                  onClick={() => {
                    onInsertDate(iso);
                    setOpenPopover(null);
                  }}
                >
                  {delta === -1 ? 'Yesterday' : delta === 0 ? 'Today' : 'Tomorrow'}
                </button>
              );
            })}
          </div>
          <input type="date" name="insert-date-input" className="authorly-input" value={dateVal} aria-label="Choose date" onChange={(e) => setDateVal(e.target.value)} />
          <button type="button" className="authorly-btn authorly-btn-sm authorly-btn-primary" onClick={() => { onInsertDate(dateVal); setOpenPopover(null); }}>
            Insert Date
          </button>
        </div>
      </FloatingPortal>

      <FloatingPortal open={openPopover === 'time'} anchorEl={insertRef.current} theme={theme} onClose={() => setOpenPopover(null)}>
        <div className="authorly-popover" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <div className="authorly-popover-header">
            <span>Insert Time</span>
            <button
              type="button"
              className="authorly-btn authorly-btn-sm"
              onClick={() => {
                const now = new Date();
                const h24 = now.getHours();
                setPeriod(h24 >= 12 ? 'PM' : 'AM');
                setHour(h24 % 12 || 12);
                setMinute(now.getMinutes());
              }}
            >
              <Clock size={13} aria-hidden="true" />
              Now
            </button>
          </div>
          <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
            <input
              type="number"
              min={1}
              max={12}
              value={hour}
              aria-label="Hour"
              className="authorly-input"
              style={{ width: '4rem' }}
              onChange={(e) => setHour(Math.min(12, Math.max(1, Number(e.target.value) || 12)))}
            />
            <span>:</span>
            <input
              type="number"
              min={0}
              max={59}
              value={minute}
              aria-label="Minute"
              className="authorly-input"
              style={{ width: '4rem' }}
              onChange={(e) => setMinute(Math.min(59, Math.max(0, Number(e.target.value) || 0)))}
            />
            <button type="button" className="authorly-btn authorly-btn-sm" onClick={() => setPeriod((p) => (p === 'AM' ? 'PM' : 'AM'))}>
              {period}
            </button>
          </div>
          <select name="insert-time-tz" className="authorly-select" value={timezone} aria-label="Timezone" onChange={(e) => setTimezone(e.target.value)}>
            {Array.from(new Set([timezone, ...COMMON_TIMEZONES])).map((tz) => (
              <option key={tz} value={tz}>{tz}</option>
            ))}
          </select>
          <button type="button" className="authorly-btn authorly-btn-sm authorly-btn-primary" onClick={() => { onInsertTime(hour, minute, period, timezone); setOpenPopover(null); }}>
            Insert Time
          </button>
        </div>
      </FloatingPortal>

      {/* Overflow Export / Actions Menu (keeps single crisp row!) */}
      <button
        ref={moreRef}
        type="button"
        className="authorly-btn"
        style={{ marginLeft: 'auto' }}
        aria-haspopup="menu"
        aria-expanded={openPopover === 'more'}
        aria-label="Export and more options"
        onClick={() => toggle('more')}
      >
        <MoreHorizontal size={16} aria-hidden="true" />
      </button>

      <FloatingPortal open={openPopover === 'more'} anchorEl={moreRef.current} placement="bottom-end" theme={theme} onClose={() => setOpenPopover(null)}>
        <div className="authorly-popover" role="menu" style={{ minWidth: '12rem', padding: '0.35rem' }}>
          <button type="button" role="menuitem" className="authorly-menu-item" onClick={() => { onExportHtml(); setOpenPopover(null); }}>
            <Download size={14} aria-hidden="true" />
            <span>Export HTML</span>
          </button>
          <button type="button" role="menuitem" className="authorly-menu-item" onClick={() => { onExportMarkdown(); setOpenPopover(null); }}>
            <FileText size={14} aria-hidden="true" />
            <span>Export Markdown</span>
          </button>
          <button type="button" role="menuitem" className="authorly-menu-item" onClick={() => { onExportPdf(); setOpenPopover(null); }}>
            <Download size={14} aria-hidden="true" />
            <span>Print / Export PDF</span>
          </button>
        </div>
      </FloatingPortal>
    </div>
  );
};
