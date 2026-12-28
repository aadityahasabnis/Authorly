import { act, render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import { AuthorlyEditor, MetadataPanel, type AuthorlyEditorRef } from '../react';
import { AuthorlyRenderer } from '../renderer';
import { AuthorlyTOC } from '../toc';

describe('Authorly v2 React Components', () => {
  it('shows 0 words & 0 chars when empty and fires onChange on Undo/Redo', () => {
    const onChange = vi.fn();
    const ref = createRef<AuthorlyEditorRef>();
    render(<AuthorlyEditor ref={ref} onChange={onChange} />);

    expect(screen.getByText('0 words')).toBeInTheDocument();
    expect(screen.getByText('0 chars')).toBeInTheDocument();

    act(() => {
      ref.current!.executeCommand('insertBlock', { type: 'callout' });
    });
    expect(onChange).toHaveBeenCalledTimes(1);

    act(() => {
      ref.current!.undo();
    });
    expect(onChange).toHaveBeenCalledTimes(2);

    act(() => {
      ref.current!.redo();
    });
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('renders disabled checked checkboxes, callout icons, and omits empty video boxes in AuthorlyRenderer', () => {
    const html = `
      <ul data-authorly-list-type="check">
        <li data-authorly-checked="true"><input type="checkbox" checked><p>Done</p></li>
      </ul>
      <aside data-authorly-callout-type="note"><p>Important note</p></aside>
      <figure data-authorly-block="video" data-authorly-url=""></figure>
    `;
    const { container } = render(<AuthorlyRenderer html={html} />);
    const checkbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(checkbox).toBeChecked();
    expect(checkbox).toBeDisabled();
    expect(container.querySelector('.authorly-callout-note svg')).not.toBeNull();
    expect(container.querySelector('.authorly-video-frame')).toBeNull();
  });

  it('renders CSP-safe AuthorlyTOC with ZERO inline <style> tags', () => {
    const { container } = render(<AuthorlyTOC html="<h1>Intro</h1><h2>Details</h2>" />);
    expect(container.querySelector('style')).toBeNull();
    expect(screen.getByText('Intro')).toBeInTheDocument();
    expect(screen.getByText('Details')).toBeInTheDocument();
  });

  it('auto-generates slug and validates canonical URL in MetadataPanel', () => {
    const onChange = vi.fn();
    render(
      <MetadataPanel
        value={{ title: 'Hello World Guide!', canonicalUrl: 'javascript:alert(1)' }}
        onChange={onChange}
      />
    );
    expect(screen.getByText(/valid http:\/\/ or https:\/\/ URL/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Auto-generate' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ slug: 'hello-world-guide' }));
  });
});
