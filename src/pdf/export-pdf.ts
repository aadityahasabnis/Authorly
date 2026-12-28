import type { AuthorlyDocument } from '../core/model/types';
import { serializeDocumentToHtml } from '../core/serialization/html-emitter';
import { sanitizeHtml } from '../core/serialization/sanitize-browser';
import { escapeHtml } from '../syntax/prism-engine';

export interface ExportPdfOptions {
  title?: string;
  pageSize?: 'A4' | 'Letter';
  margin?: string;
}

const PRINT_BASE_CSS = `
  body { font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #0f172a; line-height: 1.65; margin: 0; padding: 0; }
  h1, h2, h3, h4, h5, h6 { break-after: avoid; line-height: 1.25; margin: 1.4rem 0 0.6rem; }
  pre, figure, blockquote, aside, table, .authorly-code-card, .authorly-callout { break-inside: avoid; }
  pre, code { font-family: ui-monospace, Menlo, Consolas, monospace; }
  pre { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 0.75rem; overflow-x: auto; font-size: 0.85rem; }
  blockquote { border-left: 4px solid #2563eb; background: #f8fafc; margin: 1rem 0; padding: 0.75rem 1rem; }
  aside { border: 1px solid #cbd5e1; border-left: 4px solid #2563eb; border-radius: 6px; padding: 0.75rem 1rem; margin: 1rem 0; display: flex; gap: 0.65rem; }
  table { width: 100%; border-collapse: collapse; margin: 1rem 0; font-size: 0.875rem; }
  th, td { border: 1px solid #cbd5e1; padding: 0.5rem 0.7rem; text-align: left; }
  th { background: #f1f5f9; }
  img { max-width: 100%; height: auto; }
  .authorly-code-copy { display: none; }
  .authorly-code-header { display: flex; gap: 0.5rem; font-size: 0.75rem; padding: 0.35rem 0.65rem; background: #f1f5f9; border-bottom: 1px solid #e2e8f0; }
  .authorly-code-card { border: 1px solid #e2e8f0; border-radius: 6px; overflow: hidden; margin: 1rem 0; }
  .authorly-code-card pre { border: 0; border-radius: 0; margin: 0; }
  .authorly-code-line { display: flex; }
  .authorly-code-line-num { min-width: 2rem; text-align: right; padding-right: 0.75rem; color: #64748b; }
  .authorly-checklist-item { list-style: none; display: flex; gap: 0.5rem; align-items: flex-start; }
  .authorly-list-check { padding-left: 0; }
  details { border: 1px solid #e2e8f0; border-radius: 6px; padding: 0.65rem 0.9rem; margin: 0.75rem 0; }
  summary { font-weight: 600; }
`;

/**
 * Promise-based sandboxed PDF print exporter.
 * Fixes v1's premature 1s iframe cleanup bug — cleans up on `afterprint` (or 60s safety timeout).
 */
export async function exportToPdf(
  input: string | AuthorlyDocument,
  options: ExportPdfOptions = {}
): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('exportToPdf can only run in a browser environment.');
  }

  const rawHtml =
    typeof input === 'string'
      ? input
      : serializeDocumentToHtml(input, { mode: 'publish', enableHeadingIds: false, enableCodeCopy: false });

  const safeHtml = sanitizeHtml(rawHtml);
  const title = escapeHtml(options.title ?? 'Authorly Document');
  const pageSize = options.pageSize ?? 'A4';
  const margin = options.margin ?? '16mm';

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.setAttribute('sandbox', 'allow-modals allow-same-origin');
  iframe.style.position = 'fixed';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  document.body.appendChild(iframe);

  const srcDoc = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>@page{size:${pageSize};margin:${margin};}${PRINT_BASE_CSS}</style></head><body><main class="authorly-prose">${safeHtml}</main></body></html>`;

  await new Promise<void>((resolve, reject) => {
    let cleaned = false;
    let fallbackTimer: number | undefined;

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (fallbackTimer !== undefined) window.clearTimeout(fallbackTimer);
      iframe.remove();
      resolve();
    };

    iframe.onload = async () => {
      try {
        const win = iframe.contentWindow;
        const doc = iframe.contentDocument;
        if (!win || !doc) throw new Error('Unable to access print frame.');

        // Open closed accordions so all content prints
        doc.querySelectorAll('details').forEach((d) => d.setAttribute('open', ''));

        // Wait up to 2s for images to finish loading
        const imgs = Array.from(doc.querySelectorAll('img'));
        if (imgs.length > 0) {
          await Promise.race([
            Promise.all(
              imgs.map((img) =>
                img.complete
                  ? Promise.resolve()
                  : new Promise<void>((r) => {
                      img.addEventListener('load', () => r(), { once: true });
                      img.addEventListener('error', () => r(), { once: true });
                    })
              )
            ),
            new Promise<void>((r) => window.setTimeout(r, 2000)),
          ]);
        }

        win.addEventListener('afterprint', cleanup, { once: true });
        // Generous fallback so users taking time inside the print dialog never get blank PDFs
        fallbackTimer = window.setTimeout(cleanup, 60_000);
        win.focus();
        win.print();
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    iframe.srcdoc = srcDoc;
  });
}
