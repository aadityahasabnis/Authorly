/**
 * Link Preview Block (Canonical: `src/blocks/media/linkPreview.ts`)
 * Guards async preview updates against stale races / detached elements,
 * uses canonical `LinkPreviewBlockData` from `src/core/types.ts`,
 * and supports opt-in backend fetcher adapter.
 */

import type { BlockDefinition, LinkPreviewBlockData, LinkPreviewMeta } from '../../core/types';
import { generateId } from '../../utils/helpers';
import { fetchLinkPreview, extractDomain, getFaviconUrl } from '../../media/opengraph';
import { sanitizeUrl } from '../../serialization/sanitize';

export type { LinkPreviewBlockData };

const activeRequests = new WeakMap<HTMLElement, { controller: AbortController; reqId: number }>();
let nextRequestId = 1;

const STATIC_ICONS = {
  spinner:
    '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83"/></svg>',
  externalLink:
    '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" x2="21" y1="14" y2="3"/></svg>',
  edit:
    '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
  remove:
    '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  link:
    '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
} as const;

function createSafeAnchor(url: string, className: string): HTMLAnchorElement {
  const anchor = document.createElement('a');
  anchor.className = className;
  const safeHref = sanitizeUrl(url, 'link');
  if (safeHref) {
    anchor.href = safeHref;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
  return anchor;
}

function populateLinkPreviewElement(
  container: HTMLElement,
  data: Partial<LinkPreviewBlockData> & { loading?: boolean },
): void {
  container.innerHTML = '';
  const safeDataUrl = data.url ? sanitizeUrl(data.url, 'link') : null;

  if (data.loading) {
    const loadingDiv = document.createElement('div');
    loadingDiv.className = 'cb-link-preview-loading';
    const spinner = document.createElement('div');
    spinner.className = 'cb-link-preview-spinner';
    spinner.innerHTML = STATIC_ICONS.spinner;
    const text = document.createElement('span');
    text.textContent = 'Loading preview...';
    loadingDiv.appendChild(spinner);
    loadingDiv.appendChild(text);
    container.appendChild(loadingDiv);
    return;
  }

  if (data.preview) {
    const preview = data.preview;
    const rawHref = preview.url || data.url || '';
    const safeCardUrl = sanitizeUrl(rawHref, 'link') || safeDataUrl || '';
    const domain = extractDomain(safeDataUrl || safeCardUrl);
    const safeFavicon = preview.favicon
      ? sanitizeUrl(preview.favicon, 'image')
      : (() => {
          const fallbackFavicon = getFaviconUrl(safeDataUrl || safeCardUrl);
          return fallbackFavicon ? sanitizeUrl(fallbackFavicon, 'image') : null;
        })();
    const safeImage = preview.image ? sanitizeUrl(preview.image, 'image') : null;

    const card = createSafeAnchor(safeCardUrl, 'cb-link-preview-card');

    if (safeImage) {
      const imgWrap = document.createElement('div');
      imgWrap.className = 'cb-link-preview-image';
      const img = document.createElement('img');
      img.src = safeImage;
      img.alt = preview.title || 'Preview';
      img.loading = 'lazy';
      imgWrap.appendChild(img);
      card.appendChild(imgWrap);
    }

    const content = document.createElement('div');
    content.className = 'cb-link-preview-content';

    const header = document.createElement('div');
    header.className = 'cb-link-preview-header';
    if (safeFavicon) {
      const favicon = document.createElement('img');
      favicon.src = safeFavicon;
      favicon.alt = '';
      favicon.className = 'cb-link-preview-favicon';
      header.appendChild(favicon);
    }
    const domainSpan = document.createElement('span');
    domainSpan.className = 'cb-link-preview-domain';
    domainSpan.textContent = preview.siteName || domain;
    header.appendChild(domainSpan);
    content.appendChild(header);

    if (preview.title) {
      const titleEl = document.createElement('h3');
      titleEl.className = 'cb-link-preview-title';
      titleEl.textContent = preview.title;
      content.appendChild(titleEl);
    }
    if (preview.description) {
      const descEl = document.createElement('p');
      descEl.className = 'cb-link-preview-description';
      descEl.textContent = preview.description;
      content.appendChild(descEl);
    }

    const footer = document.createElement('div');
    footer.className = 'cb-link-preview-footer';
    footer.insertAdjacentHTML('beforeend', STATIC_ICONS.externalLink);
    const urlSpan = document.createElement('span');
    urlSpan.textContent = safeCardUrl;
    footer.appendChild(urlSpan);
    content.appendChild(footer);

    card.appendChild(content);
    container.appendChild(card);

    const actions = document.createElement('div');
    actions.className = 'cb-link-preview-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'cb-link-preview-action';
    editBtn.setAttribute('data-action', 'edit');
    editBtn.title = 'Edit URL';
    editBtn.setAttribute('aria-label', 'Edit preview URL');
    editBtn.innerHTML = STATIC_ICONS.edit;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'cb-link-preview-action cb-link-preview-action-remove';
    removeBtn.setAttribute('data-action', 'remove');
    removeBtn.title = 'Remove preview';
    removeBtn.setAttribute('aria-label', 'Remove link preview');
    removeBtn.innerHTML = STATIC_ICONS.remove;

    actions.appendChild(editBtn);
    actions.appendChild(removeBtn);
    container.appendChild(actions);
    return;
  }

  const simple = document.createElement('div');
  simple.className = 'cb-link-preview-simple';
  simple.insertAdjacentHTML('beforeend', STATIC_ICONS.link);

  const simpleContent = document.createElement('div');
  simpleContent.className = 'cb-link-preview-simple-content';

  const anchor = createSafeAnchor(safeDataUrl || '', 'cb-link-preview-simple-url');
  anchor.textContent = safeDataUrl || data.url || '';

  const domainSpan = document.createElement('span');
  domainSpan.className = 'cb-link-preview-simple-domain';
  domainSpan.textContent = safeDataUrl ? extractDomain(safeDataUrl) : '';

  simpleContent.appendChild(anchor);
  simpleContent.appendChild(domainSpan);
  simple.appendChild(simpleContent);
  container.appendChild(simple);
}

function loadPreviewSafely(
  element: HTMLElement,
  url: string,
  fetcher?: (url: string, signal?: AbortSignal) => Promise<LinkPreviewMeta | null>,
): void {
  const prev = activeRequests.get(element);
  if (prev) prev.controller.abort();

  const controller = new AbortController();
  const reqId = nextRequestId++;
  activeRequests.set(element, { controller, reqId });

  fetchLinkPreview(url, { fetcher, signal: controller.signal })
    .then((preview) => {
      const latest = activeRequests.get(element);
      if (!latest || latest.reqId !== reqId) return;
      activeRequests.delete(element);
      if (controller.signal.aborted || !element.isConnected) return;
      populateLinkPreviewElement(element, {
        url,
        preview: preview || undefined,
        loading: false,
      });
    })
    .catch(() => {
      const latest = activeRequests.get(element);
      if (!latest || latest.reqId !== reqId) return;
      activeRequests.delete(element);
      if (!element.isConnected) return;
      populateLinkPreviewElement(element, { url, loading: false });
    });
}

export const linkPreviewBlock: BlockDefinition<LinkPreviewBlockData> = {
  name: 'linkPreview',
  tag: 'div',
  editable: false,
  allowedChildren: [],
  className: 'cb-link-preview',
  label: 'Link Preview',
  icon: 'link',

  create(
    data?: Partial<LinkPreviewBlockData> & {
      fetcher?: (url: string, signal?: AbortSignal) => Promise<LinkPreviewMeta | null>;
    },
  ): HTMLElement {
    const id = data?.id || generateId();
    const safeUrl = data?.url ? sanitizeUrl(data.url, 'link') || '' : '';

    const container = document.createElement('div');
    container.className = 'cb-link-preview';
    container.setAttribute('data-block-id', id);
    container.setAttribute('data-block-type', 'linkPreview');
    container.setAttribute('data-url', safeUrl);
    container.contentEditable = 'false';

    if (data?.preview) {
      populateLinkPreviewElement(container, { id, type: 'linkPreview', url: safeUrl, preview: data.preview });
    } else if (safeUrl) {
      populateLinkPreviewElement(container, { id, type: 'linkPreview', url: safeUrl, loading: true });
      loadPreviewSafely(container, safeUrl, data?.fetcher);
    } else {
      populateLinkPreviewElement(container, { id, type: 'linkPreview', url: '' });
    }

    return container;
  },

  getData(element: HTMLElement): LinkPreviewBlockData {
    const rawUrl = element.getAttribute('data-url') || '';
    const safeUrl = sanitizeUrl(rawUrl, 'link') || '';
    const title = element.querySelector('.cb-link-preview-title')?.textContent?.trim();
    const description = element.querySelector('.cb-link-preview-description')?.textContent?.trim();
    const image = element.querySelector('.cb-link-preview-image img')?.getAttribute('src') || undefined;
    const siteName = element.querySelector('.cb-link-preview-domain')?.textContent?.trim();

    const preview: LinkPreviewMeta | undefined =
      title || description || image
        ? { url: safeUrl, title: title || undefined, description: description || undefined, image, siteName: siteName || undefined }
        : undefined;

    return {
      id: element.getAttribute('data-block-id') || generateId(),
      type: 'linkPreview',
      url: safeUrl,
      preview,
    };
  },

  update(
    element: HTMLElement,
    data: Partial<LinkPreviewBlockData> & {
      fetcher?: (url: string, signal?: AbortSignal) => Promise<LinkPreviewMeta | null>;
    },
  ): void {
    const rawTargetUrl = data.url || element.getAttribute('data-url') || '';
    if (!rawTargetUrl) return;
    const safeUrl = sanitizeUrl(rawTargetUrl, 'link');
    if (!safeUrl) return;

    element.setAttribute('data-url', safeUrl);
    if (data.preview) {
      const prev = activeRequests.get(element);
      if (prev) {
        prev.controller.abort();
        activeRequests.delete(element);
      }
      populateLinkPreviewElement(element, { ...data, url: safeUrl, loading: false });
      return;
    }

    populateLinkPreviewElement(element, { ...data, url: safeUrl, loading: true });
    loadPreviewSafely(element, safeUrl, data.fetcher);
  },
};
