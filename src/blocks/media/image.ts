/**
 * Image Block (Canonical: `src/blocks/media/image.ts`)
 * Single shared `addImageControls()` helper (including `.cb-image-alt-editor`),
 * hardened crop modal (dialog ARIA, focus trap, Escape, zero-division guard,
 * JPEG/WebP format preservation, NW/W/N aspect-ratio resize, CORS error handling).
 */

import type { BlockDefinition, ImageData } from '../../core/types';
import { generateId } from '../../utils/helpers';
import { sanitizeUrl } from '../../serialization/sanitize';
import { DEFAULT_ALLOWED_IMAGE_TYPES } from '../../media/upload-service';

const ALLOWED_IMAGE_MIME_SET = new Set<string>(DEFAULT_ALLOWED_IMAGE_TYPES);

function addResizeHandles(wrapper: HTMLElement): void {
  const handles = ['se', 'sw', 'ne', 'nw', 'e', 'w'];
  handles.forEach((pos) => {
    const handle = document.createElement('div');
    handle.className = `cb-image-resize-handle handle-${pos}`;
    handle.setAttribute('data-handle', pos);
    wrapper.appendChild(handle);
  });
}

/**
 * Shared helper that ensures alignment, crop, and alt-text editor controls exist on an image block.
 */
export function addImageControls(figure: HTMLElement): void {
  if (figure.querySelector('.cb-image-controls')) return;

  const controls = document.createElement('div');
  controls.className = 'cb-image-controls';
  controls.innerHTML = `
    <button type="button" class="cb-image-align" data-align="left" title="Align left" aria-label="Align image left">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <line x1="17" x2="3" y1="10" y2="10"/><line x1="21" x2="3" y1="6" y2="6"/><line x1="21" x2="3" y1="14" y2="14"/><line x1="17" x2="3" y1="18" y2="18"/>
      </svg>
    </button>
    <button type="button" class="cb-image-align" data-align="center" title="Align center" aria-label="Align image center">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <line x1="18" x2="6" y1="10" y2="10"/><line x1="21" x2="3" y1="6" y2="6"/><line x1="21" x2="3" y1="14" y2="14"/><line x1="18" x2="6" y1="18" y2="18"/>
      </svg>
    </button>
    <button type="button" class="cb-image-align" data-align="right" title="Align right" aria-label="Align image right">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <line x1="21" x2="7" y1="10" y2="10"/><line x1="21" x2="3" y1="6" y2="6"/><line x1="21" x2="3" y1="14" y2="14"/><line x1="21" x2="7" y1="18" y2="18"/>
      </svg>
    </button>
    <span class="cb-image-controls-divider"></span>
    <button type="button" class="cb-image-crop" data-action="crop" title="Crop image" aria-label="Crop image">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M6 2v14a2 2 0 0 0 2 2h14"/>
        <path d="M18 22V8a2 2 0 0 0-2-2H2"/>
      </svg>
    </button>
    <span class="cb-image-controls-divider"></span>
    <button type="button" class="cb-image-alt-btn" data-action="edit-alt" title="Edit alt text" aria-label="Edit alt text">Alt</button>
  `;

  const altEditor = document.createElement('div');
  altEditor.className = 'cb-image-alt-editor';
  altEditor.hidden = true;
  const altInput = document.createElement('input');
  altInput.type = 'text';
  altInput.className = 'cb-image-alt-input';
  altInput.placeholder = 'Describe this image for accessibility...';
  altInput.setAttribute('aria-label', 'Image alt text');
  const existingImg = figure.querySelector('img');
  if (existingImg) altInput.value = existingImg.alt || '';
  altEditor.appendChild(altInput);

  const caption = figure.querySelector('figcaption');
  if (caption) {
    figure.insertBefore(controls, caption);
    figure.insertBefore(altEditor, caption);
  } else {
    figure.appendChild(controls);
    figure.appendChild(altEditor);
  }
}

