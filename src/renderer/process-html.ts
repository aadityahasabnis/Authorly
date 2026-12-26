/**
 * SSR-safe HTML processor for Authorly rendered output.
 * Pure TypeScript + Prism module (zero React dependency).
 *
 * Uses DOMParser in browser environments and a deterministic allowlist-safe
 * token-stack transformer in Node/SSR (replacing brittle nested-tag regexes).
 */

import { Prism, normalizeTokens, themes } from 'prism-react-renderer';
import { sanitizeHtml, sanitizeUrl, escapeHtmlText } from '../serialization/sanitize';
import { CALLOUT_ICONS } from '../blocks/rich/callout';
import type { CalloutType } from '../core/types';

/** Options for processHtml */
export interface ProcessHtmlOptions {
  /** Wrap code blocks with a toolbar (mac dots, language label, copy button). Default: true */
  enableCodeCopy?: boolean;
  /** Add cbr-checked-item class to completed checklist items. Default: true */
  enableChecklistStyles?: boolean;
  /** Add id attributes to headings for anchor navigation. Default: true */
  enableHeadingIds?: boolean;
  /**
   * When true, syntax-highlight code blocks using Prism (same engine as AuthorlyRenderer).
   * Pass darkMode to select Night Owl (dark) or GitHub (light) theme. Default: false
   */
  enableSyntaxHighlighting?: boolean;
  /** Select Night Owl (dark) or GitHub (light) syntax theme. Default: false */
  darkMode?: boolean;
  /** @internal — used by AuthorlyRenderer to leave code blocks for React handling */
  _skipCodeBlocks?: boolean;
}

const EDITOR_ONLY_CLASSES = [
  'cb-image-controls',
  'cb-image-placeholder',
  'cb-image-uploading',
  'cb-image-error',
  'cb-image-alt-editor',
  'cb-video-placeholder',
  'cb-image-resize-handle',
  'cb-callout-type-selector',
  'cb-excalidraw-edit-btn',
  'cb-excalidraw-placeholder',
  'cb-excalidraw-error',
  'cb-link-preview-actions',
  'cb-link-preview-loading',
  'cb-table-controls',
] as const;

const EDITOR_ONLY_CLASS_SET = new Set<string>(EDITOR_ONLY_CLASSES);
const EDITOR_ONLY_SELECTOR = EDITOR_ONLY_CLASSES.map((c) => `.${c}`).join(', ');
const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'source', 'col']);

const LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  html: 'markup',
  xml: 'markup',
  svg: 'markup',
  yml: 'yaml',
  md: 'markdown',
  cs: 'csharp',
  'c++': 'cpp',
};

const COPY_ICON_SVG =
  '<svg aria-hidden="true" width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">' +
  '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" ' +
  'd="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3"/>' +
  '</svg>';

/**
 * Resolve a raw language string to its Prism grammar key.
 */
export function resolvePrismLanguage(rawLanguage: string | null | undefined): string {
  const key = (rawLanguage || '').trim().toLowerCase();
  if (!key) return '';
  return LANGUAGE_ALIASES[key] || key;
}

/**
 * Look up a Prism grammar safely without `any`.
 */
export function getPrismGrammar(rawLanguage: string | null | undefined): Prism.Grammar | null {
  const key = resolvePrismLanguage(rawLanguage);
  if (!key) return null;
  const languages = Prism.languages as Record<string, unknown>;
  const candidate = languages[key];
  return candidate && typeof candidate === 'object' ? (candidate as Prism.Grammar) : null;
}

/**
 * Extract normalized code language from `<pre>` and/or nested `<code>`.
 */
export function extractCodeLanguage(
  preAttrs: { get: (name: string) => string | null },
  codeAttrs: { get: (name: string) => string | null } | null,
): string {
  const preLang = preAttrs.get('data-language');
  if (preLang) return preLang;

  const codeLangAttr = codeAttrs?.get('data-language');
  if (codeLangAttr) return codeLangAttr;

  const codeClass = codeAttrs?.get('class') || '';
  const match = codeClass.match(/(?:^|\s)language-([a-zA-Z0-9_+-]+)/);
  if (match?.[1]) return match[1];

  return '';
}

