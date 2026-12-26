// @vitest-environment node
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthorlyRenderer, processHtml } from '../renderer/AuthorlyRenderer';
import { CALLOUT_ICONS } from '../blocks/callout';

describe('Phase B Renderer SSR & CSP hardening (no DOM)', () => {
  it('renders AuthorlyRenderer with zero inline <style> tags and sanitized classPrefix', () => {
    const markup = renderToStaticMarkup(
      React.createElement(AuthorlyRenderer, {
        html: '<p>Hello SSR</p><pre><code class="language-ts">const x: number = 1;</code></pre>',
        darkMode: true,
        enableSyntaxHighlighting: true,
        classPrefix: 'evil" onclick="alert(1)',
      }),
    );

    expect(markup).not.toContain('<style');
    expect(markup).not.toContain('onclick=');
    expect(markup).toContain('class="cbr-content cbr-dark"');
    expect(markup).toContain('cbr-code-wrapper');
    expect(markup).toContain('data-language="ts"');
    // Prism syntax highlighting runs in SSR for visual parity
    expect(markup).toContain('style="color:');
    expect(markup).toContain('const');
  });

  it('strips nested editor-only divs cleanly without regex corruption and restores .cb-callout icons', () => {
    const html = [
      '<div class="cb-image-controls"><div><span>nested btn</span></div></div>',
      '<div class="cb-callout" data-callout-type="success">',
      '<div class="cb-callout-icon-container"><div class="cb-callout-icon" role="button" tabindex="0"><svg onload="evil()"></svg></div></div>',
      '<div class="cb-callout-content"><div data-callout-body="true"><p>Saved cleanly!</p></div></div>',
      '</div>',
      '<div class="cb-keep"><span>Still here</span></div>',
    ].join('');

    const out = processHtml(html);
    expect(out).not.toContain('nested btn');
    expect(out).not.toContain('cb-image-controls');
    expect(out).not.toContain('role="button"');
    expect(out).not.toContain('onload');
    expect(out).toContain(CALLOUT_ICONS.success);
    expect(out).toContain('Saved cleanly!');
    expect(out).toContain('Still here');
  });

  it('leaves #anchor, mailto:, tel:, and relative links without target="_blank" while hardening external links', () => {
    const html = [
      '<a href="#section-1">Jump</a>',
      '<a href="mailto:test@example.com">Mail</a>',
      '<a href="tel:+1234567890">Call</a>',
      '<a href="/docs/start">Docs</a>',
      '<a href="https://example.com">External</a>',
    ].join('');

    const out = processHtml(html);
    expect(out).toContain('<a href="#section-1">Jump</a>');
    expect(out).toContain('<a href="mailto:test@example.com">Mail</a>');
    expect(out).toContain('<a href="tel:+1234567890">Call</a>');
    expect(out).toContain('<a href="/docs/start">Docs</a>');
    expect(out).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">External</a>');
  });

  it('marks only directly checked checklist items and prevents heading ID collisions', () => {
    const html = [
      '<h2 id="heading-0">Custom</h2>',
      '<h2>Auto</h2>',
      '<ul><li>Parent<ul><li><input type="checkbox" checked>Child</li></ul></li></ul>',
    ].join('');

    const out = processHtml(html, { enableHeadingIds: true, enableChecklistStyles: true });
    expect(out).toContain('<h2 id="heading-0">Custom</h2>');
    expect(out).toContain('<h2 id="heading-1">Auto</h2>');
    expect(out).not.toContain('<li class="cbr-checked-item">Parent');
    expect(out).toContain('<li class="cbr-checked-item"><input type="checkbox" checked>Child</li>');
  });

  it('handles literal placeholder strings safely and renders SVG copy button structure', () => {
    const html =
      '<p>___CODE_BLOCK_0___ __AUTHORLY_CB_0__</p><pre><code class="language-js">const a = 1;</code></pre>';
    const markup = renderToStaticMarkup(
      React.createElement(AuthorlyRenderer, {
        html,
        enableSyntaxHighlighting: true,
        enableCodeCopy: true,
      }),
    );

    expect(markup).toContain('___CODE_BLOCK_0___');
    expect(markup).toContain('__AUTHORLY_CB_0__');
    expect(markup).toContain('cbr-code-copy-label');
    expect(markup).toContain('<svg');
  });
});
