// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  sanitizeHtml,
  sanitizeSrcset,
  sanitizeCssText,
  sanitizePaste,
  convertPlainTextToHtml,
  normalizeHtml,
  escapeHtmlText,
  TRUSTED_IFRAME_SANDBOX,
} from '../serialization/sanitize';
import { stripHtml, generateHeadingId } from '../utils/helpers';
import { generateCloudinarySrcset } from '../services/cloudinaryUpload';
import { CALLOUT_ICONS } from '../blocks/callout';
import { processHtml } from '../components/Renderer';

describe('Node SSR sanitization (no window/document)', () => {
  it('runs in a genuine DOM-less SSR environment', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
  });

  it('strips scripts, event handlers, comments, and nested/malformed XSS in SSR', () => {
    const payloads = [
      '<p>Hi</p><script>alert(1)</script>',
      '<custom-tag><script>alert(1)</script>Kept</custom-tag>',
      '<svg onload="alert(1)"><svg></svg><script>alert(2)</script></svg>',
      '<noscript><img src="x" onerror="alert(1)"></noscript>',
      '<img/src="https://example.com/a.png"/onerror=alert(1)>',
      '<<script>alert(1)//<</script>',
      '<!-- comment --><p onclick="evil()">Safe</p>',
    ];

    for (const payload of payloads) {
      const out = sanitizeHtml(payload);
      expect(out.toLowerCase()).not.toContain('<script');
      expect(out.toLowerCase()).not.toContain('<svg');
      expect(out.toLowerCase()).not.toContain('onerror');
      expect(out.toLowerCase()).not.toContain('onclick');
      expect(out.toLowerCase()).not.toContain('onload');
      expect(out.toLowerCase()).not.toContain('<!--');
    }

    expect(sanitizeHtml('<custom-tag><script>alert(1)</script>Kept</custom-tag>')).toContain('Kept');
    expect(sanitizeHtml('<<script>alert(1)//<</script>')).not.toContain('<script');
  });

  it('rejects dangerous URL protocols including entity-encoded and tab-obfuscated URLs in SSR', () => {
    const out = sanitizeHtml(
      [
        '<a href="&#106;avascript:alert(1)">bad1</a>',
        '<a href="java&#x09;script:alert(1)">bad2</a>',
        '<a href="vbscript:msgbox(1)">bad3</a>',
        '<a href="data:text/html,<script>alert(1)</script>">bad4</a>',
        '<img src="data:image/svg+xml;base64,PHN2Zz4=" alt="badimg">',
        '<img srcset="javascript:alert(1) 1x, https://example.com/ok.png 2x">',
        '<video src="javascript:alert(1)" poster="data:image/svg+xml;base64,PHN2Zz4=" controls></video>',
      ].join(''),
    );

    expect(out.toLowerCase()).not.toContain('javascript:');
    expect(out.toLowerCase()).not.toContain('vbscript:');
    expect(out.toLowerCase()).not.toContain('data:text/html');
    expect(out.toLowerCase()).not.toContain('data:image/svg+xml');
    expect(out).not.toContain('srcset=');
  });

  it('enforces YouTube/Vimeo/Dailymotion iframe allowlist and sandbox in SSR', () => {
    const evil = sanitizeHtml('<iframe src="https://evil.com/frame"><script>alert(1)</script></iframe>');
    expect(evil.toLowerCase()).not.toContain('<iframe');
    expect(evil.toLowerCase()).not.toContain('alert(1)');

    const good = sanitizeHtml(
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" srcdoc="<script>x</script>"><img src=x onerror=alert(1)></iframe>',
    );
    expect(good).toContain('<iframe');
    expect(good).toContain('src="https://www.youtube.com/embed/dQw4w9WgXcQ"');
    expect(good).toContain(`sandbox="${TRUSTED_IFRAME_SANDBOX}"`);
    expect(good).toContain('referrerpolicy="strict-origin-when-cross-origin"');
    expect(good.toLowerCase()).not.toContain('srcdoc');
    expect(good.toLowerCase()).not.toContain('onerror');
  });

  it('sanitizes CSS styles, enforces checkbox-only input, and preserves safe formatting in SSR', () => {
    const input = [
      '<h2>Heading</h2>',
      '<p><b>Bold</b> and <i>Italic</i></p>',
      '<span style="color: #2563eb; background: url(javascript:alert(1))">Blue</span>',
      '<a href="https://example.com" target="_blank">Safe</a>',
      '<input type="text" autofocus><input type="checkbox" checked>',
    ].join('');

    const out = sanitizeHtml(input);
    expect(out).toContain('<h2>Heading</h2>');
    expect(out).toContain('<strong>Bold</strong>');
    expect(out).toContain('<em>Italic</em>');
    expect(out).toContain('style="color: #2563eb"');
    expect(out.toLowerCase()).not.toContain('url(');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).not.toContain('type="text"');
    expect(out).toContain('type="checkbox"');
  });

  it('sanitizes processHtml, sanitizePaste, convertPlainTextToHtml, and normalizeHtml in SSR', () => {
    const ssrRendered = processHtml(
      '<p onclick="alert(1)">Hello</p><script>alert(2)</script><a href="javascript:alert(3)">Bad</a><pre data-language="js"><code>&lt;img src=x onerror=alert(1)&gt;</code></pre>',
      { enableCodeCopy: true, enableSyntaxHighlighting: true },
    );

    expect(ssrRendered.toLowerCase()).not.toContain('<script');
    expect(ssrRendered.toLowerCase()).not.toContain('onclick=');
    expect(ssrRendered.toLowerCase()).not.toContain('javascript:');
    expect(ssrRendered).toContain('Hello');
    expect(ssrRendered).toContain('cbr-code-copy');

    expect(escapeHtmlText('<script>"\'&</script>')).toBe(
      '&lt;script&gt;&quot;&#39;&amp;&lt;/script&gt;',
    );
    expect(convertPlainTextToHtml('<script>alert(1)</script>')).toBe(
      '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>',
    );

    const ssrClipboard = {
      getData: (type: string) =>
        type === 'text/html' ? '<p>Safe</p><script>alert(1)</script>' : '',
    } as unknown as DataTransfer;
    expect(sanitizePaste(ssrClipboard)).toBe('<p>Safe</p>');
    expect(normalizeHtml('<p>Ok</p><svg onload="alert(1)"></svg>')).toBe('<p>Ok</p>');
  });

  it('fixes stripHtml() and generateHeadingId() in DOM-less SSR environments', () => {
    expect(stripHtml('<img src=x onerror=alert(1)>')).toBe('');
    expect(stripHtml('<script>alert(1)</script>Safe <strong>text</strong>')).toBe('Safe text');
    expect(stripHtml('<p>Malformed <b>unclosed')).toBe('Malformed unclosed');
    expect(stripHtml('<p title="a > b">Hello &lt;world&gt; &amp; <em>you</em></p>')).toBe(
      'Hello <world> & you',
    );
    expect(generateHeadingId('<script>evil()</script>SSR Heading!')).toBe('ssr-heading');
  });

  it('handles HTML5 malformed comments, rawtext tags, self-closing non-void tags, duplicate attrs, and maxDepth DoS in SSR', () => {
    // Abrupt comments & bang comments
    const commentOut = sanitizeHtml(
      '<!--><img src="https://example.com/a.png" onerror="alert(1)"><!-- --><!---><script>alert(2)</script><!-- bang --!><p>After</p>',
    );
    expect(commentOut).toContain('<img src="https://example.com/a.png">');
    expect(commentOut).toContain('<p>After</p>');
    expect(commentOut.toLowerCase()).not.toContain('onerror');
    expect(commentOut.toLowerCase()).not.toContain('<script');

    // Legacy HTML5 rawtext/plaintext/MathML tags stripped with content
    const rawPayloads = [
      '<noembed><script>alert(1)</script></noembed>',
      '<noframes><img src=x onerror=alert(1)></noframes>',
      '<plaintext><script>alert(1)</script>',
      '<listing><img src=x onerror=alert(1)></listing>',
      '<math><mtext><table><mglyph><style><!--</style><img src=x onerror=alert(1)>',
    ];
    for (const payload of rawPayloads) {
      const out = sanitizeHtml(payload);
      expect(out.toLowerCase()).not.toContain('<script');
      expect(out.toLowerCase()).not.toContain('onerror');
      expect(out.toLowerCase()).not.toContain('<math');
    }

    // Non-void self-closing tags must remain balanced
    expect(sanitizeHtml('<div /><span>Inside</span>')).toBe('<div><span>Inside</span></div>');
    expect(sanitizeHtml('<b />Bold')).toBe('<strong>Bold</strong>');

    // Duplicate attributes enforce HTML5 first-wins rule
    expect(sanitizeHtml('<a href="javascript:alert(1)" href="https://good.com">Bad1</a>')).toBe(
      '<a>Bad1</a>',
    );
    expect(sanitizeHtml('<a href="https://good.com" href="javascript:alert(1)">Good1</a>')).toBe(
      '<a href="https://good.com">Good1</a>',
    );
    expect(
      sanitizeHtml(
        '<iframe src="https://evil.com" src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>',
      ),
    ).toBe('');

    // Deeply nested DoS input capped cleanly at maxDepth
    const deepInput = `${'<div>'.repeat(300)}Inner${'</div>'.repeat(300)}`;
    const deepOut = sanitizeHtml(deepInput, { maxDepth: 10 });
    expect(deepOut).toContain('Inner');
    expect((deepOut.match(/<div>/g) || []).length).toBe(10);
  });

  it('preserves Cloudinary srcset, image dimensions, CSS checks, and callout icons in SSR', () => {
    const cloudinarySrcset = generateCloudinarySrcset(
      'https://res.cloudinary.com/demo/image/upload/sample.jpg',
      [480, 768],
    );
    expect(sanitizeSrcset(cloudinarySrcset)).toBe(cloudinarySrcset);
    expect(sanitizeSrcset('data:image/png;base64,iVBORw0KGgo= 1x')).toBe(
      'data:image/png;base64,iVBORw0KGgo= 1x',
    );
    expect(sanitizeSrcset('data:image/svg+xml;base64,PHN2Zz4= 1x')).toBeNull();

    const imgOut = sanitizeHtml(
      `<img src="https://example.com/a.png" srcset="${cloudinarySrcset}" style="width: 300px; max-width: 100%; position: fixed; color: red">`,
    );
    expect(imgOut).toContain(`srcset="${cloudinarySrcset}"`);
    expect(imgOut).toContain('style="width: 300px; max-width: 100%"');
    expect(imgOut).not.toContain('position');
    expect(imgOut).not.toContain('color');

    expect(sanitizeCssText('color: red; width: u/*c*/rl(x)')).toBe('color: red');
    expect(sanitizeCssText('color: red/*')).toBe('');

    // Callout icon restored in SSR processHtml without allowing untrusted SVG
    const renderedCallout = processHtml(
      '<aside class="cb-callout" data-callout-type="error"><div class="cb-callout-icon-container"><div class="cb-callout-icon"><svg onload="alert(1)"></svg></div></div><div class="cb-callout-content"><div class="cb-callout-body"><p>Fail</p></div></div></aside><svg onload="alert(2)"></svg>',
    );
    expect(renderedCallout.toLowerCase()).not.toContain('onload');
    expect(renderedCallout).toContain(CALLOUT_ICONS.error);
    expect(renderedCallout).toContain('<p>Fail</p>');
  });

  it('maintains security and formatting parity between SSR tokenizer and DOMPurify (JSDOM window)', async () => {
    // @ts-expect-error jsdom does not ship TypeScript declarations in devDependencies
    const { JSDOM } = (await import('jsdom')) as {
      JSDOM: new (html: string) => {
        window: NonNullable<Parameters<typeof sanitizeHtml>[1]>['domWindow'];
      };
    };
    const domWindow = new JSDOM('').window;
    const corpus = [
      '<h2>Heading</h2><p><strong>Bold</strong> and <em>italic</em></p>',
      '<b onclick="alert(1)">Legacy</b><a href="javascript:alert(1)" href="https://example.com">x</a>',
      '<div /><span>Balanced</span>',
      '<iframe src="https://youtu.be/dQw4w9WgXcQ?t=45"></iframe>',
      '<aside class="cb-callout" data-callout-type="info"><div class="cb-callout-body"><p>Note</p></div></aside>',
    ];

    for (const html of corpus) {
      const ssrOut = sanitizeHtml(html);
      const domOut = sanitizeHtml(html, { domWindow });
      expect(ssrOut.toLowerCase()).not.toMatch(/<script|onerror|onclick|javascript:/);
      expect(domOut.toLowerCase()).not.toMatch(/<script|onerror|onclick|javascript:/);
      expect(ssrOut).toBe(domOut);
    }
  });
});