function getTrustedCalloutIcon(rawType: string | null | undefined): string {
  const key = (rawType || 'info').trim().toLowerCase() as CalloutType;
  return Object.prototype.hasOwnProperty.call(CALLOUT_ICONS, key)
    ? CALLOUT_ICONS[key]
    : CALLOUT_ICONS.info;
}

function isExternalUrl(safeHref: string): boolean {
  return /^https?:\/\//i.test(safeHref) || safeHref.startsWith('//');
}

function decodeHtmlEntities(str: string): string {
  return str.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|#39|#039|apos|nbsp);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith('#x')) {
      const code = parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    if (lower.startsWith('#')) {
      const code = parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    switch (lower) {
      case 'amp': return '&';
      case 'lt': return '<';
      case 'gt': return '>';
      case 'quot': return '"';
      case 'apos': return "'";
      case 'nbsp': return ' ';
      default: return match;
    }
  });
}

/**
 * Shared heading-ID assignment used by both `processHtml()` and `AuthorlyTOC`
 * so duplicate explicit IDs and auto-generated `heading-N` indices never invert or diverge.
 */
export function assignHeadingIds(
  explicitIds: Array<string | null>,
  existingOtherIds: Iterable<string> = [],
): string[] {
  const used = new Set<string>();
  for (const id of existingOtherIds) {
    if (id) used.add(id);
  }

  // First pass: assign/deduplicate explicit heading IDs (reserving them so auto IDs skip them)
  const resolved: string[] = new Array(explicitIds.length).fill('');
  const explicitCounts = new Map<string, number>();

  for (let i = 0; i < explicitIds.length; i++) {
    const raw = explicitIds[i]?.trim();
    if (!raw) continue;

    let candidate = raw;
    if (used.has(candidate)) {
      let count = explicitCounts.get(raw) ?? 1;
      candidate = `${raw}-${count}`;
      while (used.has(candidate)) {
        count++;
        candidate = `${raw}-${count}`;
      }
      explicitCounts.set(raw, count + 1);
    } else {
      explicitCounts.set(raw, 1);
    }
    used.add(candidate);
    resolved[i] = candidate;
  }

  // Second pass: assign sequential `heading-N` for headings without explicit IDs
  let autoIndex = 0;
  for (let i = 0; i < explicitIds.length; i++) {
    if (resolved[i]) continue;
    let candidate = `heading-${autoIndex++}`;
    while (used.has(candidate)) {
      candidate = `heading-${autoIndex++}`;
    }
    used.add(candidate);
    resolved[i] = candidate;
  }

  return resolved;
}

// --- Syntax highlighting helpers (shared by DOM + SSR paths) ---

type TokenStyleMap = Map<string, { color?: string; fontStyle?: string; fontWeight?: string }>;

function buildTokenStyleMap(theme: typeof themes.nightOwl): TokenStyleMap {
  const map: TokenStyleMap = new Map();
  for (const { types, style } of theme.styles) {
    const s = {
      color: style.color as string | undefined,
      fontStyle: style.fontStyle as string | undefined,
      fontWeight: style.fontWeight as string | undefined,
    };
    for (const type of types) {
      const existing = map.get(type) || {};
      map.set(type, { ...existing, ...s });
    }
  }
  return map;
}

function getTokenInlineStyle(types: string[], map: TokenStyleMap): string {
  let color: string | undefined;
  let fontStyle: string | undefined;
  let fontWeight: string | undefined;
  for (const type of types) {
    const s = map.get(type);
    if (s) {
      color = s.color ?? color;
      fontStyle = s.fontStyle ?? fontStyle;
      fontWeight = s.fontWeight ?? fontWeight;
    }
  }
  const parts: string[] = [];
  if (color) parts.push(`color:${color}`);
  if (fontStyle) parts.push(`font-style:${fontStyle}`);
  if (fontWeight) parts.push(`font-weight:${fontWeight}`);
  return parts.join(';');
}

function buildCopyButtonHtml(index?: number): string {
  const indexAttr = typeof index === 'number' ? ` data-code-index="${index}"` : '';
  return (
    `<button type="button" class="cbr-code-copy"${indexAttr} aria-label="Copy code">` +
    COPY_ICON_SVG +
    '<span class="cbr-code-copy-label">Copy</span>' +
    '</button>'
  );
}

