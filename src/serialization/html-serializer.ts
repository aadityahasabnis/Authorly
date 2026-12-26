/**
 * HTML Serializer
 * Clones and cleans editor block DOM into clean, publish-ready HTML
 * without mutating the live editor DOM.
 */

import type { BlockType } from '../core/types';
import { escapeHtmlText } from './sanitize';
import { optimizeCloudinaryUrl, generateCloudinarySrcset } from '../media/adapters/cloudinary';

export interface GetHTMLOptions {
  /** Remove editor-specific UI elements like buttons and resize handles (default: true) */
  stripEditorUI?: boolean;
  /** Remove internal data-* attributes like data-block-id (default: true) */
  stripDataAttributes?: boolean;
  /** Optimize Cloudinary image URLs with q_auto, f_auto (default: true) */
  optimizeImages?: boolean;
  /** Add responsive image attributes (srcset, sizes) (default: true) */
  addResponsiveImages?: boolean;
}

/** @internal Backward-compatible alias for GetHTMLOptions */
export type SerializeHTMLOptions = GetHTMLOptions;

const EDITOR_ONLY_SELECTORS = [
  '.cb-code-toolbar',
  '.cb-image-controls',
  '.cb-image-placeholder',
  '.cb-image-uploading',
  '.cb-image-error',
  '.cb-image-alt-editor',
  '.cb-video-placeholder',
  '.cb-table-controls',
  '.cb-excalidraw-edit-btn',
  '.cb-excalidraw-placeholder',
  '.cb-excalidraw-error',
  '.cb-link-preview-actions',
  '.cb-link-preview-loading',
].join(', ');

function stripEditorClasses(element: HTMLElement): void {
  if (element.className && typeof element.className === 'string') {
    const classes = Array.from(element.classList);
    const cleanClasses = classes.filter((cls) => !cls.startsWith('cb-'));
    if (cleanClasses.length > 0) {
      element.className = cleanClasses.join(' ');
    } else {
      element.removeAttribute('class');
    }
  }
  Array.from(element.children).forEach((child) => {
    if (child instanceof HTMLElement) {
      stripEditorClasses(child);
    }
  });
}

function isCloudinaryHost(rawSrc: string): boolean {
  try {
    const parsed = new URL(rawSrc);
    return parsed.hostname === 'res.cloudinary.com' || parsed.hostname.endsWith('.cloudinary.com');
  } catch {
    return false;
  }
}

/**
 * Serialize all `.cb-block` elements inside `container` to clean HTML.
 */
