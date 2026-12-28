import React, { useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Columns2,
  Copy,
  Hash,
  Plus,
  Rows3,
  Trash2,
  WrapText,
} from 'lucide-react';
import type { BlockNode, CalloutType, DividerStyle, TextAlign, ThemeMode } from '../../core/model/types';
import { CALLOUT_ICON_SVGS } from '../../core/serialization/html-emitter';
import { CODE_LANGUAGES, normalizeCodeLanguage } from '../../syntax/languages';
import { highlightCodeToHtml, highlightOverlayHtml } from '../../syntax/prism-engine';
import { MathRender, MermaidRender } from '../../renderer/lazy-embeds';
import { FloatingPortal } from '../ui/FloatingPortal';

export const CodeBlockView: React.FC<{
  block: BlockNode;
  readOnly: boolean;
  onUpdateAttrs: (attrs: Record<string, unknown>) => void;
  onExitBelow?: () => void;
}> = ({ block, readOnly, onUpdateAttrs, onExitBelow }) => {
  const [copied, setCopied] = useState(false);
  const language = normalizeCodeLanguage(String(block.attrs.language ?? 'plaintext'));
  const code = String(block.attrs.code ?? '');
  const filename = String(block.attrs.filename ?? '');
  const lineNumbers = Boolean(block.attrs.lineNumbers);
  const wrapLines = Boolean(block.attrs.wrapLines);
  const highlightLines = String(block.attrs.highlightLines ?? '');
  const diff = Boolean(block.attrs.diff);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (readOnly) return;
    const el = e.currentTarget;

    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && onExitBelow) {
      e.preventDefault();
      e.stopPropagation();
      onExitBelow();
      return;
    }

    // Enter auto-indentation
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const lineStart = code.lastIndexOf('\n', start - 1) + 1;
      const currentLine = code.slice(lineStart, start);
      const indent = currentLine.match(/^\s*/)?.[0] ?? '';
      if (indent.length > 0) {
        e.preventDefault();
        const next = `${code.slice(0, start)}\n${indent}${code.slice(end)}`;
        onUpdateAttrs({ code: next });
        window.requestAnimationFrame(() => {
          el.selectionStart = start + 1 + indent.length;
          el.selectionEnd = start + 1 + indent.length;
        });
        return;
      }
    }

    // Multi-line Tab / Shift+Tab indent & dedent
    if (e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      const start = el.selectionStart;
      const end = el.selectionEnd;

      if (start !== end) {
        const blockStart = code.lastIndexOf('\n', start - 1) + 1;
        const blockEndRaw = code.indexOf('\n', end);
        const blockEnd = blockEndRaw === -1 ? code.length : blockEndRaw;
        const selected = code.slice(blockStart, blockEnd);
        const lines = selected.split('\n');
        let deltaFirst = 0;
        let deltaTotal = 0;
        const nextLines = lines.map((line, i) => {
          if (e.shiftKey) {
            if (line.startsWith('  ')) {
              if (i === 0) deltaFirst = -2;
              deltaTotal -= 2;
              return line.slice(2);
            }
            if (line.startsWith('\t') || line.startsWith(' ')) {
              if (i === 0) deltaFirst = -1;
              deltaTotal -= 1;
              return line.slice(1);
            }
            return line;
          }
          if (i === 0) deltaFirst = 2;
          deltaTotal += 2;
          return `  ${line}`;
        });
        const next = code.slice(0, blockStart) + nextLines.join('\n') + code.slice(blockEnd);
        onUpdateAttrs({ code: next });
        window.requestAnimationFrame(() => {
          el.selectionStart = Math.max(blockStart, start + deltaFirst);
          el.selectionEnd = Math.max(el.selectionStart, end + deltaTotal);
        });
        return;
      }

      if (e.shiftKey) {
        const lineStart = code.lastIndexOf('\n', start - 1) + 1;
        if (code.slice(lineStart, lineStart + 2) === '  ') {
          const next = code.slice(0, lineStart) + code.slice(lineStart + 2);
          onUpdateAttrs({ code: next });
          window.requestAnimationFrame(() => {
            el.selectionStart = Math.max(lineStart, start - 2);
            el.selectionEnd = Math.max(lineStart, end - 2);
          });
        }
      } else {
        const next = `${code.slice(0, start)}  ${code.slice(end)}`;
        onUpdateAttrs({ code: next });
        window.requestAnimationFrame(() => {
          el.selectionStart = start + 2;
          el.selectionEnd = start + 2;
        });
      }
    }
  };

  const hasDecorations = Boolean(highlightLines.trim()) || diff;
  const overlay = hasDecorations
    ? highlightCodeToHtml(code, language, { highlightLines, diff, lineNumbers: false })
    : highlightOverlayHtml(code, language);
  const lineCount = Math.max(1, code.split('\n').length);

  return (
    <figure className={`authorly-code-card${wrapLines ? ' authorly-code-wrap' : ''}`} data-authorly-language={language}>
      <div className="authorly-code-header">
        <span className="authorly-code-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>

        <select
          id={`code-lang-${block.id}`}
          name={`code-lang-${block.id}`}
          className="authorly-select"
          value={language}
          disabled={readOnly}
          aria-label="Code language"
          onChange={(e) => onUpdateAttrs({ language: normalizeCodeLanguage(e.target.value) })}
        >
          {CODE_LANGUAGES.map((spec) => (
            <option key={spec.id} value={spec.id}>
              {spec.label}
            </option>
          ))}
        </select>

        {!readOnly && (
          <input
            type="text"
            name={`code-file-${block.id}`}
            className="authorly-input authorly-code-meta-input"
            placeholder="filename.ts"
            value={filename}
            aria-label="Code filename"
            onChange={(e) => onUpdateAttrs({ filename: e.target.value })}
          />
        )}

        {!readOnly && (
          <input
            type="text"
            name={`code-hl-${block.id}`}
            className="authorly-input authorly-code-hl-input"
            placeholder="Lines: 1,3-5"
            value={highlightLines}
            aria-label="Highlighted lines"
            onChange={(e) => onUpdateAttrs({ highlightLines: e.target.value })}
          />
        )}

        {!readOnly && (
          <div className="authorly-code-toggles">
            <button
              type="button"
              className="authorly-btn authorly-btn-sm"
              aria-pressed={lineNumbers}
              aria-label="Toggle line numbers"
              title="Line numbers"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onUpdateAttrs({ lineNumbers: !lineNumbers })}
            >
              <Hash size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="authorly-btn authorly-btn-sm"
              aria-pressed={wrapLines}
              aria-label="Toggle word wrap"
              title="Wrap lines"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onUpdateAttrs({ wrapLines: !wrapLines })}
            >
              <WrapText size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="authorly-btn authorly-btn-sm"
              aria-pressed={diff}
              aria-label="Toggle diff highlight"
              title="Diff mode (+ / - lines)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onUpdateAttrs({ diff: !diff })}
            >
              ±
            </button>
          </div>
        )}

        <button
          type="button"
          className="authorly-code-copy"
          aria-live="polite"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void handleCopy()}
        >
          {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      {/* Synchronized single scroll container — line numbers, Prism tokens & textarea NEVER desync! */}
      <div className="authorly-code-body-row">
        {lineNumbers && (
          <div className="authorly-code-gutter-nums" aria-hidden="true">
            {Array.from({ length: lineCount }, (_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>
        )}
        <div className="authorly-code-scroll-sync">
          <div className={`authorly-code-editor-stage${wrapLines ? ' authorly-code-stage-wrap' : ''}`}>
            <pre
              className={`authorly-code-highlight-layer${wrapLines ? ' authorly-code-wrap-input' : ''}`}
              aria-hidden="true"
              dangerouslySetInnerHTML={{ __html: overlay || '\u200B' }}
            />
            <textarea
              id={`code-body-${block.id}`}
              name={`code-body-${block.id}`}
              className={`authorly-code-textarea${wrapLines ? ' authorly-code-wrap-input' : ''}`}
              value={code}
              readOnly={readOnly}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-label="Code editor"
              onChange={(e) => onUpdateAttrs({ code: e.target.value })}
              onKeyDown={handleKeyDown}
            />
          </div>
        </div>
      </div>
    </figure>
  );
};

const CALLOUT_TYPES: Array<{ id: CalloutType; label: string }> = [
  { id: 'info', label: 'Info' },
  { id: 'note', label: 'Note' },
  { id: 'tip', label: 'Tip' },
  { id: 'success', label: 'Success' },
  { id: 'warning', label: 'Warning' },
  { id: 'error', label: 'Error' },
];

export const CalloutHeaderView: React.FC<{
  block: BlockNode;
  readOnly: boolean;
  theme: ThemeMode;
  onUpdateAttrs: (attrs: Record<string, unknown>) => void;
  children: React.ReactNode;
}> = ({ block, readOnly, theme, onUpdateAttrs, children }) => {
  const iconRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const rawType = String(block.attrs.calloutType ?? 'info');
  const calloutType: CalloutType = CALLOUT_TYPES.some((c) => c.id === rawType)
    ? (rawType as CalloutType)
    : 'info';
  const title = String(block.attrs.title ?? '');
  const align = typeof block.attrs.align === 'string' ? (block.attrs.align as TextAlign) : undefined;

  return (
    <aside className={`authorly-callout authorly-callout-${calloutType}`} role="note" style={align ? { textAlign: align } : undefined}>
      <button
        ref={iconRef}
        type="button"
        className="authorly-callout-icon"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={`Change callout type (currently ${calloutType})`}
        disabled={readOnly}
        onClick={() => !readOnly && setMenuOpen((v) => !v)}
        dangerouslySetInnerHTML={{ __html: CALLOUT_ICON_SVGS[calloutType] }}
      />

      <FloatingPortal
        open={menuOpen && !readOnly}
        anchorEl={iconRef.current}
        placement="bottom-start"
        theme={theme}
        onClose={() => setMenuOpen(false)}
      >
        <div className="authorly-popover" role="menu" aria-label="Callout types" style={{ minWidth: '10rem', padding: '0.35rem' }}>
          {CALLOUT_TYPES.map((ct) => (
            <button
              key={ct.id}
              type="button"
              role="menuitem"
              className="authorly-menu-item"
              data-active={ct.id === calloutType ? 'true' : undefined}
              onClick={() => {
                onUpdateAttrs({ calloutType: ct.id });
                setMenuOpen(false);
              }}
            >
              <span
                className="authorly-callout-icon"
                style={{ width: '1.15rem', height: '1.15rem', marginTop: 0, color: `var(--authorly-${ct.id}-fg)` }}
                dangerouslySetInnerHTML={{ __html: CALLOUT_ICON_SVGS[ct.id] }}
              />
              <span style={{ fontSize: 'var(--authorly-text-sm)' }}>{ct.label}</span>
            </button>
          ))}
        </div>
      </FloatingPortal>

      <div className="authorly-callout-content">
        {!readOnly ? (
          <input
            type="text"
            name={`callout-title-${block.id}`}
            className="authorly-callout-title authorly-callout-title-input"
            placeholder="Optional title…"
            value={title}
            aria-label="Callout title"
            onChange={(e) => onUpdateAttrs({ title: e.target.value })}
          />
        ) : (
          title && <div className="authorly-callout-title">{title}</div>
        )}
        <div className="authorly-callout-body">{children}</div>
      </div>
    </aside>
  );
};

export const AccordionBlockView: React.FC<{
  block: BlockNode;
  readOnly: boolean;
  isToggleHeading?: boolean;
  onUpdateAttrs: (attrs: Record<string, unknown>) => void;
  children: React.ReactNode;
}> = ({ block, readOnly, isToggleHeading = false, onUpdateAttrs, children }) => {
  const open = Boolean(block.attrs.open);
  const title = String(block.attrs.title ?? (isToggleHeading ? 'Toggle heading' : 'Accordion item'));
  const align = typeof block.attrs.align === 'string' ? (block.attrs.align as TextAlign) : undefined;

  return (
    <div
      className={isToggleHeading ? 'authorly-toggle-heading' : 'authorly-accordion'}
      style={align ? { textAlign: align } : undefined}
    >
      <div className={isToggleHeading ? 'authorly-toggle-heading-summary' : 'authorly-accordion-summary'}>
        {!readOnly ? (
          <input
            type="text"
            name={`acc-title-${block.id}`}
            className="authorly-accordion-title-input"
            value={title}
            aria-label={isToggleHeading ? 'Toggle heading title' : 'Accordion title'}
            onChange={(e) => onUpdateAttrs({ title: e.target.value })}
          />
        ) : (
          <span style={{ flex: 1 }}>{title}</span>
        )}
        <button
          type="button"
          className="authorly-btn authorly-btn-sm authorly-accordion-chevron-btn"
          aria-expanded={open}
          aria-label={open ? 'Collapse section' : 'Expand section'}
          onClick={() => onUpdateAttrs({ open: !open })}
        >
          <ChevronDown
            size={16}
            aria-hidden="true"
            style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 150ms ease' }}
          />
        </button>
      </div>
      {open && (
        <div className={isToggleHeading ? 'authorly-toggle-heading-body' : 'authorly-accordion-body'}>
          {children}
        </div>
      )}
    </div>
  );
};

export const DividerBlockView: React.FC<{
  block: BlockNode;
  readOnly: boolean;
  onUpdateAttrs: (attrs: Record<string, unknown>) => void;
}> = ({ block, readOnly, onUpdateAttrs }) => {
  const style = (String(block.attrs.style ?? 'solid') as DividerStyle);
  const label = String(block.attrs.label ?? '');

  return (
    <div className="authorly-divider-block">
      {label ? (
        <div role="separator" className={`authorly-divider authorly-divider-${style} authorly-divider-labeled`}>
          <span>{label}</span>
        </div>
      ) : (
        <hr className={`authorly-divider authorly-divider-${style}`} />
      )}
      {!readOnly && (
        <div className="authorly-media-controls authorly-hover-controls" style={{ width: 'fit-content', margin: '0 auto' }}>
          {(['solid', 'dashed', 'dotted', 'double', 'stars'] as DividerStyle[]).map((s) => (
            <button
              key={s}
              type="button"
              className="authorly-btn authorly-btn-sm"
              aria-pressed={style === s}
              onClick={() => onUpdateAttrs({ style: s })}
            >
              {s}
            </button>
          ))}
          <input
            type="text"
            name={`div-label-${block.id}`}
            className="authorly-input"
            placeholder="Label…"
            value={label}
            aria-label="Divider label"
            style={{ width: '6rem', height: '1.75rem', fontSize: 'var(--authorly-text-xs)' }}
            onChange={(e) => onUpdateAttrs({ label: e.target.value })}
          />
        </div>
      )}
    </div>
  );
};

export const MathBlockView: React.FC<{
  block: BlockNode;
  readOnly: boolean;
  onUpdateAttrs: (attrs: Record<string, unknown>) => void;
}> = ({ block, readOnly, onUpdateAttrs }) => {
  const latex = String(block.attrs.latex ?? '');
  return (
    <div className="authorly-math-block">
      {!readOnly && (
        <textarea
          name={`math-${block.id}`}
          className="authorly-textarea"
          rows={2}
          value={latex}
          aria-label="LaTeX equation"
          placeholder="E = mc^2"
          style={{ marginBottom: '0.6rem' }}
          onChange={(e) => onUpdateAttrs({ latex: e.target.value })}
        />
      )}
      <MathRender latex={latex} displayMode />
    </div>
  );
};

export const MermaidBlockView: React.FC<{
  block: BlockNode;
  readOnly: boolean;
  theme: ThemeMode;
  onUpdateAttrs: (attrs: Record<string, unknown>) => void;
}> = ({ block, readOnly, theme, onUpdateAttrs }) => {
  const code = String(block.attrs.code ?? '');
  const caption = String(block.attrs.caption ?? '');
  const isDark = theme === 'dark' || theme === 'high-contrast';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      {!readOnly && (
        <textarea
          name={`mermaid-${block.id}`}
          className="authorly-textarea"
          rows={4}
          value={code}
          aria-label="Mermaid diagram code"
          onChange={(e) => onUpdateAttrs({ code: e.target.value })}
        />
      )}
      <MermaidRender code={code} darkMode={isDark} caption={caption || undefined} />
    </div>
  );
};

export const TableToolbarView: React.FC<{
  hasHeaderRow: boolean;
  striped: boolean;
  rowCount: number;
  colCount: number;
  onAddRow: () => void;
  onDeleteRow: () => void;
  onAddCol: () => void;
  onDeleteCol: () => void;
  onToggleHeader: () => void;
  onToggleStriped: () => void;
}> = ({
  hasHeaderRow,
  striped,
  rowCount,
  colCount,
  onAddRow,
  onDeleteRow,
  onAddCol,
  onDeleteCol,
  onToggleHeader,
  onToggleStriped,
}) => (
  <div className="authorly-table-toolbar authorly-hover-controls" role="toolbar" aria-label="Table controls">
    <button type="button" className="authorly-btn authorly-btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={onAddRow}>
      <Plus size={12} aria-hidden="true" />
      <Rows3 size={12} aria-hidden="true" />
      Row
    </button>
    <button type="button" className="authorly-btn authorly-btn-sm" disabled={rowCount <= 1} onMouseDown={(e) => e.preventDefault()} onClick={onDeleteRow}>
      <Trash2 size={12} aria-hidden="true" />
      Row
    </button>
    <button type="button" className="authorly-btn authorly-btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={onAddCol}>
      <Plus size={12} aria-hidden="true" />
      <Columns2 size={12} aria-hidden="true" />
      Col
    </button>
    <button type="button" className="authorly-btn authorly-btn-sm" disabled={colCount <= 1} onMouseDown={(e) => e.preventDefault()} onClick={onDeleteCol}>
      <Trash2 size={12} aria-hidden="true" />
      Col
    </button>
    <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={hasHeaderRow} onMouseDown={(e) => e.preventDefault()} onClick={onToggleHeader}>
      Header Row
    </button>
    <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={striped} onMouseDown={(e) => e.preventDefault()} onClick={onToggleStriped}>
      Striped
    </button>
  </div>
);
