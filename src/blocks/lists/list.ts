/**
 * List Blocks (Bullet, Numbered, Checklist) (Canonical: `src/blocks/lists/list.ts`)
 */

import type { BlockDefinition, ListData, ListItem } from '../../core/types';
import { generateId, safeSetInnerHTML } from '../../utils/helpers';

type ListType = 'bulletList' | 'numberedList' | 'checkList';

function escapeAttrValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

function resolveListTypeFromElement(el: Element): ListType {
  if (el.tagName.toLowerCase() === 'ol') return 'numberedList';
  if (
    el.classList.contains('cb-checkList') ||
    el.classList.contains('cb-checklist') ||
    el.querySelector(':scope > li > div > input[type="checkbox"], :scope > li > input[type="checkbox"]')
  ) {
    return 'checkList';
  }
  return 'bulletList';
}

function createListItemElement(item: ListItem, type: ListType): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'cb-list-item';
  li.setAttribute('data-item-id', item.id);

  if (type === 'checkList') {
    const wrapper = document.createElement('div');
    wrapper.className = 'cb-checklist-wrapper';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'cb-checkbox';
    checkbox.checked = Boolean(item.checked);
    if (item.checked) {
      checkbox.setAttribute('checked', '');
    }

    const content = document.createElement('span');
    content.className = 'cb-checklist-content';
    content.setAttribute('contenteditable', 'true');
    safeSetInnerHTML(content, item.content);

    wrapper.appendChild(checkbox);
    wrapper.appendChild(content);
    li.appendChild(wrapper);

    if (item.checked) {
      li.classList.add('cb-checked');
    }
  } else {
    li.setAttribute('contenteditable', 'true');
    safeSetInnerHTML(li, item.content);
  }

  if (item.children && item.children.length > 0) {
    const childType: ListType = item.childrenListType || type;
    const nestedList = document.createElement(childType === 'numberedList' ? 'ol' : 'ul');
    nestedList.className = `cb-nested-list cb-${childType}`;
    nestedList.setAttribute('data-list-type', childType);
    item.children.forEach((child) => {
      nestedList.appendChild(createListItemElement(child, childType));
    });
    li.appendChild(nestedList);
  }

  return li;
}

export function parseListItems(listElement: HTMLElement, type: ListType): ListItem[] {
  const items: ListItem[] = [];

  listElement.querySelectorAll(':scope > li').forEach((li) => {
    const item: ListItem = {
      id: li.getAttribute('data-item-id') || generateId(),
      content: '',
      checked: false,
      children: [],
    };

    if (type === 'checkList') {
      const checkbox = li.querySelector(
        ':scope > .cb-checklist-wrapper > input[type="checkbox"], :scope > div > input[type="checkbox"], :scope > input[type="checkbox"]',
      ) as HTMLInputElement | null;
      const content = li.querySelector(
        ':scope > .cb-checklist-wrapper > .cb-checklist-content, :scope > div > span, :scope > span',
      );
      item.checked = checkbox ? checkbox.checked || checkbox.hasAttribute('checked') : false;
      item.content = content?.innerHTML || '';
    } else {
      const clone = li.cloneNode(true) as HTMLElement;
      clone.querySelectorAll(':scope > ul, :scope > ol').forEach((n) => n.remove());
      item.content = clone.innerHTML;
    }

    const nestedList = li.querySelector(':scope > ul, :scope > ol');
    if (nestedList instanceof HTMLElement) {
      const nestedType = resolveListTypeFromElement(nestedList);
      item.childrenListType = nestedType;
      item.children = parseListItems(nestedList, nestedType);
    }

    items.push(item);
  });

  return items;
}

function createListBlock(type: ListType): BlockDefinition<ListData> {
  const tag = type === 'numberedList' ? 'ol' : 'ul';

  return {
    name: type,
    tag,
    editable: true,
    allowedChildren: ['text', 'inline', 'block'],
    className: `cb-list cb-${type}`,
    icon: type === 'bulletList' ? 'list' : type === 'numberedList' ? 'listOrdered' : 'checkList',
    label: type === 'bulletList' ? 'Bullet List' : type === 'numberedList' ? 'Numbered List' : 'Checklist',
    shortcut: type === 'bulletList' ? 'Ctrl+Shift+8' : type === 'numberedList' ? 'Ctrl+Shift+7' : undefined,

    create(data?: Partial<ListData>): HTMLElement {
      const list = document.createElement(tag);
      list.className = `cb-list cb-${type}`;
      list.setAttribute('data-block-id', data?.id || generateId());
      list.setAttribute('data-block-type', type);

      if (data?.items && data.items.length > 0) {
        data.items.forEach((item) => {
          list.appendChild(createListItemElement(item, type));
        });
      } else {
        const defaultContent =
          data && 'content' in data && typeof (data as { content?: unknown }).content === 'string'
            ? (data as { content: string }).content
            : '';
        list.appendChild(
          createListItemElement({ id: generateId(), content: defaultContent, checked: false }, type),
        );
      }

      return list;
    },

    getData(element: HTMLElement): ListData {
      return {
        id: element.getAttribute('data-block-id') || generateId(),
        type,
        items: parseListItems(element, type),
      };
    },

    update(element: HTMLElement, data: Partial<ListData>): void {
      if (data.items) {
        element.innerHTML = '';
        data.items.forEach((item) => {
          element.appendChild(createListItemElement(item, type));
        });
      }
    },
  };
}