/**
 * Generate a full `.cbr-code-wrapper` HTML string with Prism syntax highlighting.
 */
export function generateHighlightedCodeHtml(
  rawCode: string,
  language: string,
  darkMode: boolean,
  enableCopy: boolean,
  index?: number,
): string {
  const theme = darkMode ? themes.nightOwl : themes.github;
  const tokenStyleMap = buildTokenStyleMap(theme);
  const plainColor = (theme.plain as { color?: string }).color || (darkMode ? '#d6deeb' : '#393a34');
  const trimmedCode = rawCode.trim();
  const grammar = getPrismGrammar(language);

  let innerHtml: string;
  if (grammar) {
    try {
      const rawTokens = Prism.tokenize(trimmedCode, grammar);
      const lines = normalizeTokens(rawTokens as Parameters<typeof normalizeTokens>[0]);
      innerHtml = lines
        .map((line, i) => {
          const cells = line
            .map((token) => {
              const inlineStyle = getTokenInlineStyle(token.types, tokenStyleMap);
              const content = escapeHtmlText(token.content);
              return inlineStyle ? `<span style="${inlineStyle}">${content}</span>` : content;
            })
            .join('');
          return `<span class="cbr-code-line"><span class="cbr-code-line-num">${i + 1}</span><span class="cbr-code-line-content">${cells}</span></span>`;
        })
        .join('');
    } catch {
      innerHtml = escapeHtmlText(trimmedCode);
    }
  } else {
    innerHtml = escapeHtmlText(trimmedCode);
  }

  const normalizedLang = language && language !== 'text' && language !== 'plain' ? language : '';
  const dataCode = escapeHtmlText(rawCode);
  const dataLangAttr = normalizedLang ? ` data-language="${escapeHtmlText(normalizedLang)}"` : '';

  return (
    `<div class="cbr-code-wrapper" data-code="${dataCode}"${dataLangAttr}>` +
      '<div class="cbr-code-toolbar">' +
        '<div class="cbr-code-toolbar-left">' +
          '<div class="cbr-code-dots">' +
            '<span class="cbr-code-dot cbr-code-dot-red"></span>' +
            '<span class="cbr-code-dot cbr-code-dot-yellow"></span>' +
            '<span class="cbr-code-dot cbr-code-dot-green"></span>' +
          '</div>' +
          (normalizedLang ? `<span class="cbr-code-lang">${escapeHtmlText(normalizedLang)}</span>` : '') +
        '</div>' +
        (enableCopy ? buildCopyButtonHtml(index) : '') +
      '</div>' +
      `<pre class="cbr-code-block"${dataLangAttr}>` +
        `<code class="cbr-code-table" style="color:${plainColor}">${innerHtml}</code>` +
      '</pre>' +
    '</div>'
  );
}

function buildPlainCodeWrapperHtml(
  rawCode: string,
  language: string,
  index: number,
): string {
  const displayLang = language || 'Code';
  const dataCode = escapeHtmlText(rawCode);
  const dataLangAttr = language ? ` data-language="${escapeHtmlText(language)}"` : '';

  return (
    `<div class="cbr-code-wrapper" data-code="${dataCode}"${dataLangAttr}>` +
      '<div class="cbr-code-toolbar">' +
        '<div class="cbr-code-toolbar-left">' +
          '<div class="cbr-code-dots">' +
            '<span class="cbr-code-dot cbr-code-dot-red"></span>' +
            '<span class="cbr-code-dot cbr-code-dot-yellow"></span>' +
            '<span class="cbr-code-dot cbr-code-dot-green"></span>' +
          '</div>' +
          `<span class="cbr-code-lang">${escapeHtmlText(displayLang)}</span>` +
        '</div>' +
        buildCopyButtonHtml(index) +
      '</div>' +
      `<pre class="cbr-code-block"${dataLangAttr}><code>${escapeHtmlText(rawCode)}</code></pre>` +
    '</div>'
  );
}