export const imageBlock: BlockDefinition<ImageData> = {
  name: 'image',
  tag: 'figure',
  editable: false,
  allowedChildren: [],
  className: 'cb-image',
  icon: 'image',
  label: 'Image',

  create(data?: Partial<ImageData>): HTMLElement {
    const figure = document.createElement('figure');
    figure.className = 'cb-image';
    figure.setAttribute('data-block-id', data?.id || generateId());
    figure.setAttribute('data-block-type', 'image');

    const imgContainer = document.createElement('div');
    imgContainer.className = 'cb-image-container';
    const safeInitialSrc = data?.src ? sanitizeUrl(data.src, 'image') : null;

    if (safeInitialSrc && data) {
      const resizableWrapper = document.createElement('div');
      resizableWrapper.className = 'cb-image-resizable';

      const img = document.createElement('img');
      img.className = 'cb-image-element';
      img.src = safeInitialSrc;
      img.alt = data.alt || '';
      if (data.publicId) img.setAttribute('data-public-id', data.publicId);

      if (data.width) {
        img.style.width = typeof data.width === 'number' ? `${data.width}px` : data.width;
      }
      if (data.height) {
        img.style.height = typeof data.height === 'number' ? `${data.height}px` : data.height;
      }

      resizableWrapper.appendChild(img);
      addResizeHandles(resizableWrapper);
      imgContainer.appendChild(resizableWrapper);
    } else {
      const acceptTypes = DEFAULT_ALLOWED_IMAGE_TYPES.join(',');
      const placeholder = document.createElement('div');
      placeholder.className = 'cb-image-placeholder';
      placeholder.innerHTML = `
        <div class="cb-image-placeholder-content">
          <div class="cb-image-placeholder-icon">
            <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
              <circle cx="9" cy="9" r="2"/>
              <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>
            </svg>
          </div>
          <div class="cb-image-placeholder-text">
            <span class="cb-image-placeholder-title">Click to upload or drag image</span>
            <span class="cb-image-placeholder-hint">JPG, PNG, GIF, WebP • Max 10MB</span>
          </div>
          <input type="file" accept="${acceptTypes}" class="cb-image-input" aria-label="Upload image file" />
        </div>
        <div class="cb-image-url-divider"><span>or</span></div>
        <div class="cb-image-url-wrapper" contenteditable="false">
          <input type="url" class="cb-image-url-input" placeholder="Paste image URL and press Enter" aria-label="Image URL" />
        </div>
      `;
      imgContainer.appendChild(placeholder);
    }

    figure.appendChild(imgContainer);

    const caption = document.createElement('figcaption');
    caption.className = 'cb-image-caption';
    caption.setAttribute('contenteditable', 'true');
    caption.setAttribute('data-placeholder', 'Add a caption...');
    if (data?.caption) caption.textContent = data.caption;
    figure.appendChild(caption);

    if (safeInitialSrc && data) {
      addImageControls(figure);
    }

    if (data?.align) {
      figure.setAttribute('data-align', data.align);
    }

    return figure;
  },

  getData(element: HTMLElement): ImageData {
    const img = element.querySelector('img');
    const caption = element.querySelector('figcaption');

    return {
      id: element.getAttribute('data-block-id') || generateId(),
      type: 'image',
      src: img?.getAttribute('src') || '',
      alt: img?.alt || '',
      caption: caption?.textContent || undefined,
      width: img?.style.width || undefined,
      height: img?.style.height || undefined,
      align: (element.getAttribute('data-align') as ImageData['align']) || undefined,
      publicId: img?.getAttribute('data-public-id') || undefined,
    };
  },

  update(element: HTMLElement, data: Partial<ImageData>): void {
    const img = element.querySelector('img');
    const caption = element.querySelector('figcaption');

    if (img) {
      if (data.src) {
        const safeSrc = sanitizeUrl(data.src, 'image');
        if (safeSrc) img.src = safeSrc;
      }
      if (data.alt !== undefined) {
        img.alt = data.alt;
        const altInput = element.querySelector('.cb-image-alt-input') as HTMLInputElement | null;
        if (altInput) altInput.value = data.alt;
      }
      if ('width' in data) {
        img.style.width = data.width
          ? typeof data.width === 'number'
            ? `${data.width}px`
            : data.width
          : '';
      }
      if ('height' in data) {
        img.style.height = data.height
          ? typeof data.height === 'number'
            ? `${data.height}px`
            : data.height
          : '';
      }
      if ('publicId' in data) {
        if (data.publicId) img.setAttribute('data-public-id', data.publicId);
        else img.removeAttribute('data-public-id');
      }
    }

    if (caption && data.caption !== undefined) {
      caption.textContent = data.caption;
    }

    if ('align' in data) {
      if (data.align) element.setAttribute('data-align', data.align);
      else element.removeAttribute('data-align');
    }
  },
};

