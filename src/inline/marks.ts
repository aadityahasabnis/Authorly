/**
 * Deterministic DOM Range Inline Mark Helpers
 * Replaces deprecated `document.execCommand` formatting calls with safe,
 * predictable DOM operations strictly scoped to the editor container.
 */

const TAG_ALIASES: Record<string, string[]> = {
  strong: ['strong', 'b'],
  em: ['em', 'i'],
  u: ['u'],
  s: ['s', 'del', 'strike'],
  code: ['code'],
  a: ['a'],
  mark: ['mark'],
};

const ALL_INLINE_MARK_TAGS = new Set([
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'strike',
  'code',
  'mark',
]);

/**
 * Validate a CSS color value before applying inline styles.
 */
export function sanitizeCssColor(rawColor: string): string | null {
  const value = rawColor.trim();
  if (!value || /[;{}<>\\]|url\(|expression\(/i.test(value)) return null;
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)) return value;
  if (/^(?:rgb|rgba|hsl|hsla)\([0-9.,%\s/+-]+\)$/i.test(value)) return value;
  if (/^[a-z]{3,24}$/i.test(value)) return value;
  return null;
}

/**
 * Validate a CSS font-size value before applying inline styles.
 */
export function sanitizeCssFontSize(rawSize: string): string | null {
  const value = rawSize.trim();
  if (!/^(?:\d+(?:\.\d+)?(?:px|rem|em|%|pt)|small|medium|large|x-large|xx-large|smaller|larger)$/i.test(value)) {
    return null;
  }
  return value;
}

/**
 * Validate a CSS font-family value before applying inline styles.
 */
export function sanitizeCssFontFamily(rawFamily: string): string | null {
  const value = rawFamily.trim();
  if (!value || value.length > 120 || !/^[a-zA-Z0-9\s,'"-]+$/.test(value)) return null;
  return value;
}

function getScopedRange(container: HTMLElement): Range | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) return null;
  return range;
}

function unwrapKeepingChildren(el: HTMLElement): Node[] {
  const parent = el.parentNode;
  if (!parent) return [];
  const moved: Node[] = [];
  while (el.firstChild) {
    const child = el.firstChild;
    moved.push(child);
    parent.insertBefore(child, el);
  }
  parent.removeChild(el);
  return moved;
}

function matchesTagGroup(el: Element, canonicalTag: string): boolean {
  const group = TAG_ALIASES[canonicalTag] || [canonicalTag];
  return group.includes(el.tagName.toLowerCase());
}

/**
 * Walk ancestors inside `container` to find the nearest element matching `predicate`.
 */
export function findClosestScoped(
  startNode: Node | null,
  container: HTMLElement,
  predicate: (el: HTMLElement) => boolean,
): HTMLElement | null {
  let curr: Node | null = startNode;
  while (curr && curr !== container) {
    if (curr instanceof HTMLElement && predicate(curr)) {
      return curr;
    }
    curr = curr.parentNode;
  }
  return null;
}

/**
 * Collect all text nodes intersecting `range` inside `container`.
 */
export function getTextNodesInRange(range: Range, container: HTMLElement): Text[] {
  if (range.collapsed) return [];

  if (range.startContainer === range.endContainer && range.startContainer.nodeType === Node.TEXT_NODE) {
    const t = range.startContainer as Text;
    return container.contains(t) ? [t] : [];
  }

  const root =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentNode || container;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  const nodes: Text[] = [];
  let node: Node | null = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE && container.contains(node) && range.intersectsNode(node)) {
      nodes.push(node as Text);
    }
    node = walker.nextNode();
  }
  return nodes;
}

/**
 * Split a text node slice corresponding to `range` and return the isolated middle Text node.
 */
function isolateRangeTextSlice(textNode: Text, range: Range): Text | null {
  const start = textNode === range.startContainer ? range.startOffset : 0;
  const end = textNode === range.endContainer ? range.endOffset : textNode.data.length;
  if (start >= end) return null;

  let target = textNode;
  if (end < target.data.length) {
    target.splitText(end);
  }
  if (start > 0) {
    target = target.splitText(start);
  }
  return target;
}

