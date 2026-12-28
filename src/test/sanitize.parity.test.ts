// @vitest-environment node
import { describe, expect, it } from 'vitest';
// @ts-expect-error jsdom does not ship bundled TypeScript types
import { JSDOM } from 'jsdom';
import { sanitizeHtml, sanitizeJsonDataAttr, sanitizeUrl } from '../core';
import { sanitizeHtmlServer } from '../server';

const ATTACK_CORPUS = [
  '<script>alert(1)</script><p>Safe</p>',
  '<img src=x onerror="alert(1)" alt="ok">',
  '<a href="javascript:alert(1)">Bad</a>',
  '<a href="https://example.com" target="_blank">Good</a>',
  '<iframe src="https://evil.example/embed"></iframe>',
  '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>',
  '<input type="text" value="phish"><ul><li><input type="checkbox" checked>Task</li></ul>',
  '<p style="color: red; width: 999999px; background-image: url(javascript:alert(1))">Styled</p>',
  '<!-- malformed --!><svg><script>alert(1)</script></svg><p>After</p>',
  '<img src="data:image/svg+xml;base64,PHN2Zz4=" alt="svg">',
];

describe('parse5 SSR vs DOMPurify Browser Sanitizer Parity', () => {
  it('enforces identical security invariants across SSR parse5 and browser DOMPurify', () => {
    const dom = new JSDOM('<!doctype html><html><body></body></html>');
    const win = dom.window as unknown as Window;

    for (const payload of ATTACK_CORPUS) {
      const ssr = sanitizeHtmlServer(payload);
      const browser = sanitizeHtml(payload, { window: win });

      for (const out of [ssr, browser]) {
        expect(out.toLowerCase()).not.toContain('<script');
        expect(out.toLowerCase()).not.toContain('onerror=');
        expect(out.toLowerCase()).not.toContain('javascript:');
        expect(out.toLowerCase()).not.toContain('evil.example');
        expect(out.toLowerCase()).not.toContain('type="text"');
        expect(out.toLowerCase()).not.toContain('<svg');
        expect(out.toLowerCase()).not.toContain('999999px');
      }

      if (payload.includes('youtube.com')) {
        expect(ssr).toContain('sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"');
        expect(browser).toContain('sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"');
      }
      if (payload.includes('target="_blank"')) {
        expect(ssr).toContain('noopener');
        expect(browser).toContain('noopener');
      }
    }
  });

  it('strips prototype pollution keys and rejects oversized JSON attrs', () => {
    const raw = '{"safe":1,"__proto__":{"polluted":true},"constructor":{"bad":1}}';
    const cleaned = sanitizeJsonDataAttr(raw, 1024);
    expect(cleaned).toBe('{"safe":1}');
    expect(sanitizeJsonDataAttr('x'.repeat(2048), 512)).toBe('');
    expect(sanitizeUrl('data:image/svg+xml;base64,AAAA', 'image')).toBe('');
  });
});
