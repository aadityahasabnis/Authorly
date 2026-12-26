import { describe, it, expect } from 'vitest';
import { calloutBlock, CALLOUT_ICONS } from '../blocks/callout';
import { serializeEditorHTML } from '../serialization/html-serializer';
import { detectBlockType, extractBlockData } from '../serialization/html-parser';
import { sanitizeHtml } from '../serialization/sanitize';
import { processHtml } from '../renderer/process-html';
import type { CalloutData } from '../core/types';

function wrapBlockForSerializer(el: HTMLElement, type = 'callout'): HTMLDivElement {
  const container = document.createElement('div');
  const wrapper = document.createElement('div');
  wrapper.className = 'cb-block';
  wrapper.setAttribute('data-block-type', type);
  const content = document.createElement('div');
  content.className = 'cb-block-content';
  content.appendChild(el);
  wrapper.appendChild(content);
  container.appendChild(wrapper);
  return container;
}

describe('Callout round-trip (calloutBlock -> getHTML -> sanitize -> processHtml -> parse)', () => {
  it('preserves semantic data-callout-* markers, icon restoration, title, and body across real serialization', () => {
    const original = calloutBlock.create({
      calloutType: 'warning',
      title: 'Heads Up',
      content: '<p>Watch out for <strong>edge cases</strong>.</p>',
    } as CalloutData);

    const container = wrapBlockForSerializer(original, 'callout');
    const serialized = serializeEditorHTML(container, {
      stripEditorUI: true,
      stripDataAttributes: true,
    });

    // Semantic markers survive cb-* class stripping; dropdown does not leak
    expect(serialized).toContain('data-callout-type="warning"');
    expect(serialized).toContain('data-callout-icon="true"');
    expect(serialized).toContain('data-callout-title="true"');
    expect(serialized).toContain('data-callout-body="true"');
    expect(serialized).not.toContain('cb-callout-type-selector');
    expect(serialized).not.toContain('role="menu"');

    // Sanitizer preserves semantic markers while stripping raw untrusted SVG
    const sanitized = sanitizeHtml(serialized);
    expect(sanitized).toContain('data-callout-icon="true"');
    expect(sanitized).toContain('data-callout-title="true"');
    expect(sanitized).toContain('data-callout-body="true"');
    expect(sanitized.toLowerCase()).not.toContain('<svg');

    // Renderer processHtml restores trusted warning icon SVG from CALLOUT_ICONS
    const rendered = processHtml(serialized);
    expect(rendered).toContain('data-callout-icon="true"');
    expect(rendered).toContain('m21.73 18-8-14');
    expect(rendered).toContain('Heads Up');
    expect(rendered).toContain('<strong>edge cases</strong>');
    expect(rendered).not.toContain('aria-haspopup="menu"');

    // Re-parsing serialized/sanitized HTML produces clean title & body without leaking icon div wrapper
    const host = document.createElement('div');
    host.innerHTML = sanitized;
    const aside = host.firstElementChild as HTMLElement;
    expect(detectBlockType(aside)).toBe('callout');
    const extracted = extractBlockData(aside, 'callout') as CalloutData;
    expect(extracted.calloutType).toBe('warning');
    expect(extracted.title).toBe('Heads Up');
    expect(extracted.content).toBe('<p>Watch out for <strong>edge cases</strong>.</p>');
    expect(extracted.content).not.toContain('data-callout-icon');
    expect(CALLOUT_ICONS.warning).toContain('m21.73 18-8-14');
  });

  it('normalizes invalid calloutType and preserves unrelated classes on setCalloutType()', () => {
    const el = calloutBlock.create({
      calloutType: 'not-a-type' as CalloutData['calloutType'],
      content: '<p>Default info</p>',
    });
    expect(el.getAttribute('data-callout-type')).toBe('info');
    el.classList.add('custom-host-class');
    calloutBlock.update?.(el, { calloutType: 'success' });
    expect(el.getAttribute('data-callout-type')).toBe('success');
    expect(el.classList.contains('custom-host-class')).toBe(true);
    expect(el.classList.contains('cb-callout-success')).toBe(true);
    expect(el.classList.contains('cb-callout-info')).toBe(false);
  });
});