/**
 * Wrap the currently selected range in `canonicalTag` with optional attributes.
 */
export function applyInlineTag(
  container: HTMLElement,
  canonicalTag: string,
  attributes?: Record<string, string>,
): boolean {
  const range = getScopedRange(container);
  if (!range || range.collapsed) return false;

  const selection = window.getSelection();
  if (!selection) return false;

  const wrapper = document.createElement(canonicalTag);
  if (attributes) {
    for (const [k, v] of Object.entries(attributes)) {
      const lower = k.toLowerCase();
      if (lower.startsWith('on')) continue;
      wrapper.setAttribute(k, v);
    }
  }

  try {
    const contents = range.extractContents();
    // Strip redundant nested identical tags inside extracted fragment
    contents.querySelectorAll('*').forEach((child) => {
      if (child instanceof HTMLElement && matchesTagGroup(child, canonicalTag)) {
        unwrapKeepingChildren(child);
      }
    });
    wrapper.appendChild(contents);
    range.insertNode(wrapper);

    const newRange = document.createRange();
    newRange.selectNodeContents(wrapper);
    selection.removeAllRanges();
    selection.addRange(newRange);
    return true;
  } catch {
    return false;
  }
}

/**
 * Remove `canonicalTag` (and aliases like `b` for `strong`, `i` for `em`, `del`/`strike` for `s`)
 * from the active selection inside `container`, preserving unselected text around it.
 */
export function removeInlineTag(container: HTMLElement, canonicalTag: string): boolean {
  const range = getScopedRange(container);
  if (!range) return false;

  const selection = window.getSelection();
  if (!selection) return false;

  const ancestorMatch = findClosestScoped(range.commonAncestorContainer, container, (el) =>
    matchesTagGroup(el, canonicalTag),
  );

  // Collapsed cursor inside tag: unwrap whole enclosing tag
  if (range.collapsed) {
    if (!ancestorMatch) return false;
    const savedStartContainer = range.startContainer;
    const savedOffset = range.startOffset;
    unwrapKeepingChildren(ancestorMatch);
    if (container.contains(savedStartContainer)) {
      const nextRange = document.createRange();
      nextRange.setStart(savedStartContainer, savedOffset);
      nextRange.collapse(true);
      selection.removeAllRanges();
      selection.addRange(nextRange);
    }
    return true;
  }

  // Non-collapsed selection inside a single enclosing tag: check sides cleanly and extract right-to-left.
  if (ancestorMatch && ancestorMatch.contains(range.startContainer) && ancestorMatch.contains(range.endContainer)) {
    const beforeRange = document.createRange();
    beforeRange.setStart(ancestorMatch, 0);
    beforeRange.setEnd(range.startContainer, range.startOffset);

    const afterRange = document.createRange();
    afterRange.setStart(range.endContainer, range.endOffset);
    afterRange.setEnd(ancestorMatch, ancestorMatch.childNodes.length);

    const hasBeforeCheck = beforeRange.toString().length > 0 || beforeRange.cloneContents().querySelector('*') !== null;
    const hasAfterCheck = afterRange.toString().length > 0 || afterRange.cloneContents().querySelector('*') !== null;

    // Fast path: entire enclosing tag content is selected -> unwrap cleanly without splitting nodes
    if (!hasBeforeCheck && !hasAfterCheck) {
      const firstChild = ancestorMatch.firstChild;
      const lastChild = ancestorMatch.lastChild;
      unwrapKeepingChildren(ancestorMatch);
      if (firstChild && lastChild && container.contains(firstChild) && container.contains(lastChild)) {
        const nextRange = document.createRange();
        nextRange.setStartBefore(firstChild);
        nextRange.setEndAfter(lastChild);
        selection.removeAllRanges();
        selection.addRange(nextRange);
      }
      return true;
    }

    const afterContent = hasAfterCheck ? afterRange.extractContents() : null;
    const selectedContent = range.extractContents();

    // Unwrap any nested duplicate tags inside the middle piece too
    selectedContent.querySelectorAll('*').forEach((child) => {
      if (child instanceof HTMLElement && matchesTagGroup(child, canonicalTag)) {
        unwrapKeepingChildren(child);
      }
    });

    const parent = ancestorMatch.parentNode;
    if (!parent) return false;

    const insertionPoint = ancestorMatch.nextSibling;
    const hasBefore = Boolean(ancestorMatch.textContent) || ancestorMatch.children.length > 0;
    const hasAfter = Boolean(afterContent && (afterContent.textContent || afterContent.childNodes.length > 0));

    const middleFrag = document.createDocumentFragment();
    const firstMiddle = selectedContent.firstChild;
    const lastMiddle = selectedContent.lastChild;
    middleFrag.appendChild(selectedContent);

    parent.insertBefore(middleFrag, insertionPoint);

    if (hasAfter && afterContent) {
      const afterEl = ancestorMatch.cloneNode(false) as HTMLElement;
      afterEl.appendChild(afterContent);
      parent.insertBefore(afterEl, insertionPoint);
    }

    if (!hasBefore) {
      ancestorMatch.remove();
    }

    if (firstMiddle && lastMiddle && container.contains(firstMiddle) && container.contains(lastMiddle)) {
      const nextRange = document.createRange();
      nextRange.setStartBefore(firstMiddle);
      nextRange.setEndAfter(lastMiddle);
      selection.removeAllRanges();
      selection.addRange(nextRange);
    }
    return true;
  }

  // Selection spans across one or more matching elements
  const root =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : container;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, null);
  const toUnwrap: HTMLElement[] = [];
  let node: Node | null = walker.nextNode();
  while (node) {
    if (node instanceof HTMLElement && matchesTagGroup(node, canonicalTag) && range.intersectsNode(node)) {
      toUnwrap.push(node);
    }
    node = walker.nextNode();
  }

  if (toUnwrap.length === 0) return false;
  toUnwrap.forEach((el) => unwrapKeepingChildren(el));
  return true;
}

