import { Prism, type Language } from 'prism-react-renderer';
import { getCodeLanguageSpec } from './languages';

export interface HighlightToken {
  content: string;
  types: string[];
}

export interface HighlightLine {
  lineNumber: number;
  tokens: HighlightToken[];
  highlighted: boolean;
  diffKind?: 'add' | 'remove';
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/`/g, '&#96;');
}

/**
 * Parses highlight line specs like `"1, 3-5, 8"` into a Set of 1-based line numbers.
 */
export function parseHighlightLines(spec?: string | null): Set<number> {
  const set = new Set<number>();
  if (!spec) return set;
  const cleaned = spec.replace(/[{}]/g, '').trim();
  if (!cleaned) return set;

  for (const part of cleaned.split(',')) {
    const token = part.trim();
    if (!token) continue;
    const range = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const start = Math.max(1, Number(range[1]));
      const end = Math.min(10000, Number(range[2]));
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      for (let i = lo; i <= hi; i += 1) set.add(i);
    } else if (/^\d+$/.test(token)) {
      const num = Number(token);
      if (num >= 1 && num <= 10000) set.add(num);
    }
  }
  return set;
}

type PrismToken = string | { type: string; alias?: string | string[]; content: PrismToken | PrismToken[] };

function flattenToken(token: PrismToken, inheritedTypes: string[], out: HighlightToken[]): void {
  if (typeof token === 'string') {
    if (token.length > 0) {
      out.push({ content: token, types: inheritedTypes });
    }
    return;
  }
  const aliases = token.alias
    ? Array.isArray(token.alias)
      ? token.alias
      : [token.alias]
    : [];
  const nextTypes = [...inheritedTypes, token.type, ...aliases];
  if (typeof token.content === 'string') {
    out.push({ content: token.content, types: nextTypes });
  } else if (Array.isArray(token.content)) {
    for (const child of token.content) {
      flattenToken(child, nextTypes, out);
    }
  } else {
    flattenToken(token.content, nextTypes, out);
  }
}

/**
 * Shared Prism tokenizer used by BOTH the live Editor highlight overlay and SSR/React Renderer.
 * Never strips leading indentation on line 1 (fixes Python/YAML indentation corruption!).
 */
export function tokenizeCode(
  code: string,
  language?: string | null,
  options?: { highlightLines?: string; diff?: boolean }
): HighlightLine[] {
  const spec = getCodeLanguageSpec(language);
  const highlightedSet = parseHighlightLines(options?.highlightLines);
  const diffEnabled = options?.diff || spec.id === 'diff';

  // Preserve leading indentation; only remove trailing CR
  const normalizedCode = code.replace(/\r\n?/g, '\n');
  const rawLines = normalizedCode.split('\n');

  const grammar = (Prism.languages as Record<string, Prism.Grammar | undefined>)[spec.prism as Language];

  if (!grammar) {
    return rawLines.map((line, idx) => ({
      lineNumber: idx + 1,
      tokens: [{ content: line, types: ['plain'] }],
      highlighted: highlightedSet.has(idx + 1),
      diffKind: diffEnabled ? detectDiffKind(line) : undefined,
    }));
  }

  const allTokens = Prism.tokenize(normalizedCode, grammar) as PrismToken[];
  const flat: HighlightToken[] = [];
  for (const t of allTokens) flattenToken(t, [], flat);

  const lines: HighlightLine[] = [{ lineNumber: 1, tokens: [], highlighted: highlightedSet.has(1) }];
  for (const token of flat) {
    const parts = token.content.split('\n');
    for (let i = 0; i < parts.length; i += 1) {
      if (i > 0) {
        const nextNum = lines.length + 1;
        lines.push({
          lineNumber: nextNum,
          tokens: [],
          highlighted: highlightedSet.has(nextNum),
        });
      }
      if (parts[i].length > 0) {
        lines[lines.length - 1].tokens.push({ content: parts[i], types: token.types });
      }
    }
  }

  if (diffEnabled) {
    for (let i = 0; i < lines.length; i += 1) {
      lines[i].diffKind = detectDiffKind(rawLines[i] ?? '');
    }
  }

  return lines;
}

function detectDiffKind(line: string): 'add' | 'remove' | undefined {
  if (line.startsWith('+') && !line.startsWith('+++')) return 'add';
  if (line.startsWith('-') && !line.startsWith('---')) return 'remove';
  return undefined;
}

/**
 * Renders tokenized lines to safe escaped HTML spans using semantic `authorly-tok-*` classes.
 */
export function highlightCodeToHtml(
  code: string,
  language?: string | null,
  options?: { highlightLines?: string; diff?: boolean; lineNumbers?: boolean }
): string {
  const lines = tokenizeCode(code, language, options);
  const showNumbers = options?.lineNumbers ?? false;

  return lines
    .map((line) => {
      const classes = ['authorly-code-line'];
      if (line.highlighted) classes.push('authorly-code-line-highlighted');
      if (line.diffKind === 'add') classes.push('authorly-code-line-add');
      if (line.diffKind === 'remove') classes.push('authorly-code-line-remove');

      const inner = line.tokens
        .map((tok) => {
          const safe = escapeHtml(tok.content);
          if (tok.types.length === 0 || (tok.types.length === 1 && tok.types[0] === 'plain')) {
            return safe;
          }
          const tokClass = tok.types
            .filter((t) => /^[a-z0-9-]+$/i.test(t))
            .map((t) => `authorly-tok-${t}`)
            .join(' ');
          return tokClass ? `<span class="${tokClass}">${safe}</span>` : safe;
        })
        .join('');

      const gutter = showNumbers
        ? `<span class="authorly-code-line-num" aria-hidden="true">${line.lineNumber}</span>`
        : '';

      // Ensure empty lines still occupy height
      const body = inner.length > 0 ? inner : '\u200B';
      return `<span class="${classes.join(' ')}">${gutter}<span class="authorly-code-line-text">${body}</span></span>`;
    })
    .join('');
}

export function highlightOverlayHtml(code: string, language?: string | null): string {
  const lines = tokenizeCode(code, language);
  return (
    lines
      .map((line) =>
        line.tokens
          .map((tok) => {
            const safe = escapeHtml(tok.content);
            if (tok.types.length === 0 || (tok.types.length === 1 && tok.types[0] === 'plain')) {
              return safe;
            }
            const tokClass = tok.types
              .filter((t) => /^[a-z0-9-]+$/i.test(t))
              .map((t) => `authorly-tok-${t}`)
              .join(' ');
            return tokClass ? `<span class="${tokClass}">${safe}</span>` : safe;
          })
          .join('')
      )
      .join('\n') + (code.endsWith('\n') ? '\n' : '')
  );
}