// --- DOMParser implementation (browser) ---
function processHtmlDom(html: string, options: Required<ProcessHtmlOptions>): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Remove editor-only elements before heading/code/checklist processing
  doc.querySelectorAll(EDITOR_ONLY_SELECTOR).forEach((el) => el.remove());

  if (options.enableHeadingIds) {
    const headingEls = Array.from(doc.querySelectorAll('h1, h2, h3, h4, h5, h6'));
    const headingIdSet = new Set<HTMLElement>(headingEls as HTMLElement[]);
    const otherIds: string[] = [];
    doc.querySelectorAll('[id]').forEach((el) => {
      if (el.id && !headingIdSet.has(el as HTMLElement)) {
        otherIds.push(el.id);
      }
    });
    const assigned = assignHeadingIds(
      headingEls.map((h) => h.id || null),
      otherIds,
    );
    headingEls.forEach((heading, idx) => {
      heading.id = assigned[idx];
    });
  }

  // Enhance code blocks unless AuthorlyRenderer handles them in React
  if (!options._skipCodeBlocks) {
    doc.querySelectorAll('pre').forEach((pre, index) => {
      if (pre.parentElement?.classList.contains('cbr-code-wrapper')) return;

      const code = pre.querySelector('code');
      const codeContent = code?.textContent || pre.textContent || '';
      const language = extractCodeLanguage(
        { get: (name) => pre.getAttribute(name) },
        code ? { get: (name) => code.getAttribute(name) } : null,
      );

      if (options.enableSyntaxHighlighting) {
        const tempDiv = doc.createElement('div');
        tempDiv.innerHTML = generateHighlightedCodeHtml(
          codeContent,
          language,
          options.darkMode,
          options.enableCodeCopy,
          index,
        );
        const generatedWrapper = tempDiv.firstElementChild;
        if (generatedWrapper) pre.replaceWith(generatedWrapper);
        return;
      }

      if (!options.enableCodeCopy) return;

      const tempDiv = doc.createElement('div');
      tempDiv.innerHTML = buildPlainCodeWrapperHtml(codeContent, language, index);
      const wrapper = tempDiv.firstElementChild;
      if (wrapper) pre.replaceWith(wrapper);
    });
  }

  // Checklist items — only match direct checkbox ownership (not nested child items)
  if (options.enableChecklistStyles) {
    doc.querySelectorAll('li').forEach((li) => {
      const directCheckbox = li.querySelector(
        ':scope > input[type="checkbox"], :scope > div > input[type="checkbox"]',
      ) as HTMLInputElement | null;
      if (directCheckbox && (directCheckbox.checked || directCheckbox.hasAttribute('checked'))) {
        li.classList.add('cbr-checked-item');
      }
    });
  }

  // Restore trusted internal Lucide SVG callout icons (aside, div[data-callout-type], or .cb-callout)
  doc.querySelectorAll('aside[data-callout-type], div[data-callout-type], .cb-callout[data-callout-type]').forEach((callout) => {
    const trustedIconSvg = getTrustedCalloutIcon(callout.getAttribute('data-callout-type'));
    const icon = callout.querySelector('.cb-callout-icon, [data-callout-icon]');
    if (icon) {
      icon.innerHTML = trustedIconSvg;
      icon.removeAttribute('role');
      icon.removeAttribute('tabindex');
      icon.removeAttribute('aria-haspopup');
      icon.removeAttribute('aria-expanded');
      icon.removeAttribute('aria-label');
      icon.removeAttribute('title');
    }
  });

  // Links: validate protocols; only add target="_blank" to external http/https/protocol-relative URLs
  doc.querySelectorAll('a[href]').forEach((anchor) => {
    const a = anchor as HTMLAnchorElement;
    const rawHref = a.getAttribute('href') || '';
    const safeHref = sanitizeUrl(rawHref, 'link');
    if (!safeHref) {
      a.removeAttribute('href');
      return;
    }
    a.setAttribute('href', safeHref);
    if (!a.getAttribute('target') && isExternalUrl(safeHref)) {
      a.setAttribute('target', '_blank');
    }
    if (a.getAttribute('target') === '_blank') {
      const relSet = new Set((a.getAttribute('rel') || '').split(/\s+/).filter(Boolean));
      relSet.add('noopener');
      relSet.add('noreferrer');
      a.setAttribute('rel', Array.from(relSet).join(' '));
    }
  });

  return doc.body.innerHTML;
}