/**
 * Toggle an inline tag strictly via DOM Range operations.
 */
export function toggleInlineTag(
  container: HTMLElement,
  canonicalTag: string,
  attributes?: Record<string, string>,
): boolean {
  const range = getScopedRange(container);
  if (!range || range.collapsed) return false;

  const isInside = Boolean(
    findClosestScoped(range.commonAncestorContainer, container, (el) =>
      matchesTagGroup(el, canonicalTag),
    ),
  );
  if (isInside) {
    return removeInlineTag(container, canonicalTag);
  }
  return applyInlineTag(container, canonicalTag, attributes);
}

/**
 * Apply an inline CSS style property (e.g. `color`, `backgroundColor`, `fontSize`, `fontFamily`)
 * onto the active selection inside `container`.
 */
export function applyInlineStyle(
  container: HTMLElement,
  property: 'color' | 'backgroundColor' | 'fontSize' | 'fontFamily',
  value: string,
  tagName: 'span' | 'mark' = 'span',
): boolean {
  const range = getScopedRange(container);
  if (!range || range.collapsed) return false;

  const selection = window.getSelection();
  if (!selection) return false;

  const cssValue =
    property === 'color' || property === 'backgroundColor'
      ? sanitizeCssColor(value)
      : property === 'fontSize'
        ? sanitizeCssFontSize(value)
        : sanitizeCssFontFamily(value);
  if (!cssValue) return false;

  const textNodes = getTextNodesInRange(range, container);
  if (textNodes.length === 0) return false;

  const created: HTMLElement[] = [];
  for (const textNode of textNodes) {
    const slice = isolateRangeTextSlice(textNode, range);
    if (!slice || !slice.parentNode) continue;

    const parent = slice.parentElement;
    // Reuse parent span/mark if it wraps only this slice and isn't a semantic token
    if (
      parent &&
      parent !== container &&
      parent.tagName.toLowerCase() === tagName &&
      parent.childNodes.length === 1 &&
      !parent.classList.contains('cb-hashtag') &&
      !parent.classList.contains('cb-date-inline')
    ) {
      parent.style[property] = cssValue;
      created.push(parent);
    } else {
      const el = document.createElement(tagName);
      el.style[property] = cssValue;
      slice.parentNode.replaceChild(el, slice);
      el.appendChild(slice);
      created.push(el);
    }
  }

  if (created.length > 0) {
    const nextRange = document.createRange();
    nextRange.setStartBefore(created[0]);
    nextRange.setEndAfter(created[created.length - 1]);
    selection.removeAllRanges();
    selection.addRange(nextRange);
    return true;
  }

  return false;
}

