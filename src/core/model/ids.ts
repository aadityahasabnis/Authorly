let fallbackCounter = 0;

/**
 * Generates a CRDT-stable, URL-safe node identifier.
 * Uses `crypto.randomUUID()` when available, falling back to a monotonic counter + entropy.
 */
export function createNodeId(prefix = 'n'): string {
  const g = typeof globalThis !== 'undefined' ? globalThis : undefined;
  const cryptoObj = g?.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return `${prefix}_${cryptoObj.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  fallbackCounter = (fallbackCounter + 1) % 0xffffff;
  const ts = Date.now().toString(36);
  const cnt = fallbackCounter.toString(36).padStart(4, '0');
  const rand = Math.floor(Math.random() * 0xffff)
    .toString(36)
    .padStart(3, '0');
  return `${prefix}_${ts}${cnt}${rand}`;
}

/**
 * Unicode-aware heading slugifier (preserves CJK, Arabic, Cyrillic, Indic, Latin letters & digits).
 */
export function slugifyHeading(text: string): string {
  const normalized = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  const slug = normalized
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return slug || 'section';
}

export interface HeadingRef {
  level: number;
  text: string;
  id?: string;
}

/**
 * Stateless heading ID assignment with deterministic duplicate disambiguation (`intro`, `intro-2`, `intro-3`).
 * Zero module-global mutable state — safe across concurrent SSR requests and multiple editor instances.
 */
export function assignHeadingIds<T extends HeadingRef>(headings: T[]): (T & { id: string })[] {
  const counts = new Map<string, number>();
  const used = new Set<string>();

  return headings.map((heading) => {
    const rawBase =
      heading.id && heading.id.trim().length > 0
        ? slugifyHeading(heading.id)
        : slugifyHeading(heading.text);

    let candidate = rawBase;
    if (used.has(candidate)) {
      let n = (counts.get(rawBase) ?? 1) + 1;
      candidate = `${rawBase}-${n}`;
      while (used.has(candidate)) {
        n += 1;
        candidate = `${rawBase}-${n}`;
      }
      counts.set(rawBase, n);
    } else {
      counts.set(rawBase, 1);
    }
    used.add(candidate);
    return { ...heading, id: candidate };
  });
}
