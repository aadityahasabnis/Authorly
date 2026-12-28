import type { DocumentMeta } from '../core/model/types';

export interface ParsedFrontmatter {
  meta: DocumentMeta;
  body: string;
}

/**
 * Minimal, dependency-free YAML frontmatter extractor for Markdown documents.
 * Supports string fields, arrays (`tags: [a, b]` or dashed lines), and custom metadata keys.
 */
export function parseFrontmatter(markdown: string): ParsedFrontmatter {
  const normalized = markdown.replace(/\r\n?/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { meta: {}, body: normalized };
  }
  const endIdx = normalized.indexOf('\n---\n', 4);
  const eofEnd = endIdx === -1 && normalized.endsWith('\n---') ? normalized.length - 4 : endIdx;
  if (eofEnd === -1) {
    return { meta: {}, body: normalized };
  }

  const rawYaml = normalized.slice(4, eofEnd);
  const body = normalized.slice(eofEnd === endIdx ? eofEnd + 5 : normalized.length).replace(/^\n+/, '');
  const meta: DocumentMeta = {};
  const custom: Record<string, string> = {};
  let activeArrayKey: string | null = null;
  let tags: string[] = [];

  for (const line of rawYaml.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (activeArrayKey === 'tags' && trimmed.startsWith('- ')) {
      tags.push(unquote(trimmed.slice(2).trim()));
      continue;
    }
    activeArrayKey = null;

    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim();
    const val = line.slice(colon + 1).trim();

    if (key === 'tags') {
      if (!val) {
        activeArrayKey = 'tags';
        continue;
      }
      if (val.startsWith('[') && val.endsWith(']')) {
        tags = val
          .slice(1, -1)
          .split(',')
          .map((t) => unquote(t.trim()))
          .filter(Boolean);
      } else {
        tags = val
          .split(',')
          .map((t) => unquote(t.trim()))
          .filter(Boolean);
      }
      continue;
    }

    const cleanVal = unquote(val);
    switch (key) {
      case 'title':
        meta.title = cleanVal;
        break;
      case 'description':
        meta.description = cleanVal;
        break;
      case 'slug':
        meta.slug = cleanVal;
        break;
      case 'coverImage':
      case 'cover':
        meta.coverImage = cleanVal;
        break;
      case 'author':
        meta.author = cleanVal;
        break;
      case 'publishDate':
      case 'date':
        meta.publishDate = cleanVal;
        break;
      case 'canonicalUrl':
        meta.canonicalUrl = cleanVal;
        break;
      default:
        custom[key] = cleanVal;
    }
  }

  if (tags.length > 0) meta.tags = tags;
  if (Object.keys(custom).length > 0) meta.custom = custom;
  return { meta, body };
}

function unquote(value: string): string {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1).replace(/\\"/g, '"');
  }
  return value;
}

export function serializeFrontmatter(meta?: DocumentMeta): string {
  if (!meta) return '';
  const lines: string[] = [];
  const pushStr = (k: string, v?: string) => {
    if (v && v.trim()) {
      const escaped = v.replace(/"/g, '\\"');
      lines.push(`${k}: "${escaped}"`);
    }
  };
  pushStr('title', meta.title);
  pushStr('description', meta.description);
  pushStr('slug', meta.slug);
  if (meta.tags && meta.tags.length > 0) {
    lines.push(`tags: [${meta.tags.map((t) => `"${t.replace(/"/g, '\\"')}"`).join(', ')}]`);
  }
  pushStr('coverImage', meta.coverImage);
  pushStr('author', meta.author);
  pushStr('publishDate', meta.publishDate);
  pushStr('canonicalUrl', meta.canonicalUrl);
  if (meta.custom) {
    for (const [k, v] of Object.entries(meta.custom)) {
      pushStr(k, v);
    }
  }
  return lines.length > 0 ? `---\n${lines.join('\n')}\n---\n\n` : '';
}