export function setImageSrc(figure: HTMLElement, src: string, alt?: string): boolean {
  const safeSrc = sanitizeUrl(src, 'image');
  if (!safeSrc) {
    console.warn('setImageSrc: Rejected unsafe image URL');
    return false;
  }

  let img = figure.querySelector('img');
  const container = figure.querySelector('.cb-image-container');

  if (!img && container) {
    container.querySelector('.cb-image-placeholder')?.remove();
    container.querySelector('.cb-image-uploading')?.remove();
    container.querySelector('.cb-image-error')?.remove();

    const resizableWrapper = document.createElement('div');
    resizableWrapper.className = 'cb-image-resizable';

    img = document.createElement('img');
    img.className = 'cb-image-element';
    resizableWrapper.appendChild(img);
    addResizeHandles(resizableWrapper);
    container.appendChild(resizableWrapper);
  }

  if (img) {
    img.src = safeSrc;
    // Preserve existing alt text when caller omits `alt`
    if (alt !== undefined) {
      img.alt = alt;
    }
    addImageControls(figure);
    return true;
  }
  return false;
}

export function setImageAlign(figure: HTMLElement, align: 'left' | 'center' | 'right'): void {
  figure.setAttribute('data-align', align);
}

export function createImageFromFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_IMAGE_MIME_SET.has((file.type || '').toLowerCase())) {
      reject(new Error('Unsupported or unsafe image file type'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function detectOutputMime(src: string): 'image/png' | 'image/jpeg' | 'image/webp' {
  if (/^data:image\/jpe?g/i.test(src) || /\.jpe?g(?:[?#]|$)/i.test(src)) return 'image/jpeg';
  if (/^data:image\/webp/i.test(src) || /\.webp(?:[?#]|$)/i.test(src)) return 'image/webp';
  return 'image/png';
}

export function cropImage(
  imageSrc: string,
  cropArea: { x: number; y: number; width: number; height: number },
  originalWidth: number,
  originalHeight: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!originalWidth || !originalHeight || cropArea.width <= 0 || cropArea.height <= 0) {
      reject(new Error('Invalid image or crop dimensions'));
      return;
    }

    const safeSrc = sanitizeUrl(imageSrc, 'image');
    if (!safeSrc) {
      reject(new Error('Invalid image source URL'));
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not get canvas context'));
        return;
      }

      const scaleX = img.naturalWidth / originalWidth;
      const scaleY = img.naturalHeight / originalHeight;
      const sx = Math.max(0, cropArea.x * scaleX);
      const sy = Math.max(0, cropArea.y * scaleY);
      const sw = Math.max(1, Math.min(cropArea.width * scaleX, img.naturalWidth - sx));
      const sh = Math.max(1, Math.min(cropArea.height * scaleY, img.naturalHeight - sy));

      canvas.width = Math.round(sw);
      canvas.height = Math.round(sh);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

      try {
        const outputMime = detectOutputMime(safeSrc);
        const quality = outputMime === 'image/png' ? undefined : 0.92;
        const dataUrl = canvas.toDataURL(outputMime, quality);
        resolve(dataUrl);
      } catch {
        reject(new Error('Unable to crop this image due to cross-origin (CORS) restrictions.'));
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    };

    img.onerror = () => reject(new Error('Failed to load image for cropping'));
    img.src = safeSrc;
  });
}

export function createCropModal(
  imageSrc: string,
  onSave: (croppedSrc: string) => void,
  onCancel: () => void,
): HTMLElement {
  const modal = document.createElement('div');
  modal.className = 'cb-crop-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'cb-crop-modal-title');
  modal.innerHTML = `
    <div class="cb-crop-modal-backdrop"></div>
    <div class="cb-crop-modal-content">
      <div class="cb-crop-modal-header">
        <h3 id="cb-crop-modal-title">Crop Image</h3>
        <button type="button" class="cb-crop-modal-close" title="Close" aria-label="Close crop dialog">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
      <div class="cb-crop-modal-body">
        <div class="cb-crop-container">
          <div class="cb-crop-image-wrapper">
            <img class="cb-crop-image" alt="Crop preview" />
            <div class="cb-crop-overlay">
              <div class="cb-crop-area">
                <div class="cb-crop-handle cb-crop-handle-nw" data-handle="nw"></div>
                <div class="cb-crop-handle cb-crop-handle-ne" data-handle="ne"></div>
                <div class="cb-crop-handle cb-crop-handle-sw" data-handle="sw"></div>
                <div class="cb-crop-handle cb-crop-handle-se" data-handle="se"></div>
                <div class="cb-crop-handle cb-crop-handle-n" data-handle="n"></div>
                <div class="cb-crop-handle cb-crop-handle-e" data-handle="e"></div>
                <div class="cb-crop-handle cb-crop-handle-s" data-handle="s"></div>
                <div class="cb-crop-handle cb-crop-handle-w" data-handle="w"></div>
              </div>
            </div>
          </div>
        </div>
        <div class="cb-crop-error" role="alert" hidden></div>
        <div class="cb-crop-aspect-ratios">
          <button type="button" class="cb-crop-aspect-btn active" data-aspect="free">Free</button>
          <button type="button" class="cb-crop-aspect-btn" data-aspect="1:1">1:1</button>
          <button type="button" class="cb-crop-aspect-btn" data-aspect="4:3">4:3</button>
          <button type="button" class="cb-crop-aspect-btn" data-aspect="16:9">16:9</button>
        </div>
      </div>
      <div class="cb-crop-modal-footer">
        <button type="button" class="cb-crop-cancel-btn">Cancel</button>
        <button type="button" class="cb-crop-save-btn">Apply Crop</button>
      </div>
    </div>
  `;

  let cropArea = { x: 0, y: 0, width: 200, height: 200 };
  let aspectRatio: number | null = null;
  let isDragging = false;
  let isResizing = false;
  let activeHandle: string | null = null;
  let startX = 0;
  let startY = 0;
  let startCrop = { ...cropArea };
  let imageWidth = 0;
  let imageHeight = 0;
  let isClosing = false;
  const previousActive = document.activeElement as HTMLElement | null;

  const imageWrapper = modal.querySelector('.cb-crop-image-wrapper') as HTMLElement;
  const cropImg = modal.querySelector('.cb-crop-image') as HTMLImageElement;
  const cropAreaEl = modal.querySelector('.cb-crop-area') as HTMLElement;
  const errorEl = modal.querySelector('.cb-crop-error') as HTMLElement;

  const safeCropSrc = sanitizeUrl(imageSrc, 'image');
  if (safeCropSrc) {
    cropImg.src = safeCropSrc;
  } else {
    errorEl.textContent = 'Invalid or unsafe image URL cannot be cropped.';
    errorEl.hidden = false;
    cropAreaEl.hidden = true;
  }

  const MIN_SIZE = 30;

  const updateCropAreaUI = () => {
    cropAreaEl.style.left = `${cropArea.x}px`;
    cropAreaEl.style.top = `${cropArea.y}px`;
    cropAreaEl.style.width = `${cropArea.width}px`;
    cropAreaEl.style.height = `${cropArea.height}px`;
  };

  cropImg.onload = () => {
    imageWidth = cropImg.offsetWidth || cropImg.naturalWidth;
    imageHeight = cropImg.offsetHeight || cropImg.naturalHeight;
    imageWrapper.style.width = `${imageWidth}px`;
    imageWrapper.style.height = `${imageHeight}px`;

    const sizeW = imageWidth * 0.8;
    const sizeH = imageHeight * 0.8;
    cropArea = {
      x: (imageWidth - sizeW) / 2,
      y: (imageHeight - sizeH) / 2,
      width: sizeW,
      height: sizeH,
    };
    updateCropAreaUI();
  };

  const constrainCropArea = (area: typeof cropArea): typeof cropArea => {
    let x = Math.max(0, area.x);
    let y = Math.max(0, area.y);
    let width = Math.max(MIN_SIZE, area.width);
    let height = Math.max(MIN_SIZE, area.height);

    if (imageWidth > 0 && x + width > imageWidth) {
      if (width > imageWidth) {
        width = imageWidth;
        x = 0;
      } else {
        x = imageWidth - width;
      }
    }
    if (imageHeight > 0 && y + height > imageHeight) {
      if (height > imageHeight) {
        height = imageHeight;
        y = 0;
      } else {
        y = imageHeight - height;
      }
    }
    return { x, y, width, height };
  };

  const handleCropMouseDown = (e: MouseEvent) => {
    if ((e.target as HTMLElement).classList.contains('cb-crop-handle')) return;
    isDragging = true;
    startX = e.clientX;
    startY = e.clientY;
    startCrop = { ...cropArea };
    e.preventDefault();
  };

  const handleHandleMouseDown = (e: Event) => {
    const me = e as MouseEvent;
    const handle = me.currentTarget as HTMLElement;
    isResizing = true;
    activeHandle = handle.dataset.handle || null;
    startX = me.clientX;
    startY = me.clientY;
    startCrop = { ...cropArea };
    me.preventDefault();
    me.stopPropagation();
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!isDragging && !isResizing) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (isDragging) {
      cropArea = constrainCropArea({
        x: startCrop.x + dx,
        y: startCrop.y + dy,
        width: startCrop.width,
        height: startCrop.height,
      });
      updateCropAreaUI();
      return;
    }

    if (isResizing && activeHandle) {
      let newX = startCrop.x;
      let newY = startCrop.y;
      let newWidth = startCrop.width;
      let newHeight = startCrop.height;

      const rightEdge = startCrop.x + startCrop.width;
      const bottomEdge = startCrop.y + startCrop.height;

      if (activeHandle.includes('e')) newWidth = startCrop.width + dx;
      if (activeHandle.includes('w')) {
        const clampedDx = Math.min(dx, startCrop.width - MIN_SIZE);
        newX = Math.max(0, startCrop.x + clampedDx);
        newWidth = rightEdge - newX;
      }
      if (activeHandle.includes('s')) newHeight = startCrop.height + dy;
      if (activeHandle.includes('n')) {
        const clampedDy = Math.min(dy, startCrop.height - MIN_SIZE);
        newY = Math.max(0, startCrop.y + clampedDy);
        newHeight = bottomEdge - newY;
      }

      if (aspectRatio !== null) {
        if (activeHandle === 'e' || activeHandle === 'w') {
          newHeight = newWidth / aspectRatio;
        } else if (activeHandle === 'n' || activeHandle === 's') {
          newWidth = newHeight * aspectRatio;
        } else {
          newHeight = newWidth / aspectRatio;
        }
        // Keep opposite anchor edge fixed for NW/W/N handles and preserve aspect ratio
        if (activeHandle.includes('w')) {
          const clampedX = Math.max(0, rightEdge - newWidth);
          newWidth = rightEdge - clampedX;
          newX = clampedX;
          newHeight = newWidth / aspectRatio;
        }
        if (activeHandle.includes('n')) {
          const clampedY = Math.max(0, bottomEdge - newHeight);
          newHeight = bottomEdge - clampedY;
          newY = clampedY;
          newWidth = newHeight * aspectRatio;
        }
      }

      cropArea = constrainCropArea({ x: newX, y: newY, width: newWidth, height: newHeight });
      updateCropAreaUI();
    }
  };

  const handleMouseUp = () => {
    isDragging = false;
    isResizing = false;
    activeHandle = null;
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeModal();
      onCancel();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = Array.from(
        modal.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])'),
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  const cleanup = () => {
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
    document.removeEventListener('keydown', handleKeyDown);
    cropAreaEl.removeEventListener('mousedown', handleCropMouseDown);
    modal.querySelectorAll('.cb-crop-handle').forEach((handle) => {
      handle.removeEventListener('mousedown', handleHandleMouseDown);
    });
  };

  const closeModal = () => {
    if (isClosing) return;
    isClosing = true;
    cleanup();
    modal.parentNode?.removeChild(modal);
    previousActive?.focus?.();
  };

  cropAreaEl.addEventListener('mousedown', handleCropMouseDown);
  modal.querySelectorAll('.cb-crop-handle').forEach((handle) => {
    handle.addEventListener('mousedown', handleHandleMouseDown);
  });
  document.addEventListener('mousemove', handleMouseMove);
  document.addEventListener('mouseup', handleMouseUp);
  document.addEventListener('keydown', handleKeyDown);

  modal.querySelectorAll('.cb-crop-aspect-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      modal.querySelectorAll('.cb-crop-aspect-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const aspect = (btn as HTMLElement).dataset.aspect;
      if (aspect === 'free') {
        aspectRatio = null;
        return;
      }
      if (!aspect) return;
      const [w, h] = aspect.split(':').map(Number);
      if (!w || !h) return;
      aspectRatio = w / h;

      const centerX = cropArea.x + cropArea.width / 2;
      const centerY = cropArea.y + cropArea.height / 2;
      let newWidth = cropArea.width;
      let newHeight = newWidth / aspectRatio;
      if (newHeight > cropArea.height) {
        newHeight = cropArea.height;
        newWidth = newHeight * aspectRatio;
      }
      if (imageWidth > 0 && newWidth > imageWidth) {
        newWidth = imageWidth;
        newHeight = newWidth / aspectRatio;
      }
      if (imageHeight > 0 && newHeight > imageHeight) {
        newHeight = imageHeight;
        newWidth = newHeight * aspectRatio;
      }
      cropArea = constrainCropArea({
        x: centerX - newWidth / 2,
        y: centerY - newHeight / 2,
        width: newWidth,
        height: newHeight,
      });
      updateCropAreaUI();
    });
  });

  const cancelHandler = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    closeModal();
    onCancel();
  };
  modal.querySelector('.cb-crop-modal-close')?.addEventListener('click', cancelHandler);
  modal.querySelector('.cb-crop-modal-backdrop')?.addEventListener('click', cancelHandler);
  modal.querySelector('.cb-crop-cancel-btn')?.addEventListener('click', cancelHandler);

  modal.querySelector('.cb-crop-save-btn')?.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (isClosing) return;

    errorEl.hidden = true;
    try {
      const croppedSrc = await cropImage(
        cropImg.getAttribute('src') || '',
        cropArea,
        imageWidth,
        imageHeight,
      );
      closeModal();
      onSave(croppedSrc);
    } catch (err) {
      errorEl.textContent = err instanceof Error ? err.message : 'Failed to crop image.';
      errorEl.hidden = false;
    }
  });

  modal.querySelector('.cb-crop-modal-content')?.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  return modal;
}
