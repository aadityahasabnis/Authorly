/**
 * AuthorlyTOC - Extracts headings from HTML and renders navigation
 * SSR-safe, accessible, supports sticky scroll offset and active heading tracking.
 */

import React, { useMemo, useCallback, useEffect, useState, useId } from 'react';
import { extractTextFromHtml, sanitizeHtml } from '../serialization/sanitize';
import { assignHeadingIds } from './process-html';

export interface TocItem {
  id: string;
  text: string;
  level: number;
  children: TocItem[];
}

export interface AuthorlyTOCProps {
  /** HTML content to extract headings from */
  html: string;
  /** Enable dark mode */
  darkMode?: boolean;
  /** Custom class name */
  className?: string;
  /** Custom styles */
  style?: React.CSSProperties;
  /** Title to display above the TOC */
  title?: string;
  /** Minimum heading level to include (1-6) */
  minLevel?: number;
  /** Maximum heading level to include (1-6) */
  maxLevel?: number;
  /** Callback when a heading is clicked */
  onNavigate?: (id: string, item: TocItem) => void;
  /** Whether to scroll smoothly to the heading */
  smoothScroll?: boolean;
  /** Pixel offset from the top of the viewport (e.g., for sticky headers) */
  scrollOffset?: number;
  /** Element or selector to find headings in (for navigation & scroll tracking) */
  targetContainer?: HTMLElement | string | null;
  /** Show as collapsible */
  collapsible?: boolean;
  /** Initial collapsed state */
  defaultCollapsed?: boolean;
  /** Inject component `<style>` tag inline (default: true for 0.x backward compatibility; set false under strict CSP with stylesheet) */
  injectStyles?: boolean;
}

/** @deprecated Use AuthorlyTOCProps instead */
export type TableOfContentsProps = AuthorlyTOCProps;

function escapeSelectorId(id: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(id);
  }
  return id.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
}

function buildNestedToc(rawHeadings: Array<{ id: string; text: string; level: number }>): TocItem[] {
  const items: TocItem[] = [];
  const stack: Array<{ level: number; item: TocItem }> = [];

  for (const h of rawHeadings) {
    const item: TocItem = { id: h.id, text: h.text, level: h.level, children: [] };
    while (stack.length > 0 && stack[stack.length - 1].level >= h.level) {
      stack.pop();
    }
    if (stack.length === 0) {
      items.push(item);
    } else {
      stack[stack.length - 1].item.children.push(item);
    }
    stack.push({ level: h.level, item });
  }

  return items;
}

/**
 * Parse headings from HTML and build nested TOC (works in both browser and SSR).
 * Assigns heading IDs over all `h1..h6` using the shared `assignHeadingIds()` helper
 * so links match `AuthorlyRenderer` / `processHtml()` identically.
 */
