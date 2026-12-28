import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { AuthorlyDocument, ThemeMode } from '../core/model/types';
import {
  buildTocTree,
  extractHeadingsFromDocument,
  extractHeadingsFromHtml,
  type FlatHeading,
  type TocHeading,
} from './parse-headings';

export interface AuthorlyTOCProps {
  /** Pass either canonical `document` OR `html` string. */
  document?: AuthorlyDocument;
  html?: string;
  title?: string;
  minLevel?: number;
  maxLevel?: number;
  theme?: ThemeMode;
  darkMode?: boolean;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  scrollOffset?: number;
  smoothScroll?: boolean;
  targetContainer?: HTMLElement | string | null;
  className?: string;
  style?: React.CSSProperties;
  onNavigate?: (id: string, heading: FlatHeading) => void;
}

/**
 * CSP-safe Table of Contents (ZERO inline `<style>` injection!).
 * Styled by `authorly-editor/styles/toc.css` (included in `authorly-editor/styles`).
 * Fixes sticky scroll-offset clipping and document-order active-heading tracking!
 */
export const AuthorlyTOC: React.FC<AuthorlyTOCProps> = ({
  document: docInput,
  html,
  title = 'Contents',
  minLevel = 1,
  maxLevel = 4,
  theme,
  darkMode,
  collapsible = false,
  defaultCollapsed = false,
  scrollOffset = 72,
  smoothScroll = true,
  targetContainer = null,
  className = '',
  style,
  onNavigate,
}) => {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  const flat = useMemo(() => {
    if (docInput) return extractHeadingsFromDocument(docInput, { minLevel, maxLevel });
    return extractHeadingsFromHtml(html ?? '', { minLevel, maxLevel });
  }, [docInput, html, minLevel, maxLevel]);

  const tree = useMemo(() => buildTocTree(flat), [flat]);
  const [activeId, setActiveId] = useState<string>(() => flat[0]?.id ?? '');

  useEffect(() => {
    if (flat.length === 0) {
      setActiveId('');
      return;
    }
    if (!activeId || !flat.some((h) => h.id === activeId)) {
      setActiveId(flat[0].id);
    }
  }, [flat, activeId]);

  useEffect(() => {
    if (typeof window === 'undefined' || flat.length === 0) return;

    const getScope = (): ParentNode => {
      if (typeof targetContainer === 'string') {
        return window.document.querySelector(targetContainer) ?? window.document;
      }
      return targetContainer ?? window.document;
    };

    const scope = getScope();
    const elements = flat
      .map((h) => {
        const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(h.id) : h.id.replace(/"/g, '\\"');
        return scope.querySelector(`#${escaped}`);
      })
      .filter((el): el is Element => el !== null);

    if (elements.length === 0) return;

    const updateActive = () => {
      let current = flat[0].id;
      for (const h of flat) {
        const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(h.id) : h.id.replace(/"/g, '\\"');
        const el = scope.querySelector(`#${escaped}`);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= scrollOffset + 24) {
          current = h.id;
        } else {
          break;
        }
      }
      setActiveId(current);
    };

    updateActive();
    window.addEventListener('scroll', updateActive, { passive: true });
    window.addEventListener('resize', updateActive, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateActive);
      window.removeEventListener('resize', updateActive);
    };
  }, [flat, scrollOffset, targetContainer]);

  const resolvedTheme: ThemeMode = theme ?? (darkMode ? 'dark' : 'light');

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>, item: TocHeading) => {
    e.preventDefault();
    setActiveId(item.id);
    if (onNavigate) {
      onNavigate(item.id, { id: item.id, level: item.level, text: item.text });
      return;
    }
    const scope: ParentNode =
      typeof targetContainer === 'string'
        ? window.document.querySelector(targetContainer) ?? window.document
        : targetContainer ?? window.document;
    const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(item.id) : item.id;
    const target = scope.querySelector(`#${escaped}`);
    if (target) {
      const top = target.getBoundingClientRect().top + window.scrollY - scrollOffset;
      window.scrollTo({ top: Math.max(0, top), behavior: smoothScroll ? 'smooth' : 'auto' });
    }
  };

  const renderNodes = (nodes: TocHeading[], nested = false) => (
    <ul className={nested ? 'authorly-toc-sublist' : 'authorly-toc-list'}>
      {nodes.map((item) => (
        <li key={item.id}>
          <a
            href={`#${item.id}`}
            className="authorly-toc-link"
            aria-current={activeId === item.id ? 'location' : undefined}
            onClick={(e) => handleClick(e, item)}
          >
            {item.text}
          </a>
          {item.children.length > 0 && renderNodes(item.children, true)}
        </li>
      ))}
    </ul>
  );

  return (
    <nav
      className={`authorly-toc ${className}`.trim()}
      data-authorly-theme={resolvedTheme}
      aria-label={title}
      style={{ '--authorly-scroll-offset': `${scrollOffset}px`, ...style } as React.CSSProperties}
    >
      <div className="authorly-toc-header">
        <span>{title}</span>
        {collapsible && (
          <button
            type="button"
            className="authorly-btn authorly-btn-sm"
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand table of contents' : 'Collapse table of contents'}
            onClick={() => setCollapsed((v) => !v)}
          >
            {collapsed ? <ChevronRight size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          </button>
        )}
      </div>

      {!collapsed &&
        (tree.length === 0 ? (
          <p className="authorly-toc-empty">No headings yet.</p>
        ) : (
          renderNodes(tree)
        ))}
    </nav>
  );
};

export default AuthorlyTOC;
