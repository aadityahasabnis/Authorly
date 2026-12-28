import { assignHeadingIds } from '../core/model/ids';
import { getBlockPlainText } from '../core/model/metrics';
import type { AuthorlyDocument, BlockNode } from '../core/model/types';
import { sanitizeHtml } from '../core/serialization/sanitize-browser';

export interface TocHeading {
  id: string;
  level: number;
  text: string;
  children: TocHeading[];
}

export interface FlatHeading {
  id: string;
  level: number;
  text: string;
}

export function extractHeadingsFromDocument(
  doc: AuthorlyDocument,
  options?: { minLevel?: number; maxLevel?: number }
): FlatHeading[] {
  const min = options?.minLevel ?? 1;
  const max = options?.maxLevel ?? 6;
  const raw: Array<{ level: number; text: string; id?: string }> = [];

  const visit = (blocks: BlockNode[]) => {
    for (const block of blocks) {
      if (block.type === 'heading' || block.type === 'toggleHeading') {
        const level = Math.min(6, Math.max(1, Number(block.attrs.level) || 2));
        const text =
          block.type === 'toggleHeading'
            ? String(block.attrs.title ?? '').trim()
            : getBlockPlainText(block).trim();
        if (text && level >= min && level <= max) {
          raw.push({
            level,
            text,
            id: typeof block.attrs.slug === 'string' ? block.attrs.slug : undefined,
          });
        }
      }
      if (block.children) visit(block.children);
    }
  };

  visit(doc.blocks);
  return assignHeadingIds(raw);
}

/**
 * SSR-safe heading extractor from HTML string (sanitized in browser; strips tags cleanly in Node).
 */
export function extractHeadingsFromHtml(
  html: string,
  options?: { minLevel?: number; maxLevel?: number }
): FlatHeading[] {
  if (!html) return [];
  const min = options?.minLevel ?? 1;
  const max = options?.maxLevel ?? 6;
  const raw: Array<{ level: number; text: string; id?: string }> = [];

  if (typeof DOMParser !== 'undefined') {
    const safe = sanitizeHtml(html);
    const dom = new DOMParser().parseFromString(safe, 'text/html');
    const nodes = dom.querySelectorAll('h1, h2, h3, h4, h5, h6');
    for (const el of Array.from(nodes)) {
      const level = Number(el.tagName[1]);
      const text = (el.textContent ?? '').trim();
      if (!text || level < min || level > max) continue;
      raw.push({ level, text, id: el.getAttribute('id') ?? undefined });
    }
  } else {
    const re = /<h([1-6])(?:\s+[^>]*?id=["']([^"']+)["'][^>]*)?[^>]*>([\s\S]*?)<\/h\1>/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const level = Number(m[1]);
      const text = m[3].replace(/<[^>]+>/g, '').trim();
      if (!text || level < min || level > max) continue;
      raw.push({ level, text, id: m[2] });
    }
  }

  return assignHeadingIds(raw);
}

export function buildTocTree(headings: FlatHeading[]): TocHeading[] {
  const root: TocHeading[] = [];
  const stack: TocHeading[] = [];

  for (const h of headings) {
    const node: TocHeading = { id: h.id, level: h.level, text: h.text, children: [] };
    while (stack.length > 0 && stack[stack.length - 1].level >= h.level) {
      stack.pop();
    }
    if (stack.length === 0) {
      root.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }
    stack.push(node);
  }
  return root;
}
