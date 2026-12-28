import { createNodeId } from '../model/ids';
import { createParagraph } from '../model/schema';
import type { BlockNode, TextAlign } from '../model/types';

export function createTableBlock(rows = 3, cols = 3, hasHeaderRow = true): BlockNode {
  const safeRows = Math.max(1, Math.min(30, rows));
  const safeCols = Math.max(1, Math.min(12, cols));
  return {
    id: createNodeId('tbl'),
    type: 'table',
    attrs: { hasHeaderRow, striped: false },
    children: Array.from({ length: safeRows }, (_, r) => ({
      id: createNodeId('tr'),
      type: 'tableRow',
      attrs: hasHeaderRow && r === 0 ? { header: true } : {},
      children: Array.from({ length: safeCols }, () => ({
        id: createNodeId('tc'),
        type: 'tableCell',
        attrs: hasHeaderRow && r === 0 ? { header: true } : {},
        children: [createParagraph()],
      })),
    })),
  };
}

export function getTableColumnCount(table: BlockNode): number {
  const first = table.children?.[0];
  if (!first) return 0;
  return (first.children ?? []).reduce((sum, cell) => sum + (Number(cell.attrs.colSpan) || 1), 0);
}

export function addTableRow(table: BlockNode, afterRowIndex?: number): BlockNode {
  const rows = [...(table.children ?? [])];
  const colCount = Math.max(1, getTableColumnCount(table));
  const insertAt = afterRowIndex !== undefined ? Math.max(0, Math.min(afterRowIndex + 1, rows.length)) : rows.length;
  const newRow: BlockNode = {
    id: createNodeId('tr'),
    type: 'tableRow',
    attrs: {},
    children: Array.from({ length: colCount }, () => ({
      id: createNodeId('tc'),
      type: 'tableCell',
      attrs: {},
      children: [createParagraph()],
    })),
  };
  rows.splice(insertAt, 0, newRow);
  return { ...table, children: rows };
}

/**
 * Header-row guarded delete: prevents destroying the last row or deleting row 0 header accidentally
 * unless `allowDeleteHeader: true`.
 */
export function deleteTableRow(
  table: BlockNode,
  rowIndex: number,
  options?: { allowDeleteHeader?: boolean }
): BlockNode {
  const rows = [...(table.children ?? [])];
  if (rows.length <= 1) return table;
  const safeIdx = Math.max(0, Math.min(rowIndex, rows.length - 1));
  if (safeIdx === 0 && table.attrs.hasHeaderRow !== false && !options?.allowDeleteHeader) {
    return table; // Guarded header row!
  }
  rows.splice(safeIdx, 1);
  return { ...table, children: rows };
}

export function addTableColumn(table: BlockNode, afterColIndex?: number): BlockNode {
  const hasHeader = table.attrs.hasHeaderRow !== false;
  const rows = (table.children ?? []).map((row, rIdx) => {
    const cells = [...(row.children ?? [])];
    const insertAt = afterColIndex !== undefined ? Math.max(0, Math.min(afterColIndex + 1, cells.length)) : cells.length;
    cells.splice(insertAt, 0, {
      id: createNodeId('tc'),
      type: 'tableCell',
      attrs: hasHeader && rIdx === 0 ? { header: true } : {},
      children: [createParagraph()],
    });
    return { ...row, children: cells };
  });
  return { ...table, children: rows };
}

export function deleteTableColumn(table: BlockNode, colIndex: number): BlockNode {
  const colCount = getTableColumnCount(table);
  if (colCount <= 1) return table;
  const rows = (table.children ?? []).map((row) => {
    const cells = [...(row.children ?? [])];
    let colCursor = 0;
    const nextCells: BlockNode[] = [];
    for (const cell of cells) {
      const span = Math.max(1, Number(cell.attrs.colSpan) || 1);
      const start = colCursor;
      const end = colCursor + span - 1;
      colCursor += span;
      if (colIndex >= start && colIndex <= end) {
        if (span > 1) {
          nextCells.push({ ...cell, attrs: { ...cell.attrs, colSpan: span - 1 } });
        }
        // span === 1: remove cell
      } else {
        nextCells.push(cell);
      }
    }
    return { ...row, children: nextCells.length > 0 ? nextCells : [cells[0]] };
  });
  return { ...table, children: rows };
}

export function toggleTableHeaderRow(table: BlockNode): BlockNode {
  const nextHasHeader = table.attrs.hasHeaderRow === false;
  const rows = (table.children ?? []).map((row, rIdx) => {
    if (rIdx !== 0) return row;
    return {
      ...row,
      attrs: { ...row.attrs, header: nextHasHeader },
      children: (row.children ?? []).map((cell) => ({
        ...cell,
        attrs: { ...cell.attrs, header: nextHasHeader },
      })),
    };
  });
  return { ...table, attrs: { ...table.attrs, hasHeaderRow: nextHasHeader }, children: rows };
}

export function setTableCellAttrs(
  table: BlockNode,
  rowIndex: number,
  colIndex: number,
  patch: { align?: TextAlign; bgColor?: string; valign?: 'top' | 'middle' | 'bottom' }
): BlockNode {
  const rows = (table.children ?? []).map((row, rIdx) => {
    if (rIdx !== rowIndex) return row;
    return {
      ...row,
      children: (row.children ?? []).map((cell, cIdx) => {
        if (cIdx !== colIndex) return cell;
        return { ...cell, attrs: { ...cell.attrs, ...patch } };
      }),
    };
  });
  return { ...table, children: rows };
}
