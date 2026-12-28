import type { AuthorlyDocument } from '../core/model/types';
import { serializeDocumentToHtml, type SerializeHtmlOptions } from '../core/serialization/html-emitter';
import { parseHtmlToDocument } from '../core/serialization/html-parser';
import { sanitizeHtml } from '../core/serialization/sanitize-browser';

export interface ProcessHtmlOptions extends SerializeHtmlOptions {
  ssrSanitizer?: (raw: string) => string;
}

/**
 * Pure SSR-safe HTML processor.
 * Uses the exact canonical `AuthorlyDocument` emitter — guarantees 1:1 parity with Editor & Renderer.
 */
export function processHtml(input: string | AuthorlyDocument, options: ProcessHtmlOptions = {}): string {
  const mode = options.mode ?? 'publish';
  const enableHeadingIds = options.enableHeadingIds ?? true;
  const enableSyntaxHighlighting = options.enableSyntaxHighlighting ?? true;
  const enableCodeCopy = options.enableCodeCopy ?? true;

  if (typeof input !== 'string') {
    return serializeDocumentToHtml(input, {
      mode,
      enableHeadingIds,
      enableSyntaxHighlighting,
      enableCodeCopy,
    });
  }

  if (!input.trim()) return '';

  if (typeof DOMParser !== 'undefined') {
    const doc = parseHtmlToDocument(input, { ssrSanitizer: options.ssrSanitizer });
    return serializeDocumentToHtml(doc, {
      mode,
      enableHeadingIds,
      enableSyntaxHighlighting,
      enableCodeCopy,
    });
  }

  // Node SSR without DOMParser: sanitize via injected `parse5` sanitizer (or fail-closed)
  return sanitizeHtml(input, { ssrFallback: options.ssrSanitizer });
}

/**
 * Attaches delegated Copy click handler to any container rendering `processHtml()` output.
 * Fixes v1's dead Copy button in Raw / Processed HTML preview mode!
 */
export function attachCopyHandlers(container: HTMLElement): () => void {
  const handleClick = async (ev: MouseEvent) => {
    const target = ev.target as HTMLElement | null;
    const btn = target?.closest<HTMLButtonElement>('[data-authorly-copy="code"]');
    if (!btn) return;
    const card = btn.closest('.authorly-code-card, pre');
    const codeEl = card?.querySelector('code');
    if (!codeEl) return;

    const lines = codeEl.querySelectorAll('.authorly-code-line-text');
    const text =
      lines.length > 0
        ? Array.from(lines)
            .map((l) => (l.textContent ?? '').replace(/\u200B/g, ''))
            .join('\n')
        : codeEl.textContent ?? '';

    try {
      await navigator.clipboard.writeText(text);
      const prev = btn.textContent;
      btn.textContent = 'Copied!';
      btn.setAttribute('aria-label', 'Code copied');
      window.setTimeout(() => {
        btn.textContent = prev || 'Copy';
        btn.setAttribute('aria-label', 'Copy code');
      }, 1800);
    } catch {
      btn.textContent = 'Failed';
      window.setTimeout(() => {
        btn.textContent = 'Copy';
      }, 1500);
    }
  };

  container.addEventListener('click', handleClick);
  return () => container.removeEventListener('click', handleClick);
}
