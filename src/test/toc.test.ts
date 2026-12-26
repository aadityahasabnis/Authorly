// @vitest-environment node
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthorlyTOC, parseHeadings } from '../renderer/AuthorlyTOC';

describe('Phase E AuthorlyTOC SSR & ID hardening', () => {
  it('parses headings safely without DOMParser and disambiguates duplicate IDs', () => {
    const html = '<h1 id="intro">Intro</h1><h2 id="dup">One</h2><h2 id="dup">Two</h2><script>bad()</script>';
    const items = parseHeadings(html, 1, 6);
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe('intro');
    expect(items[0].children).toHaveLength(2);
    expect(items[0].children[0].id).toBe('dup');
    expect(items[0].children[1].id).toBe('dup-1');

    const markup = renderToStaticMarkup(
      React.createElement(AuthorlyTOC, { html, injectStyles: false }),
    );
    expect(markup).not.toContain('<style');
    expect(markup).toContain('aria-label="Table of Contents"');
    expect(markup).toContain('Intro');
  });
});
