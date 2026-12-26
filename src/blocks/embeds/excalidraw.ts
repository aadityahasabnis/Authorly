/**
 * Excalidraw Block (Canonical: `src/blocks/embeds/excalidraw.ts`)
 * Zero `any`, UTF-8 byte-accurate size limits, pure `getData()` (no DOM mutation),
 * stale attribute cleanup when oversized, accessible placeholder button semantics.
 */

import type { BlockDefinition, ExcalidrawData } from '../../core/types';
import { generateId } from '../../utils/helpers';
import { sanitizeUrl } from '../../serialization/sanitize';

const MAX_ELEMENTS_BYTES = 1_000_000;
const MAX_APPSTATE_BYTES = 500_000;
const MAX_PREVIEW_BYTES = 1_500_000;

function getUtf8ByteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).byteLength;
  }
  return unescape(encodeURIComponent(value)).length;
}

function showInlineError(container: HTMLElement, message: string): void {
  let errEl = container.querySelector('.cb-excalidraw-error') as HTMLElement | null;
  if (!errEl) {
    errEl = document.createElement('div');
    errEl.className = 'cb-excalidraw-error';
    errEl.setAttribute('role', 'alert');
    container.appendChild(errEl);
  }
  errEl.textContent = message;
}

function clearInlineError(container: HTMLElement): void {
  container.querySelector('.cb-excalidraw-error')?.remove();
  container.removeAttribute('data-excalidraw-error');
}

function persistExcalidrawAttrs(container: HTMLElement, data: Partial<ExcalidrawData>): void {
  let hadError = false;

  if (data.elements !== undefined) {
    try {
      const elementsStr = JSON.stringify(data.elements);
      if (getUtf8ByteLength(elementsStr) > MAX_ELEMENTS_BYTES) {
        container.removeAttribute('data-excalidraw-elements');
        container.setAttribute('data-excalidraw-error', 'Drawing elements exceed 1MB limit');
        showInlineError(container, 'Drawing elements exceed 1MB inline limit and were not saved.');
        hadError = true;
      } else {
        container.setAttribute('data-excalidraw-elements', elementsStr);
      }
    } catch {
      container.removeAttribute('data-excalidraw-elements');
      container.setAttribute('data-excalidraw-error', 'Serialization failed');
      showInlineError(container, 'Failed to serialize drawing elements.');
      hadError = true;
    }
  }

  if (data.appState !== undefined) {
    try {
      const appStateStr = JSON.stringify(data.appState);
      if (getUtf8ByteLength(appStateStr) > MAX_APPSTATE_BYTES) {
        container.removeAttribute('data-excalidraw-appstate');
        showInlineError(container, 'Drawing state exceeds 500KB inline limit.');
        hadError = true;
      } else {
        container.setAttribute('data-excalidraw-appstate', appStateStr);
      }
    } catch {
      container.removeAttribute('data-excalidraw-appstate');
      hadError = true;
    }
  }

  if (!hadError) {
    clearInlineError(container);
  }
}

function buildPreviewWrapper(safePreviewUrl: string): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'cb-excalidraw-wrapper';

  const img = document.createElement('img');
  img.className = 'cb-excalidraw-image';
  img.src = safePreviewUrl;
  img.alt = 'Excalidraw drawing';

  const editButton = document.createElement('button');
  editButton.className = 'cb-excalidraw-edit-btn';
  editButton.type = 'button';
  editButton.setAttribute('aria-label', 'Edit drawing');
  editButton.innerHTML =
    '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
    '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>' +
    '<path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>' +
    '</svg><span>Edit Drawing</span>';
  editButton.title = 'Edit Excalidraw drawing';

  wrapper.appendChild(img);
  wrapper.appendChild(editButton);
  return wrapper;
}

