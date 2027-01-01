import React, { useEffect, useMemo, useRef } from 'react';
import type { AuthorlyDocument, BlockNode, ThemeMode } from '../core/model/types';
import { assignHeadingIds } from '../core/model/ids';
import { getBlockPlainText } from '../core/model/metrics';
import { parseHtmlToDocument } from '../core/serialization/html-parser';
import {
  CALLOUT_ICON_SVGS,
  CHEVRON_SVG,
  serializeInlineToHtml,
} from '../core/serialization/html-emitter';
import { resolveVideoEmbed, sanitizeUrl } from '../core/serialization/sanitize-shared';
import { getCodeLanguageLabel, getCodeLanguageSpec } from '../syntax/languages';
import { highlightCodeToHtml } from '../syntax/prism-engine';
import { MathRender, MermaidRender } from './lazy-embeds';
import { attachCopyHandlers } from './process-html';

export interface AuthorlyRendererProps {
  /** Pass either canonical `document` OR `html` string. */
  document?: AuthorlyDocument;
  html?: string;
  theme?: ThemeMode;
  darkMode?: boolean;
  enableCodeCopy?: boolean;
  enableHeadingIds?: boolean;
  enableSyntaxHighlighting?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Single-pass, zero-hydration-flash React Renderer.
 * - ZERO `<div>` splitting around `<pre><code>` (nested blocks inside quotes/lists/callouts/accordions never corrupt!).
 * - ZERO `code.trim()` leading-indentation loss!
 * - ZERO inline `<style>` tags (strict CSP friendly!).
 * - Disabled checkboxes faithfully match `checked` state in read-only mode!
 * - Empty video/image/linkPreview blocks emit nothing (no 290px blank boxes!).
 * - Shares `prose.css` + `blocks.css` with Editor for 1:1 visual parity!
 */
export const AuthorlyRenderer: React.FC<AuthorlyRendererProps> = ({
  document: docProp,
  html,
  theme,
  darkMode,
  enableCodeCopy = true,
  enableHeadingIds = true,
  enableSyntaxHighlighting = true,
  className = '',
  style,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const resolvedTheme: ThemeMode = theme ?? (darkMode ? 'dark' : 'light');
  const isDark = resolvedTheme === 'dark' || resolvedTheme === 'high-contrast';

  const doc = useMemo<AuthorlyDocument | null>(() => {
    if (docProp) return docProp;
    if (!html || !html.trim()) return null;
    if (typeof DOMParser === 'undefined') return null;
    return parseHtmlToDocument(html);
  }, [docProp, html]);

  const headingIdMap = useMemo(() => {
    if (!doc || !enableHeadingIds) return new Map<string, string>();
    const entries: Array<{ blockId: string; level: number; text: string; id?: string }> = [];
    const visit = (blocks: BlockNode[]) => {
      for (const b of blocks) {
        if (b.type === 'heading' || b.type === 'toggleHeading') {
          entries.push({
            blockId: b.id,
            level: Math.min(6, Math.max(1, Number(b.attrs.level) || 2)),
            text: b.type === 'toggleHeading' ? String(b.attrs.title ?? '') : getBlockPlainText(b),
            id: typeof b.attrs.slug === 'string' ? b.attrs.slug : undefined,
          });
        }
        if (b.children) visit(b.children);
      }
    };
    visit(doc.blocks);
    const assigned = assignHeadingIds(entries);
    const map = new Map<string, string>();
    for (const item of assigned) map.set(item.blockId, item.id);
    return map;
  }, [doc, enableHeadingIds]);

  useEffect(() => {
    if (!containerRef.current || !enableCodeCopy) return;
    return attachCopyHandlers(containerRef.current);
  }, [enableCodeCopy, doc]);

  const renderBlock = (block: BlockNode): React.ReactNode => {
    switch (block.type) {
      case 'paragraph': {
        const align = typeof block.attrs.align === 'string' ? (block.attrs.align as React.CSSProperties['textAlign']) : undefined;
        const tint = typeof block.attrs.tint === 'string' ? block.attrs.tint : undefined;
        const variant = typeof block.attrs.variant === 'string' && block.attrs.variant !== 'default' ? `authorly-p-${block.attrs.variant}` : '';
        return (
          <p
            key={block.id}
            className={`authorly-p ${variant}`.trim()}
            style={{ textAlign: align, backgroundColor: tint }}
            dangerouslySetInnerHTML={{ __html: serializeInlineToHtml(block.content) }}
          />
        );
      }

      case 'heading': {
        const level = Math.min(6, Math.max(1, Number(block.attrs.level) || 2)) as 1 | 2 | 3 | 4 | 5 | 6;
        const Tag = `h${level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
        const align = typeof block.attrs.align === 'string' ? (block.attrs.align as React.CSSProperties['textAlign']) : undefined;
        return (
          <Tag
            key={block.id}
            id={headingIdMap.get(block.id)}
            className={`authorly-h authorly-h${level}`}
            style={{ textAlign: align }}
            dangerouslySetInnerHTML={{ __html: serializeInlineToHtml(block.content) }}
          />
        );
      }

      case 'toggleHeading': {
        const level = Math.min(6, Math.max(1, Number(block.attrs.level) || 2));
        const align = typeof block.attrs.align === 'string' ? (block.attrs.align as React.CSSProperties['textAlign']) : undefined;
        return (
          <details
            key={block.id}
            id={headingIdMap.get(block.id)}
            data-authorly-align={typeof block.attrs.align === 'string' ? block.attrs.align : undefined}
            className={`authorly-toggle-heading authorly-toggle-h${level}`}
            style={align ? { textAlign: align } : undefined}
            open={Boolean(block.attrs.open)}
          >
            <summary className="authorly-toggle-heading-summary">
              <span dangerouslySetInnerHTML={{ __html: CHEVRON_SVG }} />
              <span className="authorly-toggle-heading-text">{String(block.attrs.title ?? '')}</span>
            </summary>
            <div className="authorly-toggle-heading-body">
              {(block.children ?? []).map(renderBlock)}
            </div>
          </details>
        );
      }

      case 'quote': {
        const variant = typeof block.attrs.variant === 'string' && block.attrs.variant !== 'default' ? `authorly-quote-${block.attrs.variant}` : '';
        const citation = typeof block.attrs.citation === 'string' && block.attrs.citation.trim() ? block.attrs.citation.trim() : undefined;
        const citationUrl = typeof block.attrs.citationUrl === 'string' ? sanitizeUrl(block.attrs.citationUrl, 'link') : '';
        const align = typeof block.attrs.align === 'string' ? (block.attrs.align as React.CSSProperties['textAlign']) : undefined;
        return (
          <blockquote
            key={block.id}
            className={`authorly-quote ${variant}`.trim()}
            data-authorly-align={typeof block.attrs.align === 'string' ? block.attrs.align : undefined}
            style={align ? { textAlign: align } : undefined}
          >
            {(block.children ?? []).map(renderBlock)}
            {citation && (
              <cite className="authorly-quote-citation">
                {citationUrl ? (
                  <a href={citationUrl} target="_blank" rel="noopener noreferrer">
                    {citation}
                  </a>
                ) : (
                  citation
                )}
              </cite>
            )}
          </blockquote>
        );
      }

      case 'list': {
        const listType = block.attrs.listType === 'ordered' ? 'ordered' : block.attrs.listType === 'check' ? 'check' : 'bullet';
        const ListTag = listType === 'ordered' ? 'ol' : 'ul';
        const start = listType === 'ordered' && typeof block.attrs.start === 'number' && block.attrs.start !== 1 ? block.attrs.start : undefined;
        const listAlign = typeof block.attrs.align === 'string' ? (block.attrs.align as React.CSSProperties['textAlign']) : undefined;
        return (
          <ListTag
            key={block.id}
            start={start}
            className={`authorly-list authorly-list-${listType}`}
            data-authorly-align={typeof block.attrs.align === 'string' ? block.attrs.align : undefined}
            style={listAlign ? { textAlign: listAlign } : undefined}
          >
            {(block.children ?? []).map((item) => {
              const checked = Boolean(item.attrs.checked);
              const itemAlign = typeof item.attrs.align === 'string' ? (item.attrs.align as React.CSSProperties['textAlign']) : undefined;
              if (listType === 'check') {
                return (
                  <li
                    key={item.id}
                    className={`authorly-checklist-item${checked ? ' authorly-checked' : ''}`}
                    data-authorly-checked={checked ? 'true' : 'false'}
                    data-authorly-align={typeof item.attrs.align === 'string' ? item.attrs.align : undefined}
                    style={itemAlign ? { textAlign: itemAlign } : undefined}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled
                      readOnly
                      aria-label="Task item"
                    />
                    <div className="authorly-checklist-body">
                      {(item.children ?? []).map(renderBlock)}
                    </div>
                  </li>
                );
              }
              return (
                <li
                  key={item.id}
                  className="authorly-list-item"
                  data-authorly-align={typeof item.attrs.align === 'string' ? item.attrs.align : undefined}
                  style={itemAlign ? { textAlign: itemAlign } : undefined}
                >
                  {(item.children ?? []).map(renderBlock)}
                </li>
              );
            })}
          </ListTag>
        );
      }

      case 'code': {
        const spec = getCodeLanguageSpec(typeof block.attrs.language === 'string' ? block.attrs.language : 'plaintext');
        const code = typeof block.attrs.code === 'string' ? block.attrs.code : '';
        const filename = typeof block.attrs.filename === 'string' && block.attrs.filename.trim() ? block.attrs.filename.trim() : undefined;
        const lineNumbers = Boolean(block.attrs.lineNumbers);
        const wrapLines = Boolean(block.attrs.wrapLines);
        const highlightLines = typeof block.attrs.highlightLines === 'string' ? block.attrs.highlightLines : undefined;
        const diff = Boolean(block.attrs.diff);
        const htmlBody = enableSyntaxHighlighting
          ? highlightCodeToHtml(code, spec.id, { highlightLines, diff, lineNumbers })
          : undefined;

        return (
          <figure
            key={block.id}
            className={`authorly-code-card${wrapLines ? ' authorly-code-wrap' : ''}`}
            data-authorly-language={spec.id}
          >
            <div className="authorly-code-header">
              <span className="authorly-code-label">{filename ?? getCodeLanguageLabel(spec.id)}</span>
              {filename && <span className="authorly-code-lang-pill">{getCodeLanguageLabel(spec.id)}</span>}
              {enableCodeCopy && (
                <button
                  type="button"
                  className="authorly-code-copy"
                  data-authorly-copy="code"
                  aria-label="Copy code"
                >
                  Copy
                </button>
              )}
            </div>
            <pre className="authorly-code-pre" tabIndex={0}>
              {htmlBody !== undefined ? (
                <code className={`language-${spec.id}`} dangerouslySetInnerHTML={{ __html: htmlBody }} />
              ) : (
                <code className={`language-${spec.id}`}>{code}</code>
              )}
            </pre>
          </figure>
        );
      }

      case 'callout': {
        const rawType = String(block.attrs.calloutType ?? 'info');
        const calloutType = (['info', 'note', 'tip', 'success', 'warning', 'error'].includes(rawType)
          ? rawType
          : 'info') as keyof typeof CALLOUT_ICON_SVGS;
        const title = typeof block.attrs.title === 'string' && block.attrs.title.trim() ? block.attrs.title.trim() : undefined;
        const customIcon = typeof block.attrs.icon === 'string' && block.attrs.icon.trim() ? block.attrs.icon.trim() : undefined;
        const align = typeof block.attrs.align === 'string' ? (block.attrs.align as React.CSSProperties['textAlign']) : undefined;
        return (
          <aside
            key={block.id}
            role="note"
            className={`authorly-callout authorly-callout-${calloutType}`}
            data-authorly-callout-type={calloutType}
            data-authorly-align={typeof block.attrs.align === 'string' ? block.attrs.align : undefined}
            style={align ? { textAlign: align } : undefined}
          >
            {customIcon ? (
              <span className="authorly-callout-icon" aria-hidden="true">{customIcon}</span>
            ) : (
              <span
                className="authorly-callout-icon"
                aria-hidden="true"
                dangerouslySetInnerHTML={{ __html: CALLOUT_ICON_SVGS[calloutType] }}
              />
            )}
            <div className="authorly-callout-content">
              {title && <div className="authorly-callout-title">{title}</div>}
              <div className="authorly-callout-body">
                {(block.children ?? []).map(renderBlock)}
              </div>
            </div>
          </aside>
        );
      }

      case 'accordion': {
        const align = typeof block.attrs.align === 'string' ? (block.attrs.align as React.CSSProperties['textAlign']) : undefined;
        return (
          <details
            key={block.id}
            className="authorly-accordion"
            data-authorly-align={typeof block.attrs.align === 'string' ? block.attrs.align : undefined}
            style={align ? { textAlign: align } : undefined}
            open={Boolean(block.attrs.open)}
          >
            <summary className="authorly-accordion-summary">
              <span className="authorly-accordion-title">{String(block.attrs.title ?? 'Accordion')}</span>
              <span dangerouslySetInnerHTML={{ __html: CHEVRON_SVG }} />
            </summary>
            <div className="authorly-accordion-body">
              {(block.children ?? []).map(renderBlock)}
            </div>
          </details>
        );
      }

      case 'table': {
        const rows = block.children ?? [];
        const hasHeaderRow = block.attrs.hasHeaderRow !== false;
        const headRows = hasHeaderRow && rows.length > 0 ? [rows[0]] : [];
        const bodyRows = hasHeaderRow && rows.length > 0 ? rows.slice(1) : rows;
        const caption = typeof block.attrs.caption === 'string' && block.attrs.caption.trim() ? block.attrs.caption.trim() : undefined;

        const renderRow = (row: BlockNode, isHeader: boolean) => (
          <tr key={row.id}>
            {(row.children ?? []).map((cell) => {
              const Tag = isHeader || cell.attrs.header ? 'th' : 'td';
              return (
                <Tag
                  key={cell.id}
                  colSpan={typeof cell.attrs.colSpan === 'number' && cell.attrs.colSpan > 1 ? cell.attrs.colSpan : undefined}
                  rowSpan={typeof cell.attrs.rowSpan === 'number' && cell.attrs.rowSpan > 1 ? cell.attrs.rowSpan : undefined}
                  scope={Tag === 'th' ? (isHeader ? 'col' : 'row') : undefined}
                  style={{
                    textAlign: typeof cell.attrs.align === 'string' ? (cell.attrs.align as React.CSSProperties['textAlign']) : undefined,
                    backgroundColor: typeof cell.attrs.bgColor === 'string' ? cell.attrs.bgColor : undefined,
                    verticalAlign: typeof cell.attrs.valign === 'string' ? (cell.attrs.valign as React.CSSProperties['verticalAlign']) : undefined,
                  }}
                >
                  {(cell.children ?? []).map(renderBlock)}
                </Tag>
              );
            })}
          </tr>
        );

        return (
          <div key={block.id} className="authorly-table-scroll">
            <table className={`authorly-table${block.attrs.striped ? ' authorly-table-striped' : ''}`}>
              {caption && <caption>{caption}</caption>}
              {headRows.length > 0 && <thead>{headRows.map((r) => renderRow(r, true))}</thead>}
              {bodyRows.length > 0 && <tbody>{bodyRows.map((r) => renderRow(r, false))}</tbody>}
            </table>
          </div>
        );
      }

      case 'columns':
        return (
          <div
            key={block.id}
            className={`authorly-columns authorly-gap-${String(block.attrs.gap ?? 'md')}`}
            data-authorly-stack={block.attrs.stackOnMobile !== false ? 'true' : 'false'}
          >
            {(block.children ?? []).map((col) => (
              <div
                key={col.id}
                className="authorly-column"
                style={typeof col.attrs.width === 'number' ? { flex: `0 0 ${col.attrs.width}%` } : undefined}
              >
                {(col.children ?? []).map(renderBlock)}
              </div>
            ))}
          </div>
        );

      case 'divider': {
        const dStyle = String(block.attrs.style ?? 'solid');
        const label = typeof block.attrs.label === 'string' && block.attrs.label.trim() ? block.attrs.label.trim() : undefined;
        if (label) {
          return (
            <div key={block.id} role="separator" className={`authorly-divider authorly-divider-${dStyle} authorly-divider-labeled`}>
              <span>{label}</span>
            </div>
          );
        }
        return <hr key={block.id} className={`authorly-divider authorly-divider-${dStyle}`} />;
      }

      case 'image': {
        const src = sanitizeUrl(String(block.attrs.src ?? ''), 'image');
        if (!src) return null;
        const align = String(block.attrs.align ?? 'center');
        const widthPercent = typeof block.attrs.widthPercent === 'number' && block.attrs.widthPercent < 100 ? `${block.attrs.widthPercent}%` : undefined;
        const img = (
          <img
            src={src}
            alt={String(block.attrs.alt ?? '')}
            loading="lazy"
            decoding="async"
            width={typeof block.attrs.width === 'number' ? block.attrs.width : undefined}
            height={typeof block.attrs.height === 'number' ? block.attrs.height : undefined}
            srcSet={typeof block.attrs.srcset === 'string' ? block.attrs.srcset : undefined}
            sizes={typeof block.attrs.sizes === 'string' ? block.attrs.sizes : undefined}
            style={widthPercent ? { width: widthPercent } : undefined}
          />
        );
        const href = typeof block.attrs.href === 'string' ? sanitizeUrl(block.attrs.href, 'link') : '';
        return (
          <figure key={block.id} className={`authorly-figure authorly-image-figure authorly-align-${align}`}>
            {href ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {img}
              </a>
            ) : (
              img
            )}
            {typeof block.attrs.caption === 'string' && block.attrs.caption.trim() && (
              <figcaption>{block.attrs.caption}</figcaption>
            )}
          </figure>
        );
      }

      case 'video': {
        const resolved = resolveVideoEmbed(String(block.attrs.src ?? ''));
        if (!resolved) return null; // Never render 290px blank box in published output!
        const ratio = String(block.attrs.aspectRatio ?? '16:9').replace(':', ' / ');
        const align = String(block.attrs.align ?? 'center');
        return (
          <figure key={block.id} className={`authorly-figure authorly-video-figure authorly-align-${align}`}>
            <div className="authorly-video-frame" style={{ aspectRatio: ratio }}>
              {resolved.kind === 'iframe' ? (
                <iframe
                  src={resolved.src}
                  title="Embedded video"
                  sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                  referrerPolicy="strict-origin-when-cross-origin"
                  loading="lazy"
                  allowFullScreen
                />
              ) : (
                <video
                  src={resolved.src}
                  preload="metadata"
                  controls={block.attrs.controls !== false}
                  loop={Boolean(block.attrs.loop)}
                  muted={Boolean(block.attrs.muted)}
                  poster={typeof block.attrs.poster === 'string' ? sanitizeUrl(block.attrs.poster, 'image') || undefined : undefined}
                />
              )}
            </div>
            {typeof block.attrs.caption === 'string' && block.attrs.caption.trim() && (
              <figcaption>{block.attrs.caption}</figcaption>
            )}
          </figure>
        );
      }

      case 'linkPreview': {
        const url = sanitizeUrl(String(block.attrs.url ?? ''), 'link');
        if (!url) return null;
        const layout = block.attrs.layout === 'compact' ? 'compact' : 'card';
        const title = String(block.attrs.title ?? '').trim() || url;
        const desc = typeof block.attrs.description === 'string' ? block.attrs.description.trim() : '';
        const image = typeof block.attrs.image === 'string' ? sanitizeUrl(block.attrs.image, 'image') : '';
        const siteName = typeof block.attrs.siteName === 'string' ? block.attrs.siteName.trim() : '';
        const favicon = typeof block.attrs.favicon === 'string' ? sanitizeUrl(block.attrs.favicon, 'image') : '';
        return (
          <div key={block.id} className={`authorly-link-preview authorly-link-preview-${layout}`}>
            <a className="authorly-lp-anchor" href={url} target="_blank" rel="noopener noreferrer">
              <div className="authorly-lp-body">
                <div className="authorly-lp-title">{title}</div>
                {desc && <p className="authorly-lp-desc">{desc}</p>}
                <div className="authorly-lp-meta">
                  {favicon && <img className="authorly-lp-favicon" src={favicon} alt="" loading="lazy" />}
                  <span>{siteName || url}</span>
                </div>
              </div>
              {image && (
                <div className="authorly-lp-media">
                  <img src={image} alt="" loading="lazy" decoding="async" />
                </div>
              )}
            </a>
          </div>
        );
      }

      case 'excalidraw': {
        const imgUrl =
          sanitizeUrl(String(block.attrs.imageUrl ?? ''), 'image') ||
          sanitizeUrl(String(block.attrs.imageDataUrl ?? ''), 'image');
        if (!imgUrl) return null;
        const align = String(block.attrs.align ?? 'center');
        return (
          <figure key={block.id} className={`authorly-figure authorly-excalidraw-figure authorly-align-${align}`}>
            <img src={imgUrl} alt="Excalidraw diagram" loading="lazy" decoding="async" />
            {typeof block.attrs.caption === 'string' && block.attrs.caption.trim() && (
              <figcaption>{block.attrs.caption}</figcaption>
            )}
          </figure>
        );
      }

      case 'math':
        return (
          <div key={block.id} className="authorly-math-block" role="math" aria-label={String(block.attrs.latex ?? '')}>
            <MathRender latex={String(block.attrs.latex ?? '')} displayMode />
          </div>
        );

      case 'mermaid':
        return (
          <MermaidRender
            key={block.id}
            code={String(block.attrs.code ?? '')}
            darkMode={isDark}
            caption={typeof block.attrs.caption === 'string' ? block.attrs.caption : undefined}
          />
        );

      default:
        return null;
    }
  };

  return (
    <div
      ref={containerRef}
      className={`authorly-renderer authorly-prose ${className}`.trim()}
      data-authorly-theme={resolvedTheme}
      style={style}
    >
      {doc ? (
        <>
          {doc.blocks.map(renderBlock)}
          {doc.footnotes && Object.keys(doc.footnotes).length > 0 && (
            <section className="authorly-footnotes" aria-label="Footnotes">
              <ol>
                {Object.entries(doc.footnotes).map(([key, blocks]) => (
                  <li key={key} id={`fn-${key}`}>
                    {blocks.map(renderBlock)}
                    <a className="authorly-footnote-backref" href={`#fnref-${key}`} aria-label="Back to reference">
                      ↩
                    </a>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      ) : (
        html && <div dangerouslySetInnerHTML={{ __html: html }} />
      )}
    </div>
  );
};

export default AuthorlyRenderer;
