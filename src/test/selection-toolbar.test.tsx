import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, fireEvent, act, cleanup } from '@testing-library/react';
import { SelectionToolbar } from '../components/SelectionToolbar';
import type { EditorInstance } from '../core/types';

describe('Phase E SelectionToolbar hardening', () => {
  afterEach(() => {
    cleanup();
    window.getSelection()?.removeAllRanges();
    document.body.innerHTML = '';
  });

  it('renders role="toolbar", allows focusing link input without preventDefault, and sets type="button"', async () => {
    const container = document.createElement('div');
    const p = document.createElement('p');
    p.setAttribute('contenteditable', 'true');
    p.textContent = 'Select this phrase';
    container.appendChild(p);
    document.body.appendChild(container);

    // JSDOM does not implement Range.getBoundingClientRect
    const origGetRect = Range.prototype.getBoundingClientRect;
    Range.prototype.getBoundingClientRect = () =>
      ({ top: 100, left: 100, right: 200, bottom: 120, width: 100, height: 20, x: 100, y: 100, toJSON: () => ({}) } as DOMRect);

    try {
      const fakeEditor = { container } as unknown as EditorInstance;
      const onContentMutate = vi.fn();

      render(<SelectionToolbar editor={fakeEditor} onContentMutate={onContentMutate} />);

      await act(async () => {
        const range = document.createRange();
        range.setStart(p.firstChild as Text, 0);
        range.setEnd(p.firstChild as Text, 6);
        const sel = window.getSelection()!;
        sel.removeAllRanges();
        sel.addRange(range);
        document.dispatchEvent(new Event('selectionchange'));
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      });

      const toolbar = document.querySelector('[role="toolbar"]');
      expect(toolbar).not.toBeNull();
      toolbar?.querySelectorAll('button').forEach((btn) => {
        expect(btn.getAttribute('type')).toBe('button');
      });

      const linkBtn = toolbar?.querySelector('button[aria-label="Insert Link"]') as HTMLButtonElement;
      fireEvent.click(linkBtn);

      const linkInput = document.querySelector('input[type="url"]') as HTMLInputElement;
      expect(linkInput).not.toBeNull();
      const mouseDownEvt = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      linkInput.dispatchEvent(mouseDownEvt);
      expect(mouseDownEvt.defaultPrevented).toBe(false);
    } finally {
      Range.prototype.getBoundingClientRect = origGetRect;
    }
  });
});