// --- Deterministic token-stack transformer (SSR / Node.js) ---

interface ParsedAttr {
  name: string;
  value: string;
  booleanOnly: boolean;
}

function parseSanitizedAttrs(attrString: string): ParsedAttr[] {
  const attrs: ParsedAttr[] = [];
  let i = 0;
  const len = attrString.length;

  while (i < len) {
    while (i < len && /\s/.test(attrString[i])) i++;
    if (i >= len) break;

    const nameStart = i;
    while (i < len && !/[\s=/>]/.test(attrString[i])) i++;
    const name = attrString.slice(nameStart, i).toLowerCase();
    if (!name) {
      i++;
      continue;
    }

    while (i < len && /\s/.test(attrString[i])) i++;
    if (i < len && attrString[i] === '=') {
      i++;
      while (i < len && /\s/.test(attrString[i])) i++;
      let value: string;
      if (i < len && (attrString[i] === '"' || attrString[i] === "'")) {
        const quote = attrString[i++];
        const valStart = i;
        while (i < len && attrString[i] !== quote) i++;
        value = attrString.slice(valStart, i);
        if (i < len && attrString[i] === quote) i++;
      } else {
        const valStart = i;
        while (i < len && !/[\s>]/.test(attrString[i])) i++;
        value = attrString.slice(valStart, i);
      }
      attrs.push({ name, value, booleanOnly: false });
    } else {
      attrs.push({ name, value: '', booleanOnly: true });
    }
  }

  return attrs;
}

function serializeAttrs(attrs: ParsedAttr[]): string {
  if (attrs.length === 0) return '';
  return (
    ' ' +
    attrs
      .map((a) => (a.booleanOnly ? a.name : `${a.name}="${a.value}"`))
      .join(' ')
  );
}

function getAttr(attrs: ParsedAttr[], name: string): string | null {
  const found = attrs.find((a) => a.name === name);
  return found ? (found.booleanOnly ? '' : found.value) : null;
}

function hasAttr(attrs: ParsedAttr[], name: string): boolean {
  return attrs.some((a) => a.name === name);
}

function setAttr(attrs: ParsedAttr[], name: string, value: string): void {
  const found = attrs.find((a) => a.name === name);
  if (found) {
    found.value = value;
    found.booleanOnly = false;
  } else {
    attrs.push({ name, value, booleanOnly: false });
  }
}

function removeAttr(attrs: ParsedAttr[], name: string): void {
  const idx = attrs.findIndex((a) => a.name === name);
  if (idx !== -1) attrs.splice(idx, 1);
}

function hasAnyClass(attrs: ParsedAttr[], classSet: Set<string>): boolean {
  const cls = getAttr(attrs, 'class');
  if (!cls) return false;
  return cls.split(/\s+/).some((c) => classSet.has(c));
}

function hasClass(attrs: ParsedAttr[], className: string): boolean {
  const cls = getAttr(attrs, 'class');
  if (!cls) return false;
  return cls.split(/\s+/).includes(className);
}

function addClass(attrs: ParsedAttr[], className: string): void {
  const cls = getAttr(attrs, 'class');
  if (!cls) {
    setAttr(attrs, 'class', className);
    return;
  }
  const parts = cls.split(/\s+/).filter(Boolean);
  if (!parts.includes(className)) {
    parts.push(className);
    setAttr(attrs, 'class', parts.join(' '));
  }
}

interface OpenFrame {
  tag: string;
  calloutType: string | null;
  isCalloutIcon: boolean;
  isSkippedRoot: boolean;
  liOutIndex: number | null;
  liAttrs: ParsedAttr[] | null;
  liChecked: boolean;
}