/**
 * Clear a single inline CSS style property (e.g. `backgroundColor` for transparent highlight)
 * without destroying unrelated formatting like `<strong>`, `<em>`, or `<a>`.
 */
export function clearInlineStyle(
  container: HTMLElement,
  property: 'color' | 'backgroundColor' | 'fontSize' | 'fontFamily',
): boolean {
  const range = getScopedRange(container);
  if (!range) return false;

  const root =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : container;

  const candidates = new Set<HTMLElement>();
  const ancestor = findClosestScoped(range.commonAncestorContainer, container, (el) =>
    Boolean(el.style && el.style[property]),
  );
  if (ancestor) candidates.add(ancestor);

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, null);
  let node: Node | null = walker.nextNode();
  while (node) {
    if (
      node instanceof HTMLElement &&
      node.style &&
      node.style[property] &&
      range.intersectsNode(node)
    ) {
      candidates.add(node);
    }
    node = walker.nextNode();
  }

  if (candidates.size === 0) return false;

  candidates.forEach((el) => {
    el.style[property] = '';
    if (!el.getAttribute('style')?.trim()) {
      el.removeAttribute('style');
    }
    // Unwrap empty bare <span> or <mark> wrappers left behind
    const tag = el.tagName.toLowerCase();
    if (
      (tag === 'span' || tag === 'mark') &&
      el.attributes.length === 0 &&
      el.parentNode
    ) {
      unwrapKeepingChildren(el);
    }
  });

  return true;
}

/**
 * Clear all inline formatting tags and inline font/color styles inside the selection,
 * preserving links and semantic inline tokens (`.cb-hashtag`, `.cb-date-inline`, `<time>`).
 */
export function clearAllInlineFormatting(container: HTMLElement): boolean {
  const range = getScopedRange(container);
  if (!range || range.collapsed) return false;

  const root =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : container;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, null);
  const toUnwrap: HTMLElement[] = [];
  const toStripStyle: HTMLElement[] = [];
  let node: Node | null = walker.nextNode();

  while (node) {
    if (node instanceof HTMLElement && node !== container && range.intersectsNode(node)) {
      const tag = node.tagName.toLowerCase();
      if (
        node.classList.contains('cb-hashtag') ||
        node.classList.contains('cb-date-inline') ||
        tag === 'time'
      ) {
        node = walker.nextNode();
        continue;
      }
      if (ALL_INLINE_MARK_TAGS.has(tag)) {
        toUnwrap.push(node);
      } else if (tag === 'span' && node.hasAttribute('style')) {
        toStripStyle.push(node);
      }
    }
    node = walker.nextNode();
  }

  toStripStyle.forEach((el) => {
    el.style.color = '';
    el.style.backgroundColor = '';
    el.style.fontSize = '';
    el.style.fontFamily = '';
    el.style.fontWeight = '';
    el.style.fontStyle = '';
    el.style.textDecoration = '';
    if (!el.getAttribute('style')?.trim()) {
      el.removeAttribute('style');
    }
    if (el.attributes.length === 0) {
      unwrapKeepingChildren(el);
    }
  });

  toUnwrap.forEach((el) => unwrapKeepingChildren(el));
  return toUnwrap.length > 0 || toStripStyle.length > 0;
}
