/**
 * AuthorlyRenderer - Renders sanitized Authorly HTML content with syntax highlighting.
 *
 * Styling is provided by `src/styles/renderer.css` (single source of truth; imported
 * by the main entry point or via `import 'authorly-editor/styles/renderer.css'`).
 * Zero inline `<style>` tags are injected by default for strict CSP compatibility.
 */

import React, { useMemo, useCallback, useEffect, useRef, useState } from 'react';
import { Highlight, themes } from 'prism-react-renderer';
import {
  processHtml,
  extractCodeLanguage,
  resolvePrismLanguage,
  type ProcessHtmlOptions,
} from './process-html';

export interface AuthorlyRendererProps {
  /** HTML content to render */
  html: string;
  /** Enable dark mode */
  darkMode?: boolean;
  /** Custom class name */
  className?: string;
  /** Custom styles */
  style?: React.CSSProperties;
  /** Process code blocks with copy button */
  enableCodeCopy?: boolean;
  /** Process checklist items with strikethrough */
  enableChecklistStyles?: boolean;
  /** Add IDs to headings for navigation */
  enableHeadingIds?: boolean;
  /** Enable syntax highlighting for code blocks */
  enableSyntaxHighlighting?: boolean;
  /** Class prefix for custom styling (validated safe identifier; defaults to 'cbr-content') */
  classPrefix?: string;
}

/** @deprecated Use AuthorlyRendererProps instead */
export type ContentBlocksRendererProps = AuthorlyRendererProps;

const SAFE_CLASS_PREFIX_REGEX = /^[a-zA-Z_][a-zA-Z0-9_-]*$/;

function sanitizeClassPrefix(rawPrefix: string): string {
  return SAFE_CLASS_PREFIX_REGEX.test(rawPrefix) ? rawPrefix : 'cbr-content';
}

function createCollisionProofNonce(content: string): string {
  let attempt = 0;
  let candidate = '__AUTHORLY_CB_';
  while (content.includes(candidate)) {
    attempt++;
    candidate = `__AUTHORLY_CB${attempt}_`;
  }
  return candidate;
}

interface SyntaxHighlightedCodeProps {
  code: string;
  language: string;
  darkMode: boolean;
  enableCopy: boolean;
}

const SyntaxHighlightedCode: React.FC<SyntaxHighlightedCodeProps> = ({
  code,
  language,
  darkMode,
  enableCopy,
}) => {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      setCopyState('error');
      timerRef.current = setTimeout(() => setCopyState('idle'), 2000);
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
    timerRef.current = setTimeout(() => setCopyState('idle'), 2000);
  }, [code]);

  const prismLanguage = resolvePrismLanguage(language) || 'text';
  const displayLang = language && language !== 'text' && language !== 'plain' ? language : '';
  const copyClassName =
    copyState === 'copied'
      ? 'cbr-code-copy cbr-code-copy--copied'
      : copyState === 'error'
        ? 'cbr-code-copy cbr-code-copy--error'
        : 'cbr-code-copy';

  return (
    <div className="cbr-code-wrapper" data-language={displayLang || undefined}>
      <div className="cbr-code-toolbar">
        <div className="cbr-code-toolbar-left">
          <div className="cbr-code-dots">
            <span className="cbr-code-dot cbr-code-dot-red" />
            <span className="cbr-code-dot cbr-code-dot-yellow" />
            <span className="cbr-code-dot cbr-code-dot-green" />
          </div>
          {displayLang && <span className="cbr-code-lang">{displayLang}</span>}
        </div>

        {enableCopy && (
          <button
            type="button"
            className={copyClassName}
            data-react-copy="true"
            onClick={handleCopy}
            aria-label="Copy code"
          >
            {copyState === 'copied' ? (
              <svg aria-hidden="true" width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              <svg aria-hidden="true" width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
              </svg>
            )}
            <span className="cbr-code-copy-label">
              {copyState === 'copied' ? 'Copied!' : copyState === 'error' ? 'Failed' : 'Copy'}
            </span>
          </button>
        )}
      </div>

      <Highlight
        theme={darkMode ? themes.nightOwl : themes.github}
        code={code.trim()}
        language={prismLanguage}
      >
        {({ className: highlightClassName, style, tokens, getLineProps, getTokenProps }) => (
          <pre
            className={`cbr-code-block ${highlightClassName}`.trim()}
            style={{ background: 'transparent', color: style.color }}
          >
            <code className="cbr-code-table">
              {tokens.map((line, i) => {
                const { className: lineClass, style: lineStyle, ...lineRest } = getLineProps({ line });
                return (
                  <span
                    key={i}
                    className={`cbr-code-line ${lineClass || ''}`.trim()}
                    style={lineStyle}
                    {...lineRest}
                  >
                    <span className="cbr-code-line-num">{i + 1}</span>
                    <span className="cbr-code-line-content">
                      {line.map((token, key) => (
                        <span key={key} {...getTokenProps({ token })} />
                      ))}
                    </span>
                  </span>
                );
              })}
            </code>
          </pre>
        )}
      </Highlight>
    </div>
  );
};

/**
 * AuthorlyRenderer - Renders sanitized HTML content using `renderer.css`.
 */