function processHtmlTokenized(html: string, options: Required<ProcessHtmlOptions>): string {
  // First pass: assign heading IDs identically to the DOM path & AuthorlyTOC
  const headingTagScan = /<h([1-6])(\s[^>]*)?>/gi;
  const headingExplicitIds: Array<string | null> = [];
  let hScanMatch: RegExpExecArray | null;
  while ((hScanMatch = headingTagScan.exec(html)) !== null) {
    const attrStr = hScanMatch[2] || '';
    const idAttr = attrStr.match(/\bid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    headingExplicitIds.push(idAttr ? (idAttr[1] ?? idAttr[2] ?? idAttr[3] ?? null) : null);
  }
  const headingIdSet = new Set(headingExplicitIds.filter((v): v is string => Boolean(v)));
  const otherIds: string[] = [];
  const tagScan = /<[a-z][a-z0-9-]*\s[^>]*\bid="([^"]+)"/gi;
  let idMatch: RegExpExecArray | null;
  while ((idMatch = tagScan.exec(html)) !== null) {
    if (!headingIdSet.has(idMatch[1])) otherIds.push(idMatch[1]);
  }
  const assignedHeadingIds = options.enableHeadingIds
    ? assignHeadingIds(headingExplicitIds, otherIds)
    : [];

  let headingIdx = 0;
  let codeIdx = 0;
  const out: string[] = [];
  const stack: OpenFrame[] = [];
  let skipDepth = 0;
  let iconReplaceDepth = 0;
  let pendingCalloutIconSvg: string | null = null;

  let i = 0;
  const len = html.length;

  const currentCalloutType = (): string | null => {
    for (let k = stack.length - 1; k >= 0; k--) {
      if (stack[k].calloutType !== null) return stack[k].calloutType;
    }
    return null;
  };

  while (i < len) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      if (skipDepth === 0 && iconReplaceDepth === 0) {
        out.push(html.slice(i));
      }
      break;
    }

    if (lt > i && skipDepth === 0 && iconReplaceDepth === 0) {
      out.push(html.slice(i, lt));
    }

    const gt = html.indexOf('>', lt + 1);
    if (gt === -1) {
      if (skipDepth === 0 && iconReplaceDepth === 0) {
        out.push(html.slice(lt));
      }
      break;
    }

    const rawTagBody = html.slice(lt + 1, gt);
    i = gt + 1;

    // Closing tag
    if (rawTagBody.startsWith('/')) {
      const closeTag = rawTagBody.slice(1).trim().toLowerCase();
      if (stack.length === 0) continue;

      // Find matching frame (sanitized HTML is balanced, search from top safely)
      let matchIdx = -1;
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k].tag === closeTag) {
          matchIdx = k;
          break;
        }
      }
      if (matchIdx === -1) continue;

      while (stack.length > matchIdx) {
        const frame = stack.pop()!;
        if (frame.isSkippedRoot) {
          skipDepth = Math.max(0, skipDepth - 1);
          continue;
        }
        if (skipDepth > 0) continue;

        if (frame.isCalloutIcon) {
          iconReplaceDepth = Math.max(0, iconReplaceDepth - 1);
          if (iconReplaceDepth === 0 && pendingCalloutIconSvg !== null) {
            out.push(pendingCalloutIconSvg);
            pendingCalloutIconSvg = null;
          }
          out.push(`</${frame.tag}>`);
          continue;
        }

        if (iconReplaceDepth > 0) continue;

        if (frame.tag === 'li' && frame.liChecked && frame.liOutIndex !== null && frame.liAttrs) {
          addClass(frame.liAttrs, 'cbr-checked-item');
          out[frame.liOutIndex] = `<li${serializeAttrs(frame.liAttrs)}>`;
        }

        out.push(`</${frame.tag}>`);
      }
      continue;
    }

    // Opening tag
    const spaceMatch = rawTagBody.match(/^([a-z][a-z0-9]*)([\s\S]*)$/i);
    if (!spaceMatch) {
      if (skipDepth === 0 && iconReplaceDepth === 0) {
        out.push(`<${rawTagBody}>`);
      }
      continue;
    }

    const tag = spaceMatch[1].toLowerCase();
    const isVoid = VOID_TAGS.has(tag);
    const attrs = parseSanitizedAttrs(spaceMatch[2]);

    // Currently inside skipped editor-only subtree
    if (skipDepth > 0) {
      if (!isVoid) {
        stack.push({
          tag,
          calloutType: null,
          isCalloutIcon: false,
          isSkippedRoot: false,
          liOutIndex: null,
          liAttrs: null,
          liChecked: false,
        });
      }
      continue;
    }

    // Currently inside a callout icon whose content is being replaced with trusted SVG
    if (iconReplaceDepth > 0) {
      if (!isVoid) {
        stack.push({
          tag,
          calloutType: null,
          isCalloutIcon: false,
          isSkippedRoot: false,
          liOutIndex: null,
          liAttrs: null,
          liChecked: false,
        });
      }
      continue;
    }

    // Skip editor-only elements cleanly (balanced depth tracking handles nested divs!)
    if (hasAnyClass(attrs, EDITOR_ONLY_CLASS_SET)) {
      if (!isVoid) {
        skipDepth++;
        stack.push({
          tag,
          calloutType: null,
          isCalloutIcon: false,
          isSkippedRoot: true,
          liOutIndex: null,
          liAttrs: null,
          liChecked: false,
        });
      }
      continue;
    }

    // Intercept <pre> blocks when processing code blocks in SSR
    if (tag === 'pre' && !options._skipCodeBlocks) {
      // Find matching </pre>
      let depth = 1;
      const scan = i;
      let preCloseStart = -1;
      let preCloseEnd = -1;
      const preTagRegex = /<\/?pre\b[^>]*>/gi;
      preTagRegex.lastIndex = scan;
      let pm: RegExpExecArray | null;
      while ((pm = preTagRegex.exec(html)) !== null) {
        if (pm[0].startsWith('</')) {
          depth--;
          if (depth === 0) {
            preCloseStart = pm.index;
            preCloseEnd = pm.index + pm[0].length;
            break;
          }
        } else {
          depth++;
        }
      }

      if (preCloseStart !== -1) {
        const innerPre = html.slice(i, preCloseStart);
        i = preCloseEnd;

        const trimmedPre = innerPre.trim();
        const codeMatch = trimmedPre.match(/^<code([^>]*)>([\s\S]*)<\/code>$/i);
        const codeAttrs = codeMatch ? parseSanitizedAttrs(codeMatch[1]) : null;
        const encodedContent = codeMatch ? codeMatch[2] : innerPre;
        const rawCode = decodeHtmlEntities(encodedContent);
        const language = extractCodeLanguage(
          { get: (name) => getAttr(attrs, name) },
          codeAttrs ? { get: (name) => getAttr(codeAttrs, name) } : null,
        );
        const idx = codeIdx++;

        if (options.enableSyntaxHighlighting) {
          out.push(generateHighlightedCodeHtml(rawCode, language, options.darkMode, options.enableCodeCopy, idx));
          continue;
        }
        if (options.enableCodeCopy) {
          out.push(buildPlainCodeWrapperHtml(rawCode, language, idx));
          continue;
        }
        out.push(`<pre${serializeAttrs(attrs)}>${innerPre}</pre>`);
        continue;
      }
    }

    // Add/normalize heading IDs using shared parity logic
    if (options.enableHeadingIds && /^h[1-6]$/.test(tag)) {
      const assignedId = assignedHeadingIds[headingIdx++];
      if (assignedId) {
        setAttr(attrs, 'id', assignedId);
      }
    }

    // Links: validate protocols; only add target="_blank" to external URLs
    if (tag === 'a') {
      const rawHref = getAttr(attrs, 'href');
      if (rawHref !== null) {
        const safeHref = sanitizeUrl(decodeHtmlEntities(rawHref), 'link');
        if (!safeHref) {
          removeAttr(attrs, 'href');
        } else {
          setAttr(attrs, 'href', escapeHtmlText(safeHref));
          if (!hasAttr(attrs, 'target') && isExternalUrl(safeHref)) {
            setAttr(attrs, 'target', '_blank');
          }
          if (getAttr(attrs, 'target') === '_blank') {
            const existingRel = (getAttr(attrs, 'rel') || '').split(/\s+/).filter(Boolean);
            const relSet = new Set(existingRel);
            relSet.add('noopener');
            relSet.add('noreferrer');
            setAttr(attrs, 'rel', Array.from(relSet).join(' '));
          }
        }
      }
    }

    // Checklist direct ownership detection
    if (options.enableChecklistStyles && tag === 'input') {
      const inputType = (getAttr(attrs, 'type') || '').toLowerCase();
      if (inputType === 'checkbox' && hasAttr(attrs, 'checked')) {
        // Walk up skipping at most optional wrapper <div> to ensure direct ownership
        for (let k = stack.length - 1; k >= 0; k--) {
          if (stack[k].tag === 'li') {
            stack[k].liChecked = true;
            break;
          }
          if (stack[k].tag !== 'div') break;
        }
      }
    }

    // Callout container tracking (aside, div[data-callout-type], or .cb-callout[data-callout-type])
    const calloutTypeAttr =
      (tag === 'aside' || tag === 'div' || hasClass(attrs, 'cb-callout'))
        ? getAttr(attrs, 'data-callout-type')
        : null;

    // Callout icon restoration
    const activeCallout = currentCalloutType();
    const isIconEl =
      activeCallout !== null &&
      (hasClass(attrs, 'cb-callout-icon') || hasAttr(attrs, 'data-callout-icon'));

    if (isIconEl && !isVoid) {
      removeAttr(attrs, 'role');
      removeAttr(attrs, 'tabindex');
      removeAttr(attrs, 'aria-haspopup');
      removeAttr(attrs, 'aria-expanded');
      removeAttr(attrs, 'aria-label');
      removeAttr(attrs, 'title');
      out.push(`<${tag}${serializeAttrs(attrs)}>`);
      iconReplaceDepth++;
      pendingCalloutIconSvg = getTrustedCalloutIcon(activeCallout);
      stack.push({
        tag,
        calloutType: null,
        isCalloutIcon: true,
        isSkippedRoot: false,
        liOutIndex: null,
        liAttrs: null,
        liChecked: false,
      });
      continue;
    }

    const outIndex = out.length;
    out.push(`<${tag}${serializeAttrs(attrs)}>`);

    if (!isVoid) {
      stack.push({
        tag,
        calloutType: calloutTypeAttr,
        isCalloutIcon: false,
        isSkippedRoot: false,
        liOutIndex: tag === 'li' ? outIndex : null,
        liAttrs: tag === 'li' ? attrs : null,
        liChecked: false,
      });
    }
  }

  // Close any remaining frames cleanly
  while (stack.length > 0) {
    const frame = stack.pop()!;
    if (frame.isSkippedRoot) continue;
    if (frame.isCalloutIcon) {
      if (pendingCalloutIconSvg !== null) {
        out.push(pendingCalloutIconSvg);
        pendingCalloutIconSvg = null;
      }
      out.push(`</${frame.tag}>`);
      continue;
    }
    if (frame.tag === 'li' && frame.liChecked && frame.liOutIndex !== null && frame.liAttrs) {
      addClass(frame.liAttrs, 'cbr-checked-item');
      out[frame.liOutIndex] = `<li${serializeAttrs(frame.liAttrs)}>`;
    }
    out.push(`</${frame.tag}>`);
  }

  return out.join('');
}

/**
 * Transform raw editor HTML into sanitized, renderer-ready HTML.
 *
 * SSR-safe: uses DOMParser in browsers and a deterministic token-stack
 * transformer in Node.js (Next.js Server Components, API routes, etc.).
 */
export function processHtml(html: string, options: ProcessHtmlOptions = {}): string {
  if (!html) return '';
  const safeHtml = sanitizeHtml(html);
  if (!safeHtml) return '';

  const opts: Required<ProcessHtmlOptions> = {
    enableCodeCopy: options.enableCodeCopy ?? true,
    enableChecklistStyles: options.enableChecklistStyles ?? true,
    enableHeadingIds: options.enableHeadingIds ?? true,
    enableSyntaxHighlighting: options.enableSyntaxHighlighting ?? false,
    darkMode: options.darkMode ?? false,
    _skipCodeBlocks: options._skipCodeBlocks ?? false,
  };

  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    return processHtmlDom(safeHtml, opts);
  }
  return processHtmlTokenized(safeHtml, opts);
}
