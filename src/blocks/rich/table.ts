/**
 * Table Block (Canonical: `src/blocks/rich/table.ts`)
 */

import type { BlockDefinition, TableData, TableRow, TableCell } from '../../core/types';
import { generateId, safeSetInnerHTML } from '../../utils/helpers';

export const tableBlock: BlockDefinition<TableData> = {
  name: 'table',
  tag: 'table',
  editable: true,
  allowedChildren: ['text', 'inline'],
  className: 'cb-table',
  icon: 'table',
  label: 'Table',

  create(data?: Partial<TableData>): HTMLElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'cb-table-wrapper';
    wrapper.setAttribute('data-block-id', data?.id || generateId());
    wrapper.setAttribute('data-block-type', 'table');

    const table = document.createElement('table');
    table.className = 'cb-table';

    const rows = data?.rows || [
      { cells: [{ content: '' }, { content: '' }, { content: '' }] },
      { cells: [{ content: '' }, { content: '' }, { content: '' }] },
      { cells: [{ content: '' }, { content: '' }, { content: '' }] },
    ];
    const hasHeader = data?.hasHeader ?? true;

    rows.forEach((row, rowIndex) => {
      const tr = document.createElement('tr');
      tr.className = 'cb-table-row';

      row.cells.forEach((cell) => {
        const isHeaderCell = hasHeader && rowIndex === 0;
        const td = document.createElement(isHeaderCell ? 'th' : 'td');
        td.className = 'cb-table-cell';
        td.setAttribute('contenteditable', 'true');
        if (isHeaderCell) td.setAttribute('scope', 'col');
        safeSetInnerHTML(td, cell.content || '');

        if (cell.align) td.style.textAlign = cell.align;
        if (cell.colSpan && cell.colSpan > 1) td.colSpan = cell.colSpan;
        if (cell.rowSpan && cell.rowSpan > 1) td.rowSpan = cell.rowSpan;

        tr.appendChild(td);
      });

      table.appendChild(tr);
    });

    wrapper.appendChild(table);

    const controls = document.createElement('div');
    controls.className = 'cb-table-controls';
    controls.innerHTML = `
      <div class="cb-table-controls-group">
        <button type="button" class="cb-table-btn cb-table-btn-add" data-action="addRow" title="Add Row" aria-label="Add row">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 5v14"/><path d="M5 12h14"/>
          </svg>
          <span class="cb-table-btn-text">Row</span>
        </button>
        <button type="button" class="cb-table-btn cb-table-btn-add" data-action="addCol" title="Add Column" aria-label="Add column">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 5v14"/><path d="M5 12h14"/>
          </svg>
          <span class="cb-table-btn-text">Col</span>
        </button>
      </div>
      <div class="cb-table-controls-group">
        <button type="button" class="cb-table-btn cb-table-btn-remove" data-action="deleteRow" title="Delete Row" aria-label="Delete row">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M5 12h14"/>
          </svg>
          <span class="cb-table-btn-text">Row</span>
        </button>
        <button type="button" class="cb-table-btn cb-table-btn-remove" data-action="deleteCol" title="Delete Column" aria-label="Delete column">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M5 12h14"/>
          </svg>
          <span class="cb-table-btn-text">Col</span>
        </button>
      </div>
    `;
    wrapper.appendChild(controls);

    return wrapper;
  },

  getData(element: HTMLElement): TableData {
    const table = element.querySelector('table');
    const rows: TableRow[] = [];
    let hasHeader = false;
    const hasThead = Boolean(table?.querySelector('thead'));

    table?.querySelectorAll('tr').forEach((tr, rowIndex) => {
      const cells: TableCell[] = [];
      const inThead = tr.parentElement?.tagName.toLowerCase() === 'thead';

      tr.querySelectorAll('th, td').forEach((cell) => {
        if (cell.tagName === 'TH' && (inThead || (!hasThead && rowIndex === 0))) {
          hasHeader = true;
        }
        cells.push({
          content: cell.innerHTML,
          align: ((cell as HTMLTableCellElement).style.textAlign as TableCell['align']) || undefined,
          colSpan: (cell as HTMLTableCellElement).colSpan > 1 ? (cell as HTMLTableCellElement).colSpan : undefined,
          rowSpan: (cell as HTMLTableCellElement).rowSpan > 1 ? (cell as HTMLTableCellElement).rowSpan : undefined,
        });
      });

      rows.push({ cells });
    });

    return {
      id: element.getAttribute('data-block-id') || generateId(),
      type: 'table',
      rows,
      hasHeader,
    };
  },

  update(element: HTMLElement, data: Partial<TableData>): void {
    const table = element.querySelector('table');
    if (!table || !data.rows) return;

    // Preserve existing hasHeader when update() passes rows without explicit hasHeader
    const currentHasHeader =
      data.hasHeader ?? Boolean(table.querySelector('thead th, tr:first-child th'));

    table.innerHTML = '';
    data.rows.forEach((row, rowIndex) => {
      const tr = document.createElement('tr');
      tr.className = 'cb-table-row';

      row.cells.forEach((cell) => {
        const isHeaderCell = currentHasHeader && rowIndex === 0;
        const td = document.createElement(isHeaderCell ? 'th' : 'td');
        td.className = 'cb-table-cell';
        td.setAttribute('contenteditable', 'true');
        if (isHeaderCell) td.setAttribute('scope', 'col');
        safeSetInnerHTML(td, cell.content || '');

        if (cell.align) td.style.textAlign = cell.align;
        if (cell.colSpan && cell.colSpan > 1) td.colSpan = cell.colSpan;
        if (cell.rowSpan && cell.rowSpan > 1) td.rowSpan = cell.rowSpan;

        tr.appendChild(td);
      });

      table.appendChild(tr);
    });
  },
};

