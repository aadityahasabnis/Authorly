import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { executeAuthorlyCommand, getEffectiveBlockAlign, resolveAlignmentTargetId } from '../core/commands/bus';
import { createParagraph } from '../core/model/schema';
import type { AuthorlyDocument } from '../core/model/types';
import { serializeDocumentToHtml } from '../core/serialization/html-emitter';
import { parseHtmlToDocument } from '../core/serialization/html-parser';
import { AuthorlyStore } from '../core/state/store';
import { AuthorlyEditor } from '../react';
import { AuthorlyRenderer } from '../renderer';

function buildAlignmentDoc(): AuthorlyDocument {
  return {
    schemaVersion: 2,
    blocks: [
      {
        id: 'lst-1',
        type: 'list',
        attrs: { listType: 'bullet', align: 'center' },
        children: [
          {
            id: 'li-1',
            type: 'listItem',
            attrs: { align: 'right' },
            children: [{ id: 'p-li-1', type: 'paragraph', attrs: {}, content: [{ type: 'text', text: 'Right item' }] }],
          },
          {
            id: 'li-2',
            type: 'listItem',
            attrs: {},
            children: [{ id: 'p-li-2', type: 'paragraph', attrs: {}, content: [{ type: 'text', text: 'Inherited center item' }] }],
          },
        ],
      },
      {
        id: 'chk-1',
        type: 'list',
        attrs: { listType: 'check' },
        children: [
          {
            id: 'chk-li-1',
            type: 'listItem',
            attrs: { checked: true, align: 'center' },
            children: [{ id: 'p-chk-1', type: 'paragraph', attrs: {}, content: [{ type: 'text', text: 'Centered task' }] }],
          },
        ],
      },
      {
        id: 'qt-single',
        type: 'quote',
        attrs: { citation: 'Author' },
        children: [{ id: 'p-qt-1', type: 'paragraph', attrs: {}, content: [{ type: 'text', text: 'One line' }] }],
      },
      {
        id: 'qt-multi',
        type: 'quote',
        attrs: {},
        children: [
          { id: 'p-qt-2a', type: 'paragraph', attrs: {}, content: [{ type: 'text', text: 'First' }] },
          { id: 'p-qt-2b', type: 'paragraph', attrs: {}, content: [{ type: 'text', text: 'Second' }] },
        ],
      },
      {
        id: 'clt-1',
        type: 'callout',
        attrs: { calloutType: 'note', title: 'Notice', align: 'right' },
        children: [createParagraph('Body', 'p-clt-1')],
      },
      {
        id: 'acc-1',
        type: 'accordion',
        attrs: { title: 'Details', open: true, align: 'center' },
        children: [createParagraph('Inside', 'p-acc-1')],
      },
      {
        id: 'tgh-1',
        type: 'toggleHeading',
        attrs: { level: 2, title: 'Toggle', open: true, align: 'right' },
        children: [createParagraph('Body', 'p-tgh-1')],
      },
      {
        id: 'tbl-1',
        type: 'table',
        attrs: { hasHeaderRow: true },
        children: [
          {
            id: 'tr-1',
            type: 'tableRow',
            attrs: { header: true },
            children: [
              { id: 'th-1', type: 'tableCell', attrs: { header: true, align: 'left' }, children: [createParagraph('Left', 'p-th-1')] },
              { id: 'th-2', type: 'tableCell', attrs: { header: true, align: 'center' }, children: [createParagraph('Center', 'p-th-2')] },
              { id: 'th-3', type: 'tableCell', attrs: { header: true, align: 'right', valign: 'middle' }, children: [createParagraph('Right', 'p-th-3')] },
            ],
          },
        ],
      },
      {
        id: 'cod-1',
        type: 'code',
        attrs: { language: 'ts', code: 'const x = 1;' },
      },
      {
        id: 'vid-1',
        type: 'video',
        attrs: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', aspectRatio: '16:9', align: 'left' },
      },
      {
        id: 'exc-1',
        type: 'excalidraw',
        attrs: { imageUrl: 'https://example.com/diagram.png', align: 'right' },
      },
    ],
  };
}

