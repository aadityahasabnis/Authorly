import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5';
import {
  ALLOWED_TAGS,
  isAllowedAttrForTag,
  MAX_HTML_DEPTH,
  SAFE_IFRAME_REFERRER,
  SAFE_IFRAME_SANDBOX,
  sanitizeAttrValue,
  sanitizeUrl,
  STRIP_WITH_CONTENT_TAGS,
  VOID_TAGS,
} from '../core/serialization/sanitize-shared';
import { escapeAttr, escapeHtml } from '../syntax/prism-engine';

type Node = DefaultTreeAdapterTypes.Node;
type ChildNode = DefaultTreeAdapterTypes.ChildNode;
type Element = DefaultTreeAdapterTypes.Element;
type TextNode = DefaultTreeAdapterTypes.TextNode;

function isElement(node: Node): node is Element {
  return 'tagName' in node;
}

function isTextNode(node: Node): node is TextNode {
  return node.nodeName === '#text' && 'value' in node;
}

function getAttr(el: Element, name: string): string | undefined {
  const lower = name.toLowerCase();
  return el.attrs.find((a) => a.name.toLowerCase() === lower)?.value;
}

function serializeElement(el: Element, parentTag: string | null, depth: number): string {
  if (depth > MAX_HTML_DEPTH) return '';
  const tag = el.tagName.toLowerCase();

  if (STRIP_WITH_CONTENT_TAGS.has(tag)) {
    return '';
  }

  // Unwrap disallowed non-dangerous tags, preserving safe text/children
  if (!ALLOWED_TAGS.has(tag)) {
    return serializeChildren(el.childNodes, parentTag, depth + 1);
  }

  // Enforce checkbox-only <input> inside <li>
  if (tag === 'input') {
    const type = (getAttr(el, 'type') ?? '').toLowerCase();
    if (type !== 'checkbox' || parentTag !== 'li') {
      return '';
    }
  }

  // Enforce iframe allowlist + mandatory sandbox & referrerpolicy
  if (tag === 'iframe') {
    const safeSrc = sanitizeUrl(getAttr(el, 'src') ?? '', 'iframe');
    if (!safeSrc) return '';
    const attrs: string[] = [`src="${escapeAttr(safeSrc)}"`];
    for (const attr of el.attrs) {
      const name = attr.name.toLowerCase();
      if (name === 'src' || name === 'sandbox' || name === 'referrerpolicy') continue;
      if (!isAllowedAttrForTag(tag, name)) continue;
      const val = sanitizeAttrValue(tag, name, attr.value);
      if (val !== null) attrs.push(`${name}="${escapeAttr(val)}"`);
    }
    attrs.push(`sandbox="${SAFE_IFRAME_SANDBOX}"`);
    attrs.push(`referrerpolicy="${SAFE_IFRAME_REFERRER}"`);
    return `<iframe ${attrs.join(' ')}></iframe>`;
  }

  const seenAttrs = new Set<string>();
  const attrsOut: string[] = [];
  let hasTargetBlank = false;
  let relValue = '';

  for (const attr of el.attrs) {
    const name = attr.name.toLowerCase();
    if (seenAttrs.has(name)) continue;
    seenAttrs.add(name);
    if (!isAllowedAttrForTag(tag, name)) continue;
    const val = sanitizeAttrValue(tag, name, attr.value);
    if (val === null) continue;

    if (tag === 'a' && name === 'target' && val === '_blank') {
      hasTargetBlank = true;
    }
    if (tag === 'a' && name === 'rel') {
      relValue = val;
      continue;
    }
    if (val === '' && (name === 'checked' || name === 'disabled' || name === 'open' || name === 'controls' || name === 'loop' || name === 'muted' || name === 'autoplay' || name === 'playsinline')) {
      attrsOut.push(name);
    } else {
      attrsOut.push(`${name}="${escapeAttr(val)}"`);
    }
  }

  if (tag === 'input') {
    if (!seenAttrs.has('type')) attrsOut.unshift('type="checkbox"');
  }

  if (tag === 'a') {
    if (hasTargetBlank) {
      const relSet = new Set(relValue.split(/\s+/).filter(Boolean));
      relSet.add('noopener');
      relSet.add('noreferrer');
      attrsOut.push(`rel="${escapeAttr(Array.from(relSet).join(' '))}"`);
    } else if (relValue) {
      attrsOut.push(`rel="${escapeAttr(relValue)}"`);
    }
  }

  const openTag = attrsOut.length > 0 ? `<${tag} ${attrsOut.join(' ')}>` : `<${tag}>`;
  if (VOID_TAGS.has(tag)) return openTag;
  const inner = serializeChildren(el.childNodes, tag, depth + 1);
  return `${openTag}${inner}</${tag}>`;
}

function serializeChildren(children: ChildNode[], parentTag: string | null, depth: number): string {
  if (depth > MAX_HTML_DEPTH) return '';
  let out = '';
  for (const child of children) {
    if (isTextNode(child)) {
      out += escapeHtml(child.value);
    } else if (isElement(child)) {
      out += serializeElement(child, parentTag, depth);
    }
    // Comments, document types, etc. are dropped unconditionally.
  }
  return out;
}

/**
 * Real HTML5-spec Node SSR sanitizer backed by `parse5` + canonical Authorly allowlists.
 * Zero regex tokenizer edge cases — handles malformed comments, rawtext, auto-closing tags, and mXSS cleanly.
 */
export function sanitizeHtmlServer(html: string): string {
  if (!html) return '';
  const fragment = parseFragment(html);
  return serializeChildren(fragment.childNodes, null, 0);
}

/**
 * Exposes `parse5` fragment parsing so server-side HTML -> AuthorlyDocument parsing shares HTML5 semantics.
 */
export { parseFragment };
