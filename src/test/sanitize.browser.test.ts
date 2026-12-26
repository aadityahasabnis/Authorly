import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import {
  sanitizeHtml,
  sanitizeUrl,
  sanitizeSrcset,
  sanitizeCssText,
  isSafeUrl,
  getSafeEmbedUrl,
  convertPlainTextToHtml,
  sanitizePaste,
  TRUSTED_IFRAME_SANDBOX,
} from '../serialization/sanitize';
import { sanitizeHtml as legacySanitizeHtml } from '../paste/sanitize';
import { safeSetInnerHTML, escapeHtml, stripHtml, generateHeadingId } from '../utils/helpers';
import { insertLink, mergeBlocks } from '../core/commands';
import { ImageUploadService } from '../services/uploadService';
import { generateCloudinarySrcset } from '../services/cloudinaryUpload';
import { videoBlock, getEmbedUrl, setVideoSrc } from '../blocks/video';
import { imageBlock, setImageSrc, createCropModal, createImageFromFile } from '../blocks/image';
import { linkPreviewBlock } from '../blocks/linkPreview';
import { paragraphBlock } from '../blocks/paragraph';
import { calloutBlock, CALLOUT_ICONS } from '../blocks/callout';
import { AuthorlyRenderer, processHtml } from '../components/Renderer';

