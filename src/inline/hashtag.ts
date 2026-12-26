/**
 * Inline Hashtag Styling (BUG-016 fix)
 * Operates strictly on text nodes via TreeWalker so nested `<strong>`, `<em>`,
 * `<a>`, `<code>`, `<time>`, and non-collapsed selection ranges are preserved.
 */

const SKIP_TAGS = new Set(['CODE', 'PRE', 'A', 'TIME', 'SCRIPT', 'STYLE']);
const HASHTAG_REGEX = /(^|[\s([{"'])(#[\p{L}\p{N}_]+)(?=$|[\s.,!?;:)\]}"'])/gu;

function getCharOffsetInElement(root: HTMLElement, targetNode: Node, targetOffset: number): number {
  const range = document.createRange();
  try {
    range.selectNodeContents(root);
    range.setEnd(targetNode, targetOffset);
    return range.toString().length;
  } catch {
    return -1;
  }
}

function resolveCharOffset(root: HTMLElement, offset: number): { node: Node; offset: number } | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  let consumed = 0;
  let lastText: Text | null = null;
  let node: Node | null = walker.nextNode();

  while (node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = node as Text;
      lastText = t;
      const len = t.data.length;
      if (consumed + len >= offset) {
        return { node: t, offset: Math.max(0, Math.min(offset - consumed, len)) };
      }
      consumed += len;
    }
    node = walker.nextNode();
  }

  if (lastText) {
    return { node: lastText, offset: lastText.data.length };
  }
  return null;
}

function isInsideSkippedElement(node: Node, root: HTMLElement): boolean {
  let curr: Node | null = node.parentNode;
  while (curr && curr !== root) {
    if (curr instanceof HTMLElement) {
      if (SKIP_TAGS.has(curr.tagName)) return true;
      if (curr.getAttribute('contenteditable') === 'false') return true;
    }
    curr = curr.parentNode;
  }
  return false;
}

function unwrapHashtagSpan(span: HTMLElement): void {
  const parent = span.parentNode;
  if (!parent) return;
  while (span.firstChild) {
    parent.insertBefore(span.firstChild, span);
  }
  parent.removeChild(span);
}

/**
 * Apply `.cb-hashtag` styling to `#tag` tokens inside a `contenteditable="true"` element
 * while preserving nested inline markup and full (collapsed or non-collapsed) selections.
 */
export function applyHashtagStyling(
  element: HTMLElement,
  container: HTMLElement | null,
): void {
  if (!element || element.getAttribute('contenteditable') !== 'true') return;
  if (container && !container.contains(element)) return;

  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return;

  const range = selection.getRangeAt(0);
  const selectionInside = element.contains(range.commonAncestorContainer);
  const startOffset = selectionInside
    ? getCharOffsetInElement(element, range.startContainer, range.startOffset)
    : -1;
  const endOffset =
    selectionInside && !range.collapsed
      ? getCharOffsetInElement(element, range.endContainer, range.endOffset)
      : startOffset;

  // Quick check: if there are neither hashtags nor '#' characters in element text, nothing to do
  const existingSpans = Array.from(element.querySelectorAll('.cb-hashtag'));
  if (existingSpans.length === 0 && !(element.textContent || '').includes('#')) {
    return;
  }

  // First, check existing hashtag spans and unwrap any that are no longer valid standalone tags
  let mutated = false;
  for (const span of existingSpans) {
    if (!(span instanceof HTMLElement) || isInsideSkippedElement(span, element)) continue;
    const text = span.textContent || '';
    HASHTAG_REGEX.lastIndex = 0;
    const validExact = HASHTAG_REGEX.exec(text);
    const parentTextPrev = span.previousSibling?.nodeType === Node.TEXT_NODE
      ? (span.previousSibling as Text).data
      : '';
    const parentTextNext = span.nextSibling?.nodeType === Node.TEXT_NODE
      ? (span.nextSibling as Text).data
      : '';
    const prevOk = !parentTextPrev || /[\s([{"']$/.test(parentTextPrev);
    const nextOk = !parentTextNext || /^[\s.,!?;:)\]}"']/.test(parentTextNext);
    if (!validExact || validExact[2] !== text || !prevOk || !nextOk) {
      unwrapHashtagSpan(span);
      mutated = true;
    }
  }

  if (mutated) {
    element.normalize();
  }

  // Collect eligible text nodes outside already-valid `.cb-hashtag` and skipped tags
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null);
  const textNodes: Text[] = [];
  let node: Node | null = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      if (
        !isInsideSkippedElement(node, element) &&
        !(parent && parent.closest('.cb-hashtag') && element.contains(parent.closest('.cb-hashtag')))
      ) {
        textNodes.push(node as Text);
      }
    }
    node = walker.nextNode();
  }

  // Wrap new hashtags strictly within each text node (never clobbering sibling inline tags!)
  for (const textNode of textNodes) {
    const raw = textNode.data;
    if (!raw.includes('#')) continue;

    HASHTAG_REGEX.lastIndex = 0;
    const matches = Array.from(raw.matchAll(HASHTAG_REGEX));
    if (matches.length === 0) continue;

    const frag = document.createDocumentFragment();
    let cursor = 0;
    for (const match of matches) {
      const leading = match[1];
      const tagText = match[2];
      const tagStart = (match.index ?? 0) + leading.length;

      if (tagStart > cursor) {
        frag.appendChild(document.createTextNode(raw.slice(cursor, tagStart)));
      }
      const span = document.createElement('span');
      span.className = 'cb-hashtag';
      span.textContent = tagText;
      frag.appendChild(span);
      cursor = tagStart + tagText.length;
    }
    if (cursor < raw.length) {
      frag.appendChild(document.createTextNode(raw.slice(cursor)));
    }

    textNode.parentNode?.replaceChild(frag, textNode);
    mutated = true;
  }

  // Restore full selection (preserving non-collapsed ranges!)
  if (mutated && selectionInside && startOffset >= 0) {
    try {
      const startPos = resolveCharOffset(element, startOffset);
      if (startPos) {
        const nextRange = document.createRange();
        nextRange.setStart(startPos.node, startPos.offset);
        if (endOffset > startOffset) {
          const endPos = resolveCharOffset(element, endOffset);
          if (endPos) {
            nextRange.setEnd(endPos.node, endPos.offset);
          } else {
            nextRange.collapse(true);
          }
        } else {
          nextRange.collapse(true);
        }
        selection.removeAllRanges();
        selection.addRange(nextRange);
      }
    } catch {
      // Leave selection safe if DOM node disappeared
    }
  }
}
