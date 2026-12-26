/**
 * Drag & Drop - Block reordering functionality
 * Clean, zero debug logs, top-level `.cb-block` scoping, safe touch/Escape/blur cancel, SSR-safe.
 */

import { getBlockFromChild } from '../utils/helpers';

export interface DragHandleState {
  isDragging: boolean;
  draggedElement: HTMLElement | null;
  draggedElements: HTMLElement[];
  placeholder: HTMLElement | null;
  startY: number;
  currentY: number;
  scrollInterval: number | null;
}

export interface DragDropOptions {
  container: HTMLElement;
  handleSelector?: string;
  onDragStart?: (element: HTMLElement) => void;
  onDragMove?: (element: HTMLElement, targetElement: HTMLElement | null, position: 'before' | 'after') => void;
  onDragEnd?: (element: HTMLElement, newIndex: number) => void;
  onDragCancel?: () => void;
  getSelectedBlocks?: () => HTMLElement[];
}

const SCROLL_THRESHOLD = 50;
const SCROLL_SPEED = 10;

export function initDragDrop(options: DragDropOptions): () => void {
  const { container, handleSelector = '[data-drag-handle]' } = options;

  let state: DragHandleState = {
    isDragging: false,
    draggedElement: null,
    draggedElements: [],
    placeholder: null,
    startY: 0,
    currentY: 0,
    scrollInterval: null,
  };

  function createPlaceholder(): HTMLElement {
    const placeholder = document.createElement('div');
    placeholder.className = 'cb-drag-placeholder';
    placeholder.setAttribute('aria-hidden', 'true');
    return placeholder;
  }

  function getBlocks(): HTMLElement[] {
    const wrappers = Array.from(container.querySelectorAll(':scope > .cb-block'));
    if (wrappers.length > 0) {
      return wrappers.filter((el): el is HTMLElement => el instanceof HTMLElement);
    }
    return Array.from(container.querySelectorAll(':scope > [data-block-id]')).filter(
      (el): el is HTMLElement => el instanceof HTMLElement,
    );
  }

  function findDropTarget(y: number): { element: HTMLElement | null; position: 'before' | 'after' } {
    const blocks = getBlocks().filter(
      (b) => !state.draggedElements.includes(b) && b !== state.draggedElement,
    );

    for (const block of blocks) {
      const rect = block.getBoundingClientRect();
      if (y < rect.top + rect.height / 2) {
        return { element: block, position: 'before' };
      }
    }

    const lastBlock = blocks[blocks.length - 1];
    return { element: lastBlock || null, position: 'after' };
  }

  function updatePlaceholder(target: HTMLElement | null, position: 'before' | 'after'): void {
    if (!state.placeholder || !target || !target.parentNode) return;
    if (position === 'before') {
      target.parentNode.insertBefore(state.placeholder, target);
    } else {
      target.parentNode.insertBefore(state.placeholder, target.nextSibling);
    }
  }

  function handleAutoScroll(clientY: number): void {
    const containerRect = container.getBoundingClientRect();
    const scrollUp = clientY < containerRect.top + SCROLL_THRESHOLD;
    const scrollDown = clientY > containerRect.bottom - SCROLL_THRESHOLD;

    if (!scrollUp && !scrollDown) {
      if (state.scrollInterval !== null) {
        clearInterval(state.scrollInterval);
        state.scrollInterval = null;
      }
      return;
    }

    if (state.scrollInterval === null) {
      state.scrollInterval = window.setInterval(() => {
        if (clientY < containerRect.top + SCROLL_THRESHOLD) {
          container.scrollTop -= SCROLL_SPEED;
        } else {
          container.scrollTop += SCROLL_SPEED;
        }
      }, 16);
    }
  }

  function resetDraggedStyles(): void {
    state.draggedElements.forEach((el) => {
      el.style.opacity = '';
      el.style.pointerEvents = '';
    });
  }

  function cleanup(): void {
    resetDraggedStyles();
    state.placeholder?.remove();

    if (state.scrollInterval !== null) {
      clearInterval(state.scrollInterval);
    }

    document.removeEventListener('mousemove', handleDragMove);
    document.removeEventListener('mouseup', handleDragEnd);
    document.removeEventListener('touchmove', handleDragMove);
    document.removeEventListener('touchend', handleDragEnd);
    document.removeEventListener('touchcancel', handleCancel);
    document.removeEventListener('keydown', handleKeyCancel);
    window.removeEventListener('blur', handleCancel);

    state = {
      isDragging: false,
      draggedElement: null,
      draggedElements: [],
      placeholder: null,
      startY: 0,
      currentY: 0,
      scrollInterval: null,
    };
  }

  function handleCancel(): void {
    if (!state.isDragging) return;
    cleanup();
    options.onDragCancel?.();
  }

  function handleKeyCancel(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      handleCancel();
    }
  }

  function handleDragStart(e: MouseEvent | TouchEvent): void {
    const target = e.target as HTMLElement | null;
    const handle = target?.closest(handleSelector);
    if (!handle) return;

    if ('button' in e && e.button !== 0) return;
    if ('shiftKey' in e && e.shiftKey) return;

    if ('touches' in e && e.touches.length === 0) return;

    const block = getBlockFromChild(handle);
    if (!block || !container.contains(block)) return;

    e.preventDefault();

    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    const selectedBlocks = options.getSelectedBlocks?.() || [];
    const blockId = block.getAttribute('data-block-id');
    const isDraggingSelectedBlock = selectedBlocks.some(
      (b) => b.getAttribute('data-block-id') === blockId,
    );

    let draggedElements: HTMLElement[];
    if (isDraggingSelectedBlock && selectedBlocks.length > 1) {
      const allBlocks = getBlocks();
      // Copy before sorting so we never mutate caller's array
      draggedElements = [...selectedBlocks].sort(
        (a, b) => allBlocks.indexOf(a) - allBlocks.indexOf(b),
      );
    } else {
      draggedElements = [block];
    }

    state = {
      ...state,
      isDragging: true,
      draggedElement: block,
      draggedElements,
      placeholder: createPlaceholder(),
      startY: clientY,
      currentY: clientY,
    };

    draggedElements.forEach((el) => {
      el.style.opacity = '0.5';
      el.style.pointerEvents = 'none';
    });

    const lastElement = draggedElements[draggedElements.length - 1];
    lastElement.parentNode?.insertBefore(state.placeholder!, lastElement.nextSibling);

    document.addEventListener('mousemove', handleDragMove);
    document.addEventListener('mouseup', handleDragEnd);
    document.addEventListener('touchmove', handleDragMove, { passive: false });
    document.addEventListener('touchend', handleDragEnd);
    document.addEventListener('touchcancel', handleCancel);
    document.addEventListener('keydown', handleKeyCancel);
    window.addEventListener('blur', handleCancel);

    options.onDragStart?.(block);
  }

  function handleDragMove(e: MouseEvent | TouchEvent): void {
    if (!state.isDragging || !state.draggedElement) return;
    if ('touches' in e && e.touches.length === 0) return;

    e.preventDefault();

    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    state.currentY = clientY;

    handleAutoScroll(clientY);
    const { element, position } = findDropTarget(clientY);
    updatePlaceholder(element, position);
    options.onDragMove?.(state.draggedElement, element, position);
  }

  function handleDragEnd(): void {
    if (!state.isDragging || !state.draggedElement) {
      cleanup();
      return;
    }

    const isGroupDrag = state.draggedElements.length > 1;
    if (isGroupDrag && state.placeholder?.parentNode) {
      const allChildren = Array.from(state.placeholder.parentNode.children) as HTMLElement[];
      const placeholderIndex = allChildren.indexOf(state.placeholder);
      const beforeEl = allChildren[placeholderIndex - 1];
      const afterEl = allChildren[placeholderIndex + 1];

      if (
        beforeEl &&
        afterEl &&
        state.draggedElements.includes(beforeEl) &&
        state.draggedElements.includes(afterEl)
      ) {
        cleanup();
        options.onDragCancel?.();
        return;
      }
    }

    if (state.placeholder?.parentNode) {
      const placeholderParent = state.placeholder.parentNode;
      const fragment = document.createDocumentFragment();
      state.draggedElements.forEach((draggedEl) => {
        fragment.appendChild(draggedEl);
      });
      placeholderParent.insertBefore(fragment, state.placeholder);
    }

    const blocks = getBlocks();
    const newIndex = blocks.indexOf(state.draggedElement);
    const movedElement = state.draggedElement;

    // Reset styles & remove placeholder BEFORE calling onDragEnd so history snapshots stay clean
    cleanup();
    options.onDragEnd?.(movedElement, newIndex);
  }

  container.addEventListener('mousedown', handleDragStart);
  container.addEventListener('touchstart', handleDragStart, { passive: false });

  return () => {
    container.removeEventListener('mousedown', handleDragStart);
    container.removeEventListener('touchstart', handleDragStart);
    cleanup();
  };
}

export function createDragHandle(): HTMLElement {
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'cb-drag-handle';
  handle.setAttribute('data-drag-handle', 'true');
  handle.setAttribute('tabindex', '-1');
  handle.setAttribute('aria-label', 'Drag to reorder');
  handle.innerHTML =
    '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">' +
    '<circle cx="5" cy="3" r="1.5"/><circle cx="11" cy="3" r="1.5"/>' +
    '<circle cx="5" cy="8" r="1.5"/><circle cx="11" cy="8" r="1.5"/>' +
    '<circle cx="5" cy="13" r="1.5"/><circle cx="11" cy="13" r="1.5"/></svg>';
  return handle;
}

export function isDragDropSupported(): boolean {
  if (typeof document === 'undefined') return false;
  return 'draggable' in document.createElement('div');
}