function parseHeadings(html: string, minLevel: number, maxLevel: number): TocItem[] {
  if (!html) return [];

  const clampedMin = Math.max(1, Math.min(6, minLevel));
  const clampedMax = Math.max(clampedMin, Math.min(6, maxLevel));

  // SSR-safe fallback without DOMParser — sanitize first so comments/scripts cannot fake headings
  if (typeof DOMParser === 'undefined') {
    const cleanHtml = sanitizeHtml(html);
    const allHeadings: Array<{ explicitId: string | null; text: string; level: number }> = [];
    const headingRegex = /<h([1-6])(\s[^>]*)?>([\s\S]*?)<\/h\1>/gi;
    let match: RegExpExecArray | null;
    while ((match = headingRegex.exec(cleanHtml)) !== null) {
      const level = parseInt(match[1], 10);
      const attrs = match[2] || '';
      const idMatch = attrs.match(/\bid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const explicitId = idMatch ? (idMatch[1] ?? idMatch[2] ?? idMatch[3] ?? null) : null;
      const text = extractTextFromHtml(match[3]).trim();
      allHeadings.push({ explicitId, text, level });
    }
    const ids = assignHeadingIds(allHeadings.map((h) => h.explicitId));
    const raw: Array<{ id: string; text: string; level: number }> = [];
    allHeadings.forEach((h, i) => {
      if (h.level < clampedMin || h.level > clampedMax || !h.text) return;
      raw.push({ id: ids[i], text: h.text, level: h.level });
    });
    return buildNestedToc(raw);
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const allHeadingEls = Array.from(doc.querySelectorAll('h1, h2, h3, h4, h5, h6'));
  const headingSet = new Set<Element>(allHeadingEls);
  const otherIds: string[] = [];
  doc.querySelectorAll('[id]').forEach((el) => {
    if (el.id && !headingSet.has(el)) otherIds.push(el.id);
  });
  const ids = assignHeadingIds(
    allHeadingEls.map((h) => h.id || null),
    otherIds,
  );
  const raw: Array<{ id: string; text: string; level: number }> = [];

  allHeadingEls.forEach((heading, i) => {
    const level = parseInt(heading.tagName.charAt(1), 10);
    const text = heading.textContent?.trim() || '';
    if (level < clampedMin || level > clampedMax || !text) return;
    raw.push({ id: ids[i], text, level });
  });

  return buildNestedToc(raw);
}

function flattenIds(items: TocItem[]): string[] {
  const ids: string[] = [];
  for (const item of items) {
    ids.push(item.id);
    if (item.children.length > 0) {
      ids.push(...flattenIds(item.children));
    }
  }
  return ids;
}

// Accessible WCAG AA contrast colors
function generateStyles(darkMode: boolean): string {
  const colors = darkMode
    ? {
        bgHover: '#334155',
        text: '#cbd5e1',
        textHover: '#f8fafc',
        textActive: '#60a5fa',
        border: '#334155',
        title: '#94a3b8',
      }
    : {
        bgHover: '#f1f5f9',
        text: '#475569',
        textHover: '#0f172a',
        textActive: '#1d4ed8',
        border: '#e2e8f0',
        title: '#475569',
      };

  return `
    .cbtoc {
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .cbtoc-title {
      margin: 0 0 0.75rem;
      font-size: 0.75rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: ${colors.title};
    }
    .cbtoc-list {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .cbtoc-list-nested {
      margin-left: 0.875rem;
      border-left: 1px solid ${colors.border};
      padding-left: 0.625rem;
    }
    .cbtoc-item {
      margin: 0.125rem 0;
    }
    .cbtoc-link {
      display: block;
      width: 100%;
      text-align: left;
      background: transparent;
      border: none;
      border-radius: 0.25rem;
      padding: 0.3rem 0.5rem;
      font-size: 0.875rem;
      line-height: 1.4;
      color: ${colors.text};
      cursor: pointer;
      transition: background-color 0.15s ease, color 0.15s ease;
    }
    .cbtoc-link:hover,
    .cbtoc-link:focus-visible {
      background: ${colors.bgHover};
      color: ${colors.textHover};
      outline: none;
    }
    .cbtoc-link[aria-current="location"] {
      color: ${colors.textActive};
      font-weight: 600;
    }
    .cbtoc-empty {
      margin: 0;
      font-size: 0.875rem;
      color: ${colors.title};
    }
    .cbtoc-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      padding: 0.5rem;
      background: transparent;
      border: 1px solid ${colors.border};
      border-radius: 0.375rem;
      cursor: pointer;
      color: ${colors.title};
    }
    .cbtoc-toggle-icon {
      transition: transform 0.2s ease;
    }
    .cbtoc-toggle-icon-collapsed {
      transform: rotate(-90deg);
    }
    .cbtoc-content {
      overflow: hidden;
    }
    .cbtoc-content-collapsed {
      display: none;
    }
  `;
}

interface TocListProps {
  items: TocItem[];
  depth: number;
  activeId: string | null;
  onNavigate: (id: string, item: TocItem) => void;
}

const TocList: React.FC<TocListProps> = ({ items, depth, activeId, onNavigate }) => {
  return (
    <ul className={depth === 0 ? 'cbtoc-list' : 'cbtoc-list cbtoc-list-nested'}>
      {items.map((item) => (
        <li key={item.id} className="cbtoc-item">
          <button
            type="button"
            className="cbtoc-link"
            aria-current={activeId === item.id ? 'location' : undefined}
            onClick={() => onNavigate(item.id, item)}
          >
            {item.text}
          </button>
          {item.children.length > 0 && (
            <TocList
              items={item.children}
              depth={depth + 1}
              activeId={activeId}
              onNavigate={onNavigate}
            />
          )}
        </li>
      ))}
    </ul>
  );
};

/**
 * AuthorlyTOC - Generates navigation from HTML headings
 */
export const AuthorlyTOC: React.FC<AuthorlyTOCProps> = ({
  html,
  darkMode = false,
  className = '',
  style,
  title = 'Table of Contents',
  minLevel = 1,
  maxLevel = 6,
  onNavigate,
  smoothScroll = true,
  scrollOffset = 0,
  targetContainer = null,
  collapsible = false,
  defaultCollapsed = false,
  injectStyles = true,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(defaultCollapsed);
  const [activeId, setActiveId] = useState<string | null>(null);
  const contentId = useId();

  const tocItems = useMemo(() => {
    return parseHeadings(html, minLevel, maxLevel);
  }, [html, minLevel, maxLevel]);

  const styles = useMemo(() => {
    return injectStyles ? generateStyles(darkMode) : '';
  }, [darkMode, injectStyles]);

  // Track active heading via IntersectionObserver when available
  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const ids = flattenIds(tocItems);
    if (ids.length === 0) return;

    const rootEl =
      typeof targetContainer === 'string'
        ? document.querySelector(targetContainer)
        : targetContainer;

    const targets: Element[] = [];
    for (const id of ids) {
      const el = rootEl
        ? rootEl.querySelector(`#${escapeSelectorId(id)}`)
        : document.getElementById(id);
      if (el) targets.push(el);
    }
    if (targets.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible?.target.id) {
          setActiveId(visible.target.id);
        }
      },
      { rootMargin: `-${Math.max(0, scrollOffset)}px 0px -70% 0px`, threshold: 0 },
    );

    targets.forEach((t) => observer.observe(t));
    return () => observer.disconnect();
  }, [tocItems, targetContainer, scrollOffset]);

  const handleNavigate = useCallback(
    (id: string, item: TocItem) => {
      setActiveId(id);
      if (onNavigate) {
        onNavigate(id, item);
        return;
      }

      let element: HTMLElement | null;
      if (targetContainer) {
        const container =
          typeof targetContainer === 'string'
            ? document.querySelector(targetContainer)
            : targetContainer;
        element = container?.querySelector(`#${escapeSelectorId(id)}`) as HTMLElement | null;
      } else {
        element = document.getElementById(id);
      }

      if (element) {
        if (scrollOffset > 0 && typeof window !== 'undefined') {
          const top = element.getBoundingClientRect().top + window.scrollY - scrollOffset;
          window.scrollTo({
            top: Math.max(0, top),
            behavior: smoothScroll ? 'smooth' : 'auto',
          });
        } else {
          element.scrollIntoView({
            behavior: smoothScroll ? 'smooth' : 'auto',
            block: 'start',
          });
        }
      }
    },
    [onNavigate, smoothScroll, targetContainer, scrollOffset],
  );

  const toggleCollapsed = useCallback(() => {
    setIsCollapsed((prev) => !prev);
  }, []);

  if (tocItems.length === 0) {
    return (
      <nav
        className={`cbtoc ${className}`.trim()}
        style={style}
        aria-label={title || 'Table of Contents'}
      >
        {injectStyles && <style>{styles}</style>}
        {title && <h3 className="cbtoc-title">{title}</h3>}
        <p className="cbtoc-empty">No headings found</p>
      </nav>
    );
  }

  if (collapsible) {
    return (
      <nav
        className={`cbtoc ${className}`.trim()}
        style={style}
        aria-label={title || 'Table of Contents'}
      >
        {injectStyles && <style>{styles}</style>}
        <button
          type="button"
          className="cbtoc-toggle"
          aria-expanded={!isCollapsed}
          aria-controls={contentId}
          onClick={toggleCollapsed}
        >
          <span className="cbtoc-title" style={{ margin: 0 }}>
            {title}
          </span>
          <svg
            aria-hidden="true"
            className={`cbtoc-toggle-icon ${isCollapsed ? 'cbtoc-toggle-icon-collapsed' : ''}`}
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
        <div
          id={contentId}
          className={`cbtoc-content ${isCollapsed ? 'cbtoc-content-collapsed' : 'cbtoc-content-expanded'}`}
          hidden={isCollapsed}
        >
          <div style={{ padding: '0.5rem' }}>
            <TocList
              items={tocItems}
              depth={0}
              activeId={activeId}
              onNavigate={handleNavigate}
            />
          </div>
        </div>
      </nav>
    );
  }

  return (
    <nav
      className={`cbtoc ${className}`.trim()}
      style={style}
      aria-label={title || 'Table of Contents'}
    >
      {injectStyles && <style>{styles}</style>}
      {title && <h3 className="cbtoc-title">{title}</h3>}
      <TocList items={tocItems} depth={0} activeId={activeId} onNavigate={handleNavigate} />
    </nav>
  );
};

/** @deprecated Use AuthorlyTOC instead */
export const TableOfContents = AuthorlyTOC;

export default AuthorlyTOC;

export { parseHeadings };
