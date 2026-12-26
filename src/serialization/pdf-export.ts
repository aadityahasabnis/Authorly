/**
 * Browser-only PDF Export Service
 * Renders sanitized HTML into a sandboxed print iframe and triggers window print.
 * Must not be executed in SSR environments.
 */

import { sanitizeHtml, escapeHtmlText } from './sanitize';

export interface PdfExportOptions {
  /** Optional document title used in print header/default filename */
  title?: string;
}

function waitForResources(iframeDoc: Document, timeoutMs: number): Promise<void> {
  const images = Array.from(iframeDoc.querySelectorAll('img'));
  const imagePromises = images.map((img) => {
    if (img.complete) {
      return typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const done = () => resolve();
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
    });
  });

  const fontsPromise =
    iframeDoc.fonts && 'ready' in iframeDoc.fonts
      ? iframeDoc.fonts.ready.then(() => {}).catch(() => {})
      : Promise.resolve();

  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });

  return Promise.race([
    Promise.all([...imagePromises, fontsPromise]).then(() => {}),
    timeoutPromise,
  ]).finally(() => {
    if (timer !== null) clearTimeout(timer);
  });
}

/**
 * Sanitize `rawHtml` and print it via a temporary sandboxed iframe.
 */
export function exportHtmlToPdf(rawHtml: string, options: PdfExportOptions = {}): void {
  if (typeof document === 'undefined') return;

  const html = sanitizeHtml(rawHtml);
  const safeTitle = escapeHtmlText(options.title || 'Document');

  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-modals allow-same-origin');
  iframe.setAttribute('aria-hidden', 'true');
  // Keep non-zero offscreen dimensions so browsers still load `loading="lazy"` images
  iframe.style.position = 'fixed';
  iframe.style.left = '-9999px';
  iframe.style.top = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.border = 'none';
  iframe.style.opacity = '0';
  document.body.appendChild(iframe);

  const iframeWin = iframe.contentWindow;
  const iframeDoc = iframeWin?.document;
  if (!iframeDoc || !iframeWin) {
    iframe.parentNode?.removeChild(iframe);
    return;
  }

  iframeDoc.open();
  iframeDoc.write(`
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>${safeTitle}</title>
        <style>
          @page {
            size: A4;
            margin: 1.5cm;
          }
          @media print {
            body {
              margin: 0;
              padding: 0;
            }
          }
          body {
            font-family: system-ui, -apple-system, sans-serif;
            max-width: 100%;
            margin: 0;
            padding: 0;
            line-height: 1.6;
            color: #111827;
            font-size: 11pt;
          }
          h1 { font-size: 24pt; margin: 12pt 0; font-weight: 700; }
          h2 { font-size: 20pt; margin: 10pt 0; font-weight: 600; }
          h3 { font-size: 16pt; margin: 8pt 0; font-weight: 600; }
          h4 { font-size: 14pt; margin: 6pt 0; font-weight: 600; }
          h5 { font-size: 12pt; margin: 6pt 0; font-weight: 600; }
          h6 { font-size: 11pt; margin: 6pt 0; font-weight: 600; }
          p { margin: 6pt 0; }
          ul, ol { margin: 6pt 0; padding-left: 20pt; }
          li { margin: 3pt 0; }
          li:has(> input[type="checkbox"]),
          li:has(> div > input[type="checkbox"]) {
            list-style: none;
            margin-left: -14pt;
          }
          img { max-width: 100%; height: auto; page-break-inside: avoid; }
          figure { margin: 10pt 0; page-break-inside: avoid; }
          figcaption { font-size: 9pt; color: #4b5563; margin-top: 4pt; text-align: center; }
          pre {
            background: #f3f4f6;
            padding: 8pt;
            border-radius: 4pt;
            overflow-x: auto;
            font-family: 'Courier New', monospace;
            font-size: 9pt;
            page-break-inside: avoid;
            white-space: pre-wrap;
          }
          code {
            font-family: 'Courier New', monospace;
            background: #f3f4f6;
            padding: 2pt 4pt;
            border-radius: 2pt;
            font-size: 9pt;
          }
          pre code { background: transparent; padding: 0; }
          blockquote {
            border-left: 3pt solid #3b82f6;
            margin: 8pt 0;
            padding: 4pt 12pt;
            background: #f8fafc;
            page-break-inside: avoid;
          }
          aside[data-callout-type] {
            border-left: 3pt solid #3b82f6;
            background: #eff6ff;
            padding: 8pt 12pt;
            margin: 8pt 0;
            border-radius: 4pt;
            page-break-inside: avoid;
          }
          aside[data-callout-type="warning"] { border-left-color: #d97706; background: #fffbeb; }
          aside[data-callout-type="error"] { border-left-color: #dc2626; background: #fef2f2; }
          aside[data-callout-type="success"] { border-left-color: #059669; background: #ecfdf5; }
          aside[data-callout-type="note"] { border-left-color: #7c3aed; background: #f5f3ff; }
          details { border: 1pt solid #e5e7eb; border-radius: 4pt; padding: 6pt 10pt; margin: 8pt 0; }
          details > * { display: block; }
          summary { font-weight: 600; margin-bottom: 4pt; }
          table {
            border-collapse: collapse;
            width: 100%;
            margin: 8pt 0;
            page-break-inside: avoid;
          }
          th, td {
            border: 1pt solid #e5e7eb;
            padding: 4pt 6pt;
            text-align: left;
          }
          th {
            background: #f9fafb;
            font-weight: 600;
          }
          hr {
            border: none;
            border-top: 1pt solid #e5e7eb;
            margin: 12pt 0;
          }
          hr[data-divider-style="dashed"] { border-top-style: dashed; }
          hr[data-divider-style="dotted"] { border-top-style: dotted; }
          a {
            color: #2563eb;
            text-decoration: underline;
          }
          strong { font-weight: 700; }
          em { font-style: italic; }
          .cb-hashtag {
            background: #dbeafe;
            border: 1pt solid #93c5fd;
            border-radius: 2pt;
            padding: 1pt 3pt;
            color: #1e40af;
            font-weight: 500;
          }
          [data-align="center"] { text-align: center; }
          [data-align="right"] { text-align: right; }
          [data-align="justify"] { text-align: justify; }
        </style>
      </head>
      <body>
        ${html}
      </body>
      </html>
    `);
  iframeDoc.close();

  // Force closed <details> open for printing so hidden accordion content appears
  iframeDoc.querySelectorAll?.('details')?.forEach((d) => d.setAttribute('open', ''));

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    iframe.parentNode?.removeChild(iframe);
  };

  iframeWin.addEventListener?.('afterprint', cleanup, { once: true });
  iframeWin.focus();

  const triggerPrint = () => {
    try {
      iframeWin.print();
    } finally {
      setTimeout(cleanup, 1000);
    }
  };

  const hasImages = Boolean(iframeDoc.querySelectorAll && iframeDoc.querySelectorAll('img').length > 0);
  const hasFonts = Boolean(iframeDoc.fonts && 'ready' in iframeDoc.fonts);
  if (hasImages || hasFonts) {
    void waitForResources(iframeDoc, 1500).then(() => {
      try {
        triggerPrint();
      } catch {
        // Ensure cleanup runs without an unhandled rejection
        cleanup();
      }
    });
  } else {
    setTimeout(triggerPrint, 250);
  }
}