export const excalidrawBlock: BlockDefinition<ExcalidrawData> = {
  name: 'excalidraw',
  tag: 'div',
  editable: false,
  allowedChildren: [],
  className: 'cb-excalidraw',
  icon: 'pen-tool',
  label: 'Excalidraw',

  create(data?: Partial<ExcalidrawData>): HTMLElement {
    const container = document.createElement('div');
    container.className = 'cb-excalidraw';
    container.setAttribute('data-block-id', data?.id || generateId());
    container.setAttribute('data-block-type', 'excalidraw');

    const safePreviewUrl = data?.imageDataUrl ? sanitizeUrl(data.imageDataUrl, 'image') : null;
    if (safePreviewUrl && data) {
      if (getUtf8ByteLength(safePreviewUrl) <= MAX_PREVIEW_BYTES) {
        container.appendChild(buildPreviewWrapper(safePreviewUrl));
      } else {
        container.setAttribute('data-excalidraw-error', 'Preview image exceeds 1.5MB limit');
        showInlineError(container, 'Drawing preview image exceeds 1.5MB inline limit.');
      }
      persistExcalidrawAttrs(container, data);
    } else {
      const placeholder = document.createElement('div');
      placeholder.className = 'cb-excalidraw-placeholder';
      placeholder.setAttribute('role', 'button');
      placeholder.setAttribute('tabindex', '0');
      placeholder.setAttribute('aria-label', 'Create Excalidraw drawing');
      placeholder.innerHTML = `
        <div class="cb-excalidraw-placeholder-content">
          <div class="cb-excalidraw-placeholder-icon">
            <svg aria-hidden="true" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 19l7-7 3 3-7 7-3-3z"></path>
              <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"></path>
              <path d="M2 2l7.586 7.586"></path>
              <circle cx="11" cy="11" r="2"></circle>
            </svg>
          </div>
          <div class="cb-excalidraw-placeholder-text">
            <span class="cb-excalidraw-placeholder-title">Click to create a drawing</span>
            <span class="cb-excalidraw-placeholder-hint">Use Excalidraw to create diagrams, sketches, and illustrations</span>
          </div>
        </div>
      `;
      container.appendChild(placeholder);
    }

    return container;
  },

  getData(element: HTMLElement): ExcalidrawData {
    const id = element.getAttribute('data-block-id') || generateId();
    const img = element.querySelector('.cb-excalidraw-image');
    const imageDataUrl = img?.getAttribute('src') || undefined;

    let elements: readonly unknown[] | undefined;
    let appState: Record<string, unknown> | undefined;

    try {
      const elementsStr = element.getAttribute('data-excalidraw-elements');
      if (elementsStr) {
        const parsed = JSON.parse(elementsStr);
        if (Array.isArray(parsed)) elements = parsed;
      }
    } catch {
      // Pure getData() — never mutates DOM
    }

    try {
      const appStateStr = element.getAttribute('data-excalidraw-appstate');
      if (appStateStr) {
        const parsed = JSON.parse(appStateStr);
        if (parsed && typeof parsed === 'object') {
          appState = parsed as Record<string, unknown>;
        }
      }
    } catch {
      // Pure getData() — never mutates DOM
    }

    return {
      id,
      type: 'excalidraw',
      imageDataUrl,
      elements,
      appState,
    };
  },

  update(element: HTMLElement, data: Partial<ExcalidrawData>): void {
    const safePreviewUrl = data.imageDataUrl ? sanitizeUrl(data.imageDataUrl, 'image') : null;
    if (safePreviewUrl) {
      if (getUtf8ByteLength(safePreviewUrl) > MAX_PREVIEW_BYTES) {
        element.setAttribute('data-excalidraw-error', 'preview-too-large');
        showInlineError(element, 'Drawing preview image exceeds 1.5MB inline limit.');
        persistExcalidrawAttrs(element, { elements: data.elements, appState: data.appState });
        return;
      }
      element.removeAttribute('data-excalidraw-error');

      const wrapper = element.querySelector('.cb-excalidraw-wrapper');
      if (!wrapper) {
        element.querySelector('.cb-excalidraw-placeholder')?.remove();
        element.appendChild(buildPreviewWrapper(safePreviewUrl));
      } else {
        const img = wrapper.querySelector('.cb-excalidraw-image') as HTMLImageElement | null;
        if (img) img.src = safePreviewUrl;
      }
    }

    persistExcalidrawAttrs(element, data);
  },
};