export const AuthorlyRenderer: React.FC<AuthorlyRendererProps> = ({
  html,
  darkMode = false,
  className = '',
  style,
  enableCodeCopy = true,
  enableChecklistStyles = true,
  enableHeadingIds = true,
  enableSyntaxHighlighting = true,
  classPrefix = 'cbr-content',
}) => {
  const safePrefix = sanitizeClassPrefix(classPrefix);
  const copyTimersRef = useRef<Map<HTMLButtonElement, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const timers = copyTimersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  // On SSR and initial hydration render, let processHtml handle syntax highlighting directly
  // so markup matches verbatim (zero React hydration mismatch). Upgrade to React code blocks after mount.
  const [isHydrated, setIsHydrated] = useState(false);
  useEffect(() => {
    setIsHydrated(true);
  }, []);

  const canParseInBrowser = isHydrated && typeof DOMParser !== 'undefined';
  const useReactCodeBlocks = enableSyntaxHighlighting && canParseInBrowser;

  const processedHtml = useMemo(() => {
    return processHtml(html, {
      enableCodeCopy,
      enableChecklistStyles,
      enableHeadingIds,
      enableSyntaxHighlighting: enableSyntaxHighlighting && !canParseInBrowser,
      _skipCodeBlocks: useReactCodeBlocks,
      darkMode,
    });
  }, [
    html,
    enableCodeCopy,
    enableChecklistStyles,
    enableHeadingIds,
    enableSyntaxHighlighting,
    canParseInBrowser,
    useReactCodeBlocks,
    darkMode,
  ]);

  const content = useMemo(() => {
    if (!useReactCodeBlocks) {
      return <div dangerouslySetInnerHTML={{ __html: processedHtml }} />;
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(processedHtml, 'text/html');
    const codeBlocks = doc.querySelectorAll('pre code');

    if (codeBlocks.length === 0) {
      return <div dangerouslySetInnerHTML={{ __html: processedHtml }} />;
    }

    const nonce = createCollisionProofNonce(processedHtml);
    const codeBlocksData: Array<{ code: string; language: string; placeholder: string }> = [];

    codeBlocks.forEach((codeEl, index) => {
      const pre = codeEl.parentElement;
      if (pre && pre.tagName === 'PRE') {
        const language = extractCodeLanguage(
          { get: (name) => pre.getAttribute(name) },
          { get: (name) => codeEl.getAttribute(name) },
        );
        const code = codeEl.textContent || '';
        const placeholder = `${nonce}${index}__`;
        codeBlocksData.push({ code, language, placeholder });

        const placeholderNode = doc.createTextNode(placeholder);
        pre.parentNode?.replaceChild(placeholderNode, pre);
      }
    });

    const htmlWithPlaceholders = doc.body.innerHTML;
    const parts: React.ReactNode[] = [];
    let remainingHtml = htmlWithPlaceholders;

    codeBlocksData.forEach(({ code, language, placeholder }, index) => {
      const splitIndex = remainingHtml.indexOf(placeholder);
      if (splitIndex !== -1) {
        const htmlBefore = remainingHtml.substring(0, splitIndex);
        if (htmlBefore.trim()) {
          parts.push(
            <div key={`html-${index}`} dangerouslySetInnerHTML={{ __html: htmlBefore }} />,
          );
        }

        parts.push(
          <SyntaxHighlightedCode
            key={`code-${index}`}
            code={code}
            language={language}
            darkMode={darkMode}
            enableCopy={enableCodeCopy}
          />,
        );

        remainingHtml = remainingHtml.substring(splitIndex + placeholder.length);
      }
    });

    if (remainingHtml.trim()) {
      parts.push(<div key="html-end" dangerouslySetInnerHTML={{ __html: remainingHtml }} />);
    }

    return <>{parts}</>;
  }, [processedHtml, useReactCodeBlocks, darkMode, enableCodeCopy]);

  const handleContainerClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const copyBtn = target?.closest?.('.cbr-code-copy') as HTMLButtonElement | null;
    if (!copyBtn) return;

    // React-rendered buttons already have their own onClick handler
    if (copyBtn.hasAttribute('data-react-copy')) return;

    const wrapper = copyBtn.closest('.cbr-code-wrapper');
    const codeText =
      wrapper?.getAttribute('data-code') ??
      wrapper?.querySelector('code')?.textContent ??
      '';

    const labelEl = copyBtn.querySelector('.cbr-code-copy-label');
    const setStatus = (state: 'copied' | 'error') => {
      const existingTimer = copyTimersRef.current.get(copyBtn);
      if (existingTimer) clearTimeout(existingTimer);

      copyBtn.classList.remove('cbr-code-copy--copied', 'cbr-code-copy--error');
      copyBtn.classList.add(state === 'copied' ? 'cbr-code-copy--copied' : 'cbr-code-copy--error');
      if (labelEl) {
        labelEl.textContent = state === 'copied' ? 'Copied!' : 'Failed';
      }

      const timer = setTimeout(() => {
        copyBtn.classList.remove('cbr-code-copy--copied', 'cbr-code-copy--error');
        if (labelEl) {
          labelEl.textContent = 'Copy';
        }
        copyTimersRef.current.delete(copyBtn);
      }, 2000);
      copyTimersRef.current.set(copyBtn, timer);
    };

    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      setStatus('error');
      return;
    }

    navigator.clipboard.writeText(codeText).then(
      () => setStatus('copied'),
      () => setStatus('error'),
    );
  }, []);

  const rootClassName = [
    safePrefix,
    darkMode ? 'cbr-dark' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (!html) {
    return (
      <div className={rootClassName} style={style}>
        <p className="cbr-empty">No content to display</p>
      </div>
    );
  }

  return (
    <div className={rootClassName} style={style} onClick={handleContainerClick}>
      {content}
    </div>
  );
};

/** @deprecated Use AuthorlyRenderer instead */
export const ContentBlocksRenderer = AuthorlyRenderer;

export { processHtml, type ProcessHtmlOptions };
export default AuthorlyRenderer;