export function serializeEditorHTML(
  container: HTMLElement,
  options: GetHTMLOptions = {}
): string {
  const {
    stripEditorUI = true,
    stripDataAttributes = true,
    optimizeImages = true,
    addResponsiveImages = true,
  } = options;

  let html = '';

  container.querySelectorAll('.cb-block').forEach((wrapper) => {
    const type = wrapper.getAttribute('data-block-type') as BlockType;
    const content = wrapper.querySelector('.cb-block-content');

    if (!content) return;

    const blockElement = content.firstElementChild as HTMLElement | null;
    if (!blockElement) return;

    const clone = blockElement.cloneNode(true) as HTMLElement;

    clone.removeAttribute('data-placeholder');
    clone.removeAttribute('contenteditable');
    clone.querySelectorAll('[data-placeholder]').forEach((el) => el.removeAttribute('data-placeholder'));
    clone.querySelectorAll('[contenteditable]').forEach((el) => el.removeAttribute('contenteditable'));

    if (stripEditorUI) {
      clone.querySelectorAll(EDITOR_ONLY_SELECTORS).forEach((el) => el.remove());

      clone.querySelectorAll('.cb-callout-icon-container').forEach((iconContainer) => {
        const dropdown = iconContainer.querySelector('.cb-callout-type-selector');
        if (dropdown) dropdown.remove();

        const icon = iconContainer.querySelector('.cb-callout-icon, [data-callout-icon]');
        if (icon) {
          icon.setAttribute('data-callout-icon', 'true');
          icon.removeAttribute('role');
          icon.removeAttribute('tabindex');
          icon.removeAttribute('aria-haspopup');
          icon.removeAttribute('aria-expanded');
          icon.removeAttribute('aria-label');
          icon.removeAttribute('title');
        }
      });

      // Ensure semantic callout body/title markers survive cb-* class stripping
      clone.querySelectorAll('.cb-callout-body').forEach((el) => {
        el.setAttribute('data-callout-body', 'true');
      });
      clone.querySelectorAll('.cb-callout-title').forEach((el) => {
        el.setAttribute('data-callout-title', 'true');
      });

      clone.querySelectorAll('.cb-image-resizable').forEach((resizableWrapper) => {
        const img = resizableWrapper.querySelector('img');
        if (img && resizableWrapper.parentElement) {
          resizableWrapper.parentElement.insertBefore(img, resizableWrapper);
        }
        resizableWrapper.remove();
      });

      clone.querySelectorAll('.cb-image-container').forEach((imgContainer) => {
        const img = imgContainer.querySelector('img');
        if (img && imgContainer.parentElement) {
          imgContainer.parentElement.insertBefore(img, imgContainer);
        }
        imgContainer.remove();
      });

      stripEditorClasses(clone);
    }

    if (stripDataAttributes) {
      clone.removeAttribute('data-block-id');
      clone.removeAttribute('data-excalidraw-error');
      clone.querySelectorAll('[data-block-id], [data-item-id], [data-excalidraw-error]').forEach((el) => {
        el.removeAttribute('data-block-id');
        el.removeAttribute('data-item-id');
        el.removeAttribute('data-excalidraw-error');
      });
    }

    if (optimizeImages || addResponsiveImages) {
      clone.querySelectorAll('img').forEach((img) => {
        const src = img.getAttribute('src');
        if (!src) return;

        if (isCloudinaryHost(src)) {
          const alreadyOptimized = /\/upload\/[^/]*(?:q_auto|f_auto)/.test(src);
          if (optimizeImages && !alreadyOptimized) {
            const optimizedUrl = optimizeCloudinaryUrl(src);
            img.setAttribute('src', optimizedUrl);
          }

          if (addResponsiveImages && !img.hasAttribute('srcset')) {
            const width = parseInt(img.getAttribute('data-width') || '800', 10);
            const widths = [480, 768, 1024, 1280, 1920].filter((w) => w <= width * 1.5);
            const srcset = generateCloudinarySrcset(src, widths);
            if (srcset) {
              img.setAttribute('srcset', srcset);
              img.setAttribute('sizes', '(max-width: 768px) 100vw, (max-width: 1200px) 80vw, 1200px');
            }
          }
        } else if (addResponsiveImages && !src.startsWith('data:')) {
          const dataWidth = img.getAttribute('data-width');
          const dataHeight = img.getAttribute('data-height');
          if (dataWidth && !img.hasAttribute('width')) {
            img.setAttribute('width', String(parseInt(dataWidth, 10)));
          }
          if (dataHeight && !img.hasAttribute('height')) {
            img.setAttribute('height', String(parseInt(dataHeight, 10)));
          }
        }

        if (stripDataAttributes) {
          img.removeAttribute('data-width');
          img.removeAttribute('data-height');
          img.removeAttribute('data-public-id');
        }
      });
    }

    switch (type) {
      case 'code': {
        const codeEl = clone.querySelector('code');
        const preEl = clone.querySelector('pre');
        if (codeEl && preEl) {
          const lang = clone.getAttribute('data-language') || 'plaintext';
          html += `<pre data-language="${escapeHtmlText(lang)}"><code>${escapeHtmlText(codeEl.textContent || '')}</code></pre>\n`;
        } else {
          html += clone.outerHTML + '\n';
        }
        break;
      }
      case 'divider': {
        const divStyle =
          clone.getAttribute('data-divider-style') || clone.getAttribute('data-style');
        if (divStyle === 'dashed' || divStyle === 'dotted') {
          html += `<hr data-divider-style="${escapeHtmlText(divStyle)}">\n`;
        } else {
          html += '<hr>\n';
        }
        break;
      }
      default:
        html += clone.outerHTML + '\n';
    }
  });

  return html.trim();
}