describe('Browser DOMPurify sanitization (src/serialization/sanitize)', () => {
  it('shares canonical implementation with src/paste/sanitize', () => {
    expect(legacySanitizeHtml).toBe(sanitizeHtml);
  });

  it('strips <script>, malformed scripts, and recursive unwrap bypass payloads (BUG-001)', () => {
    const payloads = [
      '<p>Hello</p><script>alert(1)</script>',
      '<SCRIPT SRC="https://evil.com/xss.js"></SCRIPT>',
      '<custom-tag><script>alert(1)</script><p>Inner</p></custom-tag>',
      '<x-wrap><y-wrap><img src="x" onerror="alert(1)"></y-wrap></x-wrap>',
      '<noscript><img src="x" onerror="alert(1)"></noscript>',
      '<template><img src="x" onerror="alert(1)"></template>',
      '<<script>alert(1)//<</script>',
    ];

    for (const payload of payloads) {
      const out = sanitizeHtml(payload);
      expect(out.toLowerCase()).not.toContain('<script');
      expect(out.toLowerCase()).not.toContain('onerror');
      expect(out.toLowerCase()).not.toContain('alert(1)');
    }

    expect(sanitizeHtml('<custom-tag><script>alert(1)</script>Safe text</custom-tag>')).toContain(
      'Safe text',
    );
  });

  it('strips inline event handlers across elements', () => {
    const html = [
      '<p onclick="alert(1)">Click</p>',
      '<img src="https://example.com/a.png" onerror="alert(1)" onload="alert(2)">',
      '<a href="https://example.com" onmouseover="alert(3)">Link</a>',
      '<div/onfocus="alert(4)" autofocus>Text</div>',
      '<input type="checkbox" checked ontoggle="alert(5)" onchange="alert(6)">',
    ].join('');

    const out = sanitizeHtml(html);
    expect(out.toLowerCase()).not.toMatch(/\bon(click|error|load|mouseover|focus|toggle|change)=/);
    expect(out).toContain('Click');
    expect(out).toContain('https://example.com/a.png');
  });

  it('rejects javascript:, vbscript:, unsafe data:, and obfuscated URL protocols', () => {
    const dangerousUrls = [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'java\tscript:alert(1)',
      'java\nscript:alert(1)',
      '\u0001javascript:alert(1)',
      'vbscript:msgbox(1)',
      'data:text/html,<script>alert(1)</script>',
      'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+',
      'data:image/svg+xml,<svg onload="alert(1)">',
    ];

    for (const url of dangerousUrls) {
      expect(sanitizeUrl(url, 'link')).toBeNull();
      expect(sanitizeUrl(url, 'image')).toBeNull();
      expect(sanitizeUrl(url, 'media')).toBeNull();
      expect(isSafeUrl(url, 'link')).toBe(false);
    }

    const html = [
      '<a href="javascript:alert(1)">bad1</a>',
      '<a href="&#106;avascript:alert(1)">bad2</a>',
      '<a href="vbscript:msgbox(1)">bad3</a>',
      '<a href="data:text/html,<script>alert(1)</script>">bad4</a>',
      '<img src="data:image/svg+xml;base64,PHN2Zz4=" alt="badimg">',
      '<img srcset="javascript:alert(1) 1x, https://example.com/ok.png 2x">',
      '<video src="javascript:alert(1)" poster="javascript:alert(2)" controls></video>',
    ].join('');

    const out = sanitizeHtml(html);
    expect(out.toLowerCase()).not.toContain('javascript:');
    expect(out.toLowerCase()).not.toContain('vbscript:');
    expect(out.toLowerCase()).not.toContain('data:text/html');
    expect(out.toLowerCase()).not.toContain('data:image/svg+xml');
    expect(out).not.toContain('srcset=');
  });

  it('restricts iframe embeds to YouTube, Vimeo, and Dailymotion with mandatory sandbox', () => {
    const maliciousIframes = [
      '<iframe src="https://evil.com/phish"></iframe>',
      '<iframe src="https://www.youtube.com@evil.com/embed/dQw4w9WgXcQ"></iframe>',
      '<iframe src="javascript:alert(1)"></iframe>',
      '<iframe src="data:text/html,<script>alert(1)</script>"></iframe>',
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" srcdoc="<script>alert(1)</script>"></iframe>',
    ];

    for (const iframeHtml of maliciousIframes) {
      const out = sanitizeHtml(iframeHtml);
      expect(out.toLowerCase()).not.toContain('evil.com');
      expect(out.toLowerCase()).not.toContain('srcdoc');
      expect(out.toLowerCase()).not.toContain('javascript:');
      if (!iframeHtml.includes('dQw4w9WgXcQ')) {
        expect(out.toLowerCase()).not.toContain('<iframe');
      }
    }

    const allowedIframes = [
      '<iframe src="https://www.youtube.com/watch?v=dQw4w9WgXcQ"></iframe>',
      '<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"></iframe>',
      '<iframe src="https://player.vimeo.com/video/123456789"></iframe>',
      '<iframe src="https://www.dailymotion.com/embed/video/x84sh87"></iframe>',
    ];

    for (const allowedHtml of allowedIframes) {
      const out = sanitizeHtml(allowedHtml);
      expect(out).toContain('<iframe');
      expect(out).toContain(`sandbox="${TRUSTED_IFRAME_SANDBOX}"`);
      expect(out).toContain('referrerpolicy="strict-origin-when-cross-origin"');
    }

    expect(
      sanitizeHtml('<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>', {
        allowIframes: false,
      }),
    ).not.toContain('<iframe');

    expect(getSafeEmbedUrl('https://evil.com/embed/123')).toBeNull();
    expect(getSafeEmbedUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
    );
  });

  it('blocks SVG XSS tags, animated SVG payloads, and SVG upload defaults', async () => {
    const svgPayloads = [
      '<svg onload="alert(1)"></svg>',
      '<svg><script>alert(1)</script></svg>',
      '<svg><animate onbegin="alert(1)" attributeName="x"></animate></svg>',
      '<p>Text<svg><foreignObject><body onload="alert(1)"></body></foreignObject></svg></p>',
    ];

    for (const payload of svgPayloads) {
      const out = sanitizeHtml(payload);
      expect(out.toLowerCase()).not.toContain('<svg');
      expect(out.toLowerCase()).not.toContain('alert(1)');
    }

    const service = new ImageUploadService({
      provider: 'custom',
      customUpload: async () => ({
        url: 'https://example.com/ok.png',
        width: 100,
        height: 100,
        format: 'png',
        size: 8,
      }),
    });
    const svgFile = new File(['<svg onload="alert(1)"></svg>'], 'xss.svg', {
      type: 'image/svg+xml',
    });
    const pngFile = new File(['pngbytes'], 'ok.png', { type: 'image/png' });
    await expect(service.upload(svgFile)).rejects.toThrow();
    await expect(service.upload(pngFile)).resolves.toMatchObject({
      url: 'https://example.com/ok.png',
    });
    await expect(createImageFromFile(svgFile)).rejects.toThrow();
  });

  it('sanitizes inline CSS and strips non-checkbox inputs', () => {
    const dirtyStyle =
      '<span style="color: #dc2626; background: url(javascript:alert(1)); width: expression(alert(1)); font-family: \\75rl(x)">Styled</span>';
    const out = sanitizeHtml(dirtyStyle);
    expect(out).toContain('color: #dc2626');
    expect(out.toLowerCase()).not.toContain('url(');
    expect(out.toLowerCase()).not.toContain('expression(');

    const badInput = '<input type="text" autofocus onfocus="alert(1)"><input type="checkbox" checked>';
    const inputOut = sanitizeHtml(badInput);
    expect(inputOut).not.toContain('type="text"');
    expect(inputOut).toContain('type="checkbox"');
  });

  it('preserves legitimate Authorly formatting, links, safe raster data URLs, and blocks', () => {
    const safeHtml = [
      '<h1>Title</h1>',
      '<p style="text-align: center"><strong>Bold</strong>, <em>italic</em>, <u>u</u>, <s>s</s>, <b>b</b>, <i>i</i></p>',
      '<p><a href="https://authorly.dev/docs" target="_blank">Docs</a> and <a href="mailto:hi@authorly.dev">Mail</a></p>',
      '<aside class="cb-callout" data-block-type="callout" data-callout-type="info"><div class="cb-callout-body"><p>Note</p></div></aside>',
      '<ul class="cb-checkList"><li><input type="checkbox" checked> Done</li></ul>',
      '<table><thead><tr><th colspan="2">Header</th></tr></thead><tbody><tr><td>Cell</td></tr></tbody></table>',
      '<pre data-language="typescript"><code>const x = 1;</code></pre>',
      '<img src="data:image/png;base64,iVBORw0KGgo=" alt="Pixel">',
    ].join('');

    const out = sanitizeHtml(safeHtml);
    expect(out).toContain('<h1>Title</h1>');
    expect(out).toContain('text-align: center');
    expect(out).toContain('<strong>Bold</strong>');
    expect(out).toContain('<strong>b</strong>');
    expect(out).toContain('<em>i</em>');
    expect(out).toContain('href="https://authorly.dev/docs"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain('href="mailto:hi@authorly.dev"');
    expect(out).toContain('data-callout-type="info"');
    expect(out).toContain('type="checkbox"');
    expect(out).toContain('colspan="2"');
    expect(out).toContain('data-language="typescript"');
    expect(out).toContain('data:image/png;base64,iVBORw0KGgo=');
  });

  it('enforces sanitization across injection boundaries (helpers, commands, blocks, paste, Renderer)', () => {
    // 1. safeSetInnerHTML
    const div = document.createElement('div');
    safeSetInnerHTML(div, '<p>Safe</p><img src="x" onerror="alert(1)">');
    expect(div.innerHTML).toContain('<p>Safe</p>');
    expect(div.innerHTML.toLowerCase()).not.toContain('onerror');

    // 2. escapeHtml escapes quotes & angle brackets
    expect(escapeHtml(`a" onclick="alert(1)<script>`)).toBe(
      'a&quot; onclick=&quot;alert(1)&lt;script&gt;',
    );

    // 3. convertPlainTextToHtml & sanitizePaste escape plain text
    const plainEscaped = convertPlainTextToHtml('<img src="x" onerror="alert(1)">');
    expect(plainEscaped).toBe('<p>&lt;img src=&quot;x&quot; onerror=&quot;alert(1)&quot;&gt;</p>');

    const mockClipboard = {
      getData: (type: string) =>
        type === 'text/html'
          ? '<div><p>Paste</p><svg onload="alert(1)"></svg></div>'
          : 'fallback',
    } as unknown as DataTransfer;
    const pasted = sanitizePaste(mockClipboard);
    expect(pasted).toContain('<p>Paste</p>');
    expect(pasted.toLowerCase()).not.toContain('<svg');

    // 4. insertLink rejects javascript: while keeping valid links
    const editorContainer = document.createElement('div');
    const p = document.createElement('p');
    p.textContent = 'Select me';
    editorContainer.appendChild(p);
    document.body.appendChild(editorContainer);
    const range = document.createRange();
    range.selectNodeContents(p.firstChild!);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    insertLink(editorContainer, 'javascript:alert(1)');
    expect(editorContainer.querySelector('a')).toBeNull();

    insertLink(editorContainer, 'example.com/guide');
    const validLink = editorContainer.querySelector('a');
    expect(validLink?.getAttribute('href')).toBe('https://example.com/guide');
    expect(validLink?.getAttribute('rel')).toBe('noopener noreferrer');
    warnSpy.mockRestore();
    editorContainer.remove();

    // 5. Block modules sanitize direct inputs
    const pBlock = paragraphBlock.create({
      content: 'Safe <img src="x" onerror="alert(1)">',
    } as never);
    expect(pBlock.innerHTML).toContain('Safe');
    expect(pBlock.innerHTML.toLowerCase()).not.toContain('onerror');

    const cBlock = calloutBlock.create({
      calloutType: 'warning',
      content: '<script>alert(1)</script>Alert text',
    } as never);
    expect(cBlock.innerHTML).toContain('Alert text');
    expect(cBlock.innerHTML.toLowerCase()).not.toContain('<script');

    // 6. videoBlock & imageBlock & createCropModal & linkPreviewBlock
    expect(getEmbedUrl('javascript:alert(1)')).toBeNull();
    const badVideo = videoBlock.create({ src: 'javascript:alert(1)' } as never);
    expect(badVideo.querySelector('video')).toBeNull();
    expect(badVideo.querySelector('iframe')).toBeNull();
    setVideoSrc(badVideo, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    const goodIframe = badVideo.querySelector('iframe');
    expect(goodIframe?.src).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ');
    expect(goodIframe?.getAttribute('sandbox')).toBe(TRUSTED_IFRAME_SANDBOX);

    const badImg = imageBlock.create({ src: 'data:image/svg+xml;base64,PHN2Zz4=' } as never);
    expect(badImg.querySelector('img')).toBeNull();
    const validImg = imageBlock.create({ src: 'https://example.com/a.png' } as never);
    setImageSrc(validImg, 'javascript:alert(1)');
    expect(validImg.querySelector('img')?.getAttribute('src')).toBe('https://example.com/a.png');

    const cropModal = createCropModal('" onerror="alert(1)', () => {}, () => {});
    const cropImg = cropModal.querySelector('.cb-crop-image') as HTMLImageElement;
    expect(cropImg.hasAttribute('onerror')).toBe(false);
    expect(cropImg.getAttribute('src')).toBeNull();
    // Invalid javascript: URL must never be set on crop preview
    const cropJsModal = createCropModal('javascript:alert(1)', () => {}, () => {});
    expect((cropJsModal.querySelector('.cb-crop-image') as HTMLImageElement).getAttribute('src')).toBeNull();

    const lp = linkPreviewBlock.create({ url: 'javascript:alert(1)' });
    expect(lp.getAttribute('data-url')).toBe('');
    expect(lp.innerHTML.toLowerCase()).not.toContain('javascript:');

    // 7. processHtml strips XSS & emits zero inline onclick handlers
    const rendered = processHtml(
      '<p onclick="alert(1)">Hello</p><script>alert(2)</script><a href="javascript:alert(3)">Bad</a><pre data-language="js"><code>console.log(1)</code></pre>',
      { enableCodeCopy: true, enableSyntaxHighlighting: true },
    );
    expect(rendered.toLowerCase()).not.toContain('<script');
    expect(rendered.toLowerCase()).not.toContain('onclick=');
    expect(rendered.toLowerCase()).not.toContain('javascript:');
    expect(rendered).toContain('cbr-code-copy');
    expect(rendered).toContain('Hello');

    // 8. AuthorlyRenderer React component sanitizes untrusted HTML & copies via delegation
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const { container: rendererRoot } = render(
      React.createElement(AuthorlyRenderer, {
        html: '<p onclick="alert(1)">Rendered</p><script>alert(2)</script><pre data-language="ts"><code>const x = 1;</code></pre>',
        enableSyntaxHighlighting: false,
        enableCodeCopy: true,
      }),
    );

    expect(rendererRoot.querySelector('script')).toBeNull();
    expect(rendererRoot.innerHTML.toLowerCase()).not.toContain('onclick=');
    expect(rendererRoot.textContent).toContain('Rendered');

    const copyBtn = rendererRoot.querySelector('.cbr-code-copy') as HTMLButtonElement | null;
    expect(copyBtn).not.toBeNull();
    if (copyBtn) {
      fireEvent.click(copyBtn);
      expect(writeText).toHaveBeenCalledWith('const x = 1;');
    }
  });

  it('fixes stripHtml() and generateHeadingId() against live-DOM XSS payloads', () => {
    expect(stripHtml('<img src=x onerror=alert(1)>')).toBe('');
    expect(stripHtml('<script>alert(1)</script>Safe <strong>text</strong>')).toBe('Safe text');
    expect(stripHtml('<p>Malformed <b>unclosed')).toBe('Malformed unclosed');
    expect(stripHtml('<p>Hello <strong>world</strong> &amp; <em>you</em></p>')).toBe(
      'Hello world & you',
    );
    expect(generateHeadingId('<img src=x onerror=alert(1)>Section Title!')).toBe('section-title');
  });

  it('preserves Cloudinary srcset, safe data srcset, and resized image dimensions while blocking unsupported CSS', () => {
    const cloudinarySrcset = generateCloudinarySrcset(
      'https://res.cloudinary.com/demo/image/upload/sample.jpg',
      [480, 768],
    );
    expect(cloudinarySrcset).toContain('/upload/w_480,q_auto,f_auto/sample.jpg 480w');
    expect(sanitizeSrcset(cloudinarySrcset)).toBe(cloudinarySrcset);

    const imgHtml = `<img src="https://res.cloudinary.com/demo/image/upload/q_auto,f_auto/sample.jpg" srcset="${cloudinarySrcset}" style="width: 480px; height: 320px; max-width: 100%; position: fixed; color: red; background: url(javascript:alert(1))">`;
    const out = sanitizeHtml(imgHtml);
    expect(out).toContain(cloudinarySrcset);
    expect(out).toContain('width: 480px');
    expect(out).toContain('height: 320px');
    expect(out).toContain('max-width: 100%');
    expect(out).not.toContain('position');
    expect(out).not.toContain('color');
    expect(out.toLowerCase()).not.toContain('url(');

    const dataSrcset = 'data:image/png;base64,iVBORw0KGgo= 1x, https://example.com/hi.png 2x';
    expect(sanitizeSrcset(dataSrcset)).toBe(dataSrcset);
    expect(sanitizeSrcset('data:image/svg+xml;base64,PHN2Zz4= 1x')).toBeNull();
    expect(sanitizeSrcset('javascript:alert(1) 1x, https://example.com/a.png 2x')).toBeNull();
  });

  it('restores trusted callout icons in processHtml() without allowing untrusted SVG ingestion', () => {
    const dirtyCallout =
      '<aside class="cb-callout" data-callout-type="warning"><div class="cb-callout-icon-container"><div class="cb-callout-icon"><svg onload="alert(1)"><script>alert(2)</script></svg></div></div><div class="cb-callout-content"><div class="cb-callout-body"><p>Careful!</p></div></div></aside><svg onload="alert(3)"></svg>';
    const rendered = processHtml(dirtyCallout);
    expect(rendered.toLowerCase()).not.toContain('onload');
    expect(rendered.toLowerCase()).not.toContain('<script');
    expect(rendered.toLowerCase()).not.toContain('alert(3)');
    expect(rendered).toContain('<p>Careful!</p>');
    expect(rendered).toContain('class="cb-callout-icon"');
    expect(rendered).toContain('viewBox="0 0 24 24"');
    expect(rendered).toContain('m21.73 18-8-14');
    // Also verify SVG attribute syntax in CALLOUT_ICONS without DOMParser re-serialization
    expect(CALLOUT_ICONS.warning).toContain('m21.73 18-8-14');
  });

  it('preserves safe embed query parameters, clears iframe fallback content, and hardens block merge/URL rejection', () => {
    expect(getSafeEmbedUrl('https://youtu.be/dQw4w9WgXcQ?t=45&evil=alert(1)')).toBe(
      'https://www.youtube.com/embed/dQw4w9WgXcQ?start=45',
    );
    expect(getSafeEmbedUrl('https://vimeo.com/123456789?h=ab12cd34ef&bad=1')).toBe(
      'https://player.vimeo.com/video/123456789?h=ab12cd34ef',
    );
    expect(getSafeEmbedUrl('https://www.dailymotion.com/video/x84sh87?start=15')).toBe(
      'https://www.dailymotion.com/embed/video/x84sh87?start=15',
    );

    const iframeOut = sanitizeHtml(
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ?start=30"></iframe>',
    );
    expect(iframeOut).toContain('src="https://www.youtube.com/embed/dQw4w9WgXcQ?start=30"');
    expect(iframeOut).toContain(`sandbox="${TRUSTED_IFRAME_SANDBOX}"`);

    const iframeWithFallbackOut = sanitizeHtml(
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ?start=30"><img src=x onerror=alert(1)></iframe>',
    );
    expect(iframeWithFallbackOut.toLowerCase()).not.toContain('onerror');
    expect(iframeWithFallbackOut.toLowerCase()).not.toContain('<img');

    // mergeBlocks sanitizes merged content
    const source = document.createElement('p');
    source.innerHTML = 'Merged <img src="x"> <a href="javascript:alert(1)">bad</a>';
    const target = document.createElement('div');
    const editable = document.createElement('p');
    editable.setAttribute('contenteditable', 'true');
    editable.textContent = 'Start ';
    target.appendChild(editable);
    mergeBlocks(source, target);
    expect(editable.innerHTML).toContain('Start Merged');
    expect(editable.innerHTML.toLowerCase()).not.toContain('javascript:');

    // setImageSrc returns false cleanly on rejected URL
    const imgFig = imageBlock.create();
    expect(setImageSrc(imgFig, 'javascript:alert(1)')).toBe(false);
    expect(imgFig.querySelector('img')).toBeNull();
  });

  it('defends against legacy-tag conversion bypasses, MathML/mXSS, CSS comment splits, and deep nesting DoS', () => {
    // Legacy formatting conversion must sanitize attributes
    const legacyOut = sanitizeHtml(
      '<b onclick="alert(1)" style="background:url(javascript:alert(1)); color: #111">Bold</b>' +
        '<span style="color: #111; background:url(javascript:alert(1))">Tint</span>' +
        '<i onmouseover="alert(2)">Ital</i><del onerror="alert(3)">Del</del>',
    );
    expect(legacyOut).toContain('<strong>Bold</strong>');
    expect(legacyOut).toContain('<span style="color: #111">Tint</span>');
    expect(legacyOut).toContain('<em>Ital</em>');
    expect(legacyOut).toContain('<s>Del</s>');
    expect(legacyOut.toLowerCase()).not.toMatch(/\bon(click|mouseover|error)=/);
    expect(legacyOut.toLowerCase()).not.toContain('url(');

    // MathML / mXSS / rawtext elements
    const mxssPayloads = [
      '<math><mtext><table><mglyph><style><!--</style><img src=x onerror=alert(1)>',
      '<noembed><script>alert(1)</script></noembed>',
      '<noframes><img src=x onerror=alert(1)></noframes>',
      '<plaintext><script>alert(1)</script>',
      '<a href="&#x6a&#x61&#x76&#x61&#x73&#x63&#x72&#x69&#x70&#x74&#x3aalert(1)">hex</a>',
      '<a href="java&Tab;script:alert(1)">tab</a>',
    ];
    for (const payload of mxssPayloads) {
      const out = sanitizeHtml(payload);
      expect(out.toLowerCase()).not.toContain('<script');
      expect(out.toLowerCase()).not.toContain('<math');
      expect(out.toLowerCase()).not.toContain('onerror');
      expect(out.toLowerCase()).not.toContain('javascript:');
    }

    // CSS comments & unclosed comment hardening
    expect(sanitizeCssText('color: #111; width: u/*x*/rl(javascript:alert(1)); font-weight: bold')).toBe(
      'color: #111; font-weight: bold',
    );
    expect(sanitizeCssText('color: red/*')).toBe('');

    // Deep nesting truncation (maxDepth)
    const deep = `${'<div>'.repeat(40)}Deep${'</div>'.repeat(40)}`;
    const deepOut = sanitizeHtml(deep, { maxDepth: 10 });
    expect(deepOut).toContain('Deep');
    expect((deepOut.match(/<div>/g) || []).length).toBeLessThanOrEqual(10);
  });
});