describe('Authorly v2 Block-Level Alignment', () => {
  it('promotes alignment ownership to listItem, tableCell, and single-paragraph quote', () => {
    const doc = buildAlignmentDoc();
    expect(resolveAlignmentTargetId(doc.blocks, 'p-li-1')).toBe('li-1');
    expect(resolveAlignmentTargetId(doc.blocks, 'p-th-2')).toBe('th-2');
    expect(resolveAlignmentTargetId(doc.blocks, 'p-qt-1')).toBe('qt-single');
    expect(resolveAlignmentTargetId(doc.blocks, 'p-qt-2a')).toBe('p-qt-2a');
    expect(getEffectiveBlockAlign(doc.blocks, 'p-li-1')).toBe('right');
    expect(getEffectiveBlockAlign(doc.blocks, 'p-li-2')).toBe('center');
    expect(getEffectiveBlockAlign(doc.blocks, 'p-clt-1')).toBe('right');
  });

  it('clears conflicting inner paragraph align when promoting and guards non-alignable blocks', () => {
    const doc = buildAlignmentDoc();
    doc.blocks[0].children![1].children![0].attrs.align = 'left';
    const store = new AuthorlyStore({ initialDocument: doc });

    expect(executeAuthorlyCommand(store, 'setAlignment', { blockId: 'p-li-2', align: 'right' })).toBe(true);
    const updatedList = store.getDocument().blocks[0];
    expect(updatedList.children![1].attrs.align).toBe('right');
    expect(updatedList.children![1].children![0].attrs.align).toBeUndefined();

    expect(executeAuthorlyCommand(store, 'setAlignment', { blockId: 'cod-1', align: 'center' })).toBe(false);
    expect(executeAuthorlyCommand(store, 'setAlignment', { blockId: 'vid-1', align: 'justify' })).toBe(false);
    expect(executeAuthorlyCommand(store, 'setAlignment', { blockId: 'vid-1', align: 'right' })).toBe(true);
    expect(store.getDocument().blocks.find((b) => b.id === 'vid-1')?.attrs.align).toBe('right');
  });

  it('roundtrips alignment on lists, listItems, containers, tables, and media through HTML codecs', () => {
    const doc = buildAlignmentDoc();
    const html = serializeDocumentToHtml(doc, { mode: 'roundtrip' });
    const parsed = parseHtmlToDocument(html);

    const list = parsed.blocks.find((b) => b.type === 'list' && b.attrs.listType === 'bullet')!;
    expect(list.attrs.align).toBe('center');
    expect(list.children![0].attrs.align).toBe('right');

    const checkList = parsed.blocks.find((b) => b.type === 'list' && b.attrs.listType === 'check')!;
    expect(checkList.children![0].attrs.align).toBe('center');

    expect(parsed.blocks.find((b) => b.type === 'callout')?.attrs.align).toBe('right');
    expect(parsed.blocks.find((b) => b.type === 'accordion')?.attrs.align).toBe('center');
    expect(parsed.blocks.find((b) => b.type === 'toggleHeading')?.attrs.align).toBe('right');
    expect(parsed.blocks.find((b) => b.type === 'video')?.attrs.align).toBe('left');
    expect(parsed.blocks.find((b) => b.type === 'excalidraw')?.attrs.align).toBe('right');
  });

  it('achieves 1:1 alignment parity between AuthorlyEditor and AuthorlyRenderer (and zero code dots)', () => {
    const doc = buildAlignmentDoc();
    const { container: editorRoot } = render(<AuthorlyEditor initialDocument={doc} />);
    const { container: rendererRoot } = render(<AuthorlyRenderer document={doc} />);

    // Lists & list items carry data-authorly-align directly on <ul>/<li> in BOTH Editor and Renderer
    for (const root of [editorRoot, rendererRoot]) {
      expect(root.querySelector('ul.authorly-list-bullet')?.getAttribute('data-authorly-align')).toBe('center');
      expect(root.querySelector('ul.authorly-list-bullet > li')?.getAttribute('data-authorly-align')).toBe('right');
      expect(root.querySelector('li.authorly-checklist-item')?.getAttribute('data-authorly-align')).toBe('center');
      expect(root.querySelector('.authorly-callout')?.getAttribute('data-authorly-align')).toBe('right');
      expect(root.querySelector('.authorly-accordion')?.getAttribute('data-authorly-align')).toBe('center');
      expect(root.querySelector('.authorly-toggle-heading')?.getAttribute('data-authorly-align')).toBe('right');
      expect(root.querySelector('.authorly-video-figure')?.className).toContain('authorly-align-left');
      expect(root.querySelector('.authorly-excalidraw-figure')?.className).toContain('authorly-align-right');
      expect(root.querySelector('.authorly-code-dots')).toBeNull();

      const headers = Array.from(root.querySelectorAll('table th')) as HTMLElement[];
      expect(headers.map((th) => th.style.textAlign)).toEqual(['left', 'center', 'right']);
      expect(headers[2].style.verticalAlign).toBe('middle');
    }
  });
});