export const bulletListBlock = createListBlock('bulletList');
export const numberedListBlock = createListBlock('numberedList');
export const checkListBlock = createListBlock('checkList');

export function addListItem(
  listElement: HTMLElement,
  afterItemId?: string,
  content = '',
): ListItem {
  const type =
    (listElement.getAttribute('data-block-type') as ListType | null) ||
    resolveListTypeFromElement(listElement);
  const item: ListItem = { id: generateId(), content, checked: false };
  const li = createListItemElement(item, type);

  if (afterItemId) {
    const afterLi = listElement.querySelector(`[data-item-id="${escapeAttrValue(afterItemId)}"]`);
    if (afterLi && afterLi.parentElement === listElement) {
      afterLi.after(li);
    } else {
      listElement.appendChild(li);
    }
  } else {
    listElement.appendChild(li);
  }

  const editable = type === 'checkList' ? li.querySelector('.cb-checklist-content') : li;
  if (editable instanceof HTMLElement) editable.focus();

  return item;
}

export function removeListItem(listElement: HTMLElement, itemId: string): boolean {
  const li = listElement.querySelector(`[data-item-id="${escapeAttrValue(itemId)}"]`);
  if (!li) return false;

  const ownerList = li.parentElement || listElement;
  const items = ownerList.querySelectorAll(':scope > li');
  if (items.length <= 1 && ownerList === listElement) {
    const content = li.querySelector(':scope > .cb-checklist-wrapper > .cb-checklist-content, :scope > div > .cb-checklist-content') || li;
    if (content instanceof HTMLElement) content.innerHTML = '';
    return false;
  }

  // Promote nested items in original order (spreading avoids reversing them!)
  const nestedList = li.querySelector(':scope > ul, :scope > ol');
  if (nestedList) {
    const nestedItems = Array.from(nestedList.querySelectorAll(':scope > li'));
    if (nestedItems.length > 0) {
      li.after(...nestedItems);
    }
  }

  li.remove();
  if (ownerList !== listElement && ownerList.children.length === 0) {
    ownerList.remove();
  }
  return true;
}

export function toggleChecklistItem(li: HTMLElement): boolean {
  const checkbox = li.querySelector(
    ':scope > .cb-checklist-wrapper > input[type="checkbox"], :scope > div > input[type="checkbox"], :scope > input[type="checkbox"]',
  ) as HTMLInputElement | null;
  if (!checkbox) return false;

  checkbox.checked = !checkbox.checked;
  // Sync HTML checked attribute so outerHTML / getHTML() reflects state accurately
  if (checkbox.checked) {
    checkbox.setAttribute('checked', '');
  } else {
    checkbox.removeAttribute('checked');
  }
  li.classList.toggle('cb-checked', checkbox.checked);
  return checkbox.checked;
}

export function indentListItem(li: HTMLElement): boolean {
  const prevLi = li.previousElementSibling as HTMLElement | null;
  if (!prevLi) return false;

  const listElement = li.parentElement;
  if (!listElement) return false;

  const type: ListType =
    (listElement.getAttribute('data-block-type') as ListType | null) ||
    (listElement.getAttribute('data-list-type') as ListType | null) ||
    resolveListTypeFromElement(listElement);
  const tag = type === 'numberedList' ? 'ol' : 'ul';

  let nestedList = prevLi.querySelector(`:scope > ${tag}`) as HTMLElement | null;
  if (!nestedList) {
    nestedList = document.createElement(tag);
    nestedList.className = `cb-list cb-nested-list cb-${type}`;
    nestedList.setAttribute('data-list-type', type);
    prevLi.appendChild(nestedList);
  }

  nestedList.appendChild(li);
  return true;
}

export function outdentListItem(li: HTMLElement): boolean {
  const parentList = li.parentElement;
  if (!parentList || !parentList.classList.contains('cb-nested-list')) {
    return false;
  }

  const parentLi = parentList.parentElement;
  const grandparentList = parentLi?.parentElement;
  if (!parentLi || !grandparentList) return false;

  grandparentList.insertBefore(li, parentLi.nextSibling);
  if (parentList.children.length === 0) {
    parentList.remove();
  }
  return true;
}
