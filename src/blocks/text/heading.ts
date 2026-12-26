/**
 * Heading Block (H1-H6) — Single parameterized factory (Canonical: `src/blocks/text/heading.ts`)
 */

import type { BlockDefinition, HeadingData, HeadingLevel } from '../../core/types';
import { generateId, safeSetInnerHTML } from '../../utils/helpers';

function clampLevel(level?: number): HeadingLevel {
  const n = typeof level === 'number' && Number.isFinite(level) ? Math.round(level) : 2;
  return Math.max(1, Math.min(6, n)) as HeadingLevel;
}

function createHeadingDefinition(defaultLevel: HeadingLevel): BlockDefinition<HeadingData> {
  return {
    name: 'heading',
    tag: `h${defaultLevel}`,
    editable: true,
    allowedChildren: ['text', 'inline'],
    className: `cb-heading cb-h${defaultLevel}`,
    icon: `heading${defaultLevel}`,
    label: defaultLevel === 1 ? 'Title' : `Heading ${defaultLevel}`,
    shortcut: `Ctrl+${defaultLevel}`,

    create(data?: Partial<HeadingData>): HTMLElement {
      const level = clampLevel(data?.level ?? defaultLevel);
      const heading = document.createElement(`h${level}`);
      heading.className = `cb-heading cb-h${level}`;
      heading.setAttribute('contenteditable', 'true');
      heading.setAttribute('data-block-id', data?.id || generateId());
      heading.setAttribute('data-block-type', 'heading');
      heading.setAttribute('data-heading-level', String(level));

      if (data?.content) {
        safeSetInnerHTML(heading, data.content);
      } else {
        heading.setAttribute('data-placeholder', level === 1 ? 'Title' : `Heading ${level}`);
      }

      if (data?.align) {
        heading.style.textAlign = data.align;
        heading.setAttribute('data-align', data.align);
      }

      return heading;
    },

    getData(element: HTMLElement): HeadingData {
      const levelAttr = element.getAttribute('data-heading-level');
      const tagLevel = parseInt(element.tagName.charAt(1), 10);
      const level = clampLevel(
        levelAttr ? parseInt(levelAttr, 10) : Number.isFinite(tagLevel) ? tagLevel : defaultLevel,
      );
      const rawAlign = element.getAttribute('data-align') || element.style.textAlign || undefined;

      return {
        id: element.getAttribute('data-block-id') || generateId(),
        type: 'heading',
        level,
        content: element.innerHTML,
        align: rawAlign as HeadingData['align'],
      };
    },

    update(element: HTMLElement, data: Partial<HeadingData>): void {
      let target = element;

      if (data.level !== undefined) {
        const nextLevel = clampLevel(data.level);
        const currentTag = element.tagName.toLowerCase();
        if (currentTag !== `h${nextLevel}` && element.parentNode) {
          const replacement = document.createElement(`h${nextLevel}`);
          for (const attr of Array.from(element.attributes)) {
            replacement.setAttribute(attr.name, attr.value);
          }
          while (element.firstChild) {
            replacement.appendChild(element.firstChild);
          }
          replacement.classList.remove(
            'cb-h1',
            'cb-h2',
            'cb-h3',
            'cb-h4',
            'cb-h5',
            'cb-h6',
          );
          replacement.classList.add('cb-heading', `cb-h${nextLevel}`);
          replacement.setAttribute('data-heading-level', String(nextLevel));
          element.parentNode.replaceChild(replacement, element);
          target = replacement;
        } else {
          target.classList.remove('cb-h1', 'cb-h2', 'cb-h3', 'cb-h4', 'cb-h5', 'cb-h6');
          target.classList.add('cb-heading', `cb-h${nextLevel}`);
          target.setAttribute('data-heading-level', String(nextLevel));
        }
      }

      if (data.content !== undefined) {
        safeSetInnerHTML(target, data.content);
        if (data.content) {
          target.removeAttribute('data-placeholder');
        } else {
          const lvl = clampLevel(parseInt(target.getAttribute('data-heading-level') || '2', 10));
          target.setAttribute('data-placeholder', lvl === 1 ? 'Title' : `Heading ${lvl}`);
        }
      }

      if ('align' in data) {
        if (data.align) {
          target.style.textAlign = data.align;
          target.setAttribute('data-align', data.align);
        } else {
          target.style.textAlign = '';
          target.removeAttribute('data-align');
        }
      }
    },
  };
}

/** Single canonical parameterized heading definition (default level 2). */
export const headingBlock = createHeadingDefinition(2);

// Compatibility level definitions retained for 0.x consumers
export const heading1Block = createHeadingDefinition(1);
export const heading2Block = createHeadingDefinition(2);
export const heading3Block = createHeadingDefinition(3);
export const heading4Block = createHeadingDefinition(4);
export const heading5Block = createHeadingDefinition(5);
export const heading6Block = createHeadingDefinition(6);

/** Factory helper for creating heading elements at level 1–6. */
export function createHeading(level: HeadingLevel, data?: Partial<HeadingData>): HTMLElement {
  return headingBlock.create({ ...data, level: clampLevel(level), type: 'heading' });
}
