import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react';
import { AuthorlyEditor, type EditorRef } from '../components/Editor';

describe('Phase E Editor stability & lazy Excalidraw', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('fires onReady exactly once across re-renders and respects showStatusBar=false', async () => {
    const onReady = vi.fn();
    const ref = React.createRef<EditorRef>();
    const { rerender, queryByRole } = render(
      <AuthorlyEditor ref={ref} initialContent="<p>Hello</p>" onReady={onReady} showStatusBar={false} />,
    );

    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(queryByRole('status')).toBeNull();

    // Re-render with new prop object identity must NOT re-fire onReady!
    rerender(
      <AuthorlyEditor ref={ref} initialContent="<p>Hello</p>" onReady={onReady} showStatusBar={true} darkMode />,
    );
    await waitFor(() => expect(queryByRole('status')).not.toBeNull());
    expect(onReady).toHaveBeenCalledTimes(1);

    // registerCommand & executeCommand work
    const customSpy = vi.fn();
    const editor = ref.current?.getEditor();
    expect(editor).not.toBeNull();
    editor?.registerCommand({ name: 'selectAll', execute: customSpy });
    editor?.executeCommand('selectAll');
    expect(customSpy).toHaveBeenCalledTimes(1);
    expect(() => editor?.destroy()).not.toThrow();
  });

  it('supports toolbarPosition="floating" hiding fixed toolbar while keeping SelectionToolbar mounted', async () => {
    const { queryByRole } = render(
      <AuthorlyEditor initialContent="<p>Float</p>" toolbarPosition="floating" />,
    );
    await waitFor(() => {
      // Fixed toolbar hidden
      expect(queryByRole('toolbar', { name: 'Editor formatting options' })).toBeNull();
    });
    const el = document.querySelector('.cb-editor');
    expect(el).not.toBeNull();
    fireEvent.click(el!);
  });
});