export function addTableRow(wrapper: HTMLElement, afterIndex?: number): void {
  const table = wrapper.querySelector('table');
  if (!table) return;

  const rows = table.querySelectorAll('tr');
  if (afterIndex !== undefined && (afterIndex < 0 || afterIndex >= rows.length)) {
    afterIndex = undefined;
  }

  const colCount = rows[0]?.querySelectorAll('th, td').length || 3;
  const tr = document.createElement('tr');
  tr.className = 'cb-table-row';

  for (let i = 0; i < colCount; i++) {
    const td = document.createElement('td');
    td.className = 'cb-table-cell';
    td.setAttribute('contenteditable', 'true');
    tr.appendChild(td);
  }

  if (afterIndex !== undefined && rows[afterIndex]) {
    rows[afterIndex].after(tr);
  } else {
    table.appendChild(tr);
  }
}

export function addTableColumn(wrapper: HTMLElement, afterIndex?: number): void {
  const table = wrapper.querySelector('table');
  if (!table) return;

  const rows = table.querySelectorAll('tr');
  if (rows.length === 0) return;

  const firstRowCellCount = rows[0].querySelectorAll('th, td').length;
  if (afterIndex !== undefined && (afterIndex < 0 || afterIndex >= firstRowCellCount)) {
    afterIndex = undefined;
  }

  rows.forEach((tr, rowIndex) => {
    const cells = tr.querySelectorAll('th, td');
    const isHeader = rowIndex === 0 && cells[0]?.tagName === 'TH';
    const cell = document.createElement(isHeader ? 'th' : 'td');
    cell.className = 'cb-table-cell';
    cell.setAttribute('contenteditable', 'true');
    if (isHeader) cell.setAttribute('scope', 'col');

    if (afterIndex !== undefined && cells[afterIndex]) {
      cells[afterIndex].after(cell);
    } else {
      tr.appendChild(cell);
    }
  });
}

export function deleteTableRow(wrapper: HTMLElement, index: number): boolean {
  const table = wrapper.querySelector('table');
  if (!table) return false;

  const rows = table.querySelectorAll('tr');
  if (rows.length <= 1 || index < 0 || index >= rows.length) return false;

  rows[index].remove();
  return true;
}

export function deleteTableColumn(wrapper: HTMLElement, index: number): boolean {
  const table = wrapper.querySelector('table');
  if (!table) return false;

  const rows = table.querySelectorAll('tr');
  const colCount = rows[0]?.querySelectorAll('th, td').length || 0;
  if (colCount <= 1 || index < 0 || index >= colCount) return false;

  rows.forEach((tr) => {
    const cells = tr.querySelectorAll('th, td');
    if (cells[index]) cells[index].remove();
  });
  return true;
}

export function setCellAlignment(
  cell: HTMLTableCellElement,
  align: 'left' | 'center' | 'right',
): void {
  cell.style.textAlign = align;
}

export function getFocusedCell(wrapper: HTMLElement): HTMLTableCellElement | null {
  const activeElement = document.activeElement;
  if (activeElement && wrapper.contains(activeElement)) {
    return activeElement.closest('td, th') as HTMLTableCellElement | null;
  }
  return null;
}

export function getCellPosition(cell: HTMLTableCellElement): { row: number; col: number } | null {
  const tr = cell.parentElement as HTMLTableRowElement | null;
  const table = tr?.closest('table');
  if (!tr || !table) return null;

  const rows = Array.from(table.querySelectorAll('tr'));
  const cells = Array.from(tr.querySelectorAll('th, td'));
  return { row: rows.indexOf(tr), col: cells.indexOf(cell) };
}
