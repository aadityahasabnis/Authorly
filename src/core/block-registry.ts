/**
 * Block Registry - Manages all block definitions.
 * Supports isolated per-editor instances via `createBlockRegistry()`
 * while retaining the default `blockRegistry` singleton for 0.x compatibility.
 */

import type { BlockDefinition, BlockType, BlockData } from './types';
import { generateId, safeSetInnerHTML } from '../utils/helpers';

class BlockRegistry {
  private blocks: Map<BlockType, BlockDefinition> = new Map();
  private defaultBlock: BlockType = 'paragraph';

  register(definition: BlockDefinition): void {
    this.blocks.set(definition.name, definition);
  }

  unregister(name: BlockType): void {
    this.blocks.delete(name);
  }

  get(name: BlockType): BlockDefinition | undefined {
    return this.blocks.get(name);
  }

  has(name: BlockType): boolean {
    return this.blocks.has(name);
  }

  getAll(): BlockDefinition[] {
    return Array.from(this.blocks.values());
  }

  getNames(): BlockType[] {
    return Array.from(this.blocks.keys());
  }

  setDefaultBlock(name: BlockType): void {
    if (this.has(name)) {
      this.defaultBlock = name;
    }
  }

  getDefaultBlock(): BlockType {
    return this.defaultBlock;
  }

  createBlock(type: BlockType, data?: Partial<BlockData>): HTMLElement | null {
    const definition = this.get(type);
    if (!definition) {
      return null;
    }

    const blockData = {
      ...data,
      id: data?.id || generateId(),
      type,
    } as BlockData;

    const element = definition.create(blockData);
    element.setAttribute('data-block-id', blockData.id);
    element.setAttribute('data-block-type', type);

    return element;
  }

  getBlockType(element: HTMLElement): BlockType | null {
    return element.getAttribute('data-block-type') as BlockType | null;
  }

  getBlockData(element: HTMLElement): BlockData | null {
    const type = this.getBlockType(element);
    if (!type) return null;

    const definition = this.get(type);
    if (!definition) return null;

    return definition.getData(element);
  }

  updateBlock(element: HTMLElement, data: Partial<BlockData>): void {
    const type = this.getBlockType(element);
    if (!type) return;

    const definition = this.get(type);
    if (!definition) return;

    definition.update(element, data);
  }

  /**
   * Transform a block to a different type by extracting clean structured data
   * via `currentDefinition.getData(element)` rather than copying raw wrapper HTML.
   */
  transformBlock(
    element: HTMLElement,
    newType: BlockType,
    extraData?: Partial<BlockData>,
  ): HTMLElement | null {
    const currentType = this.getBlockType(element);
    if (!currentType) return null;
    if (currentType === newType && !extraData) return element;

    const currentDefinition = this.get(currentType);
    const newDefinition = this.get(newType);
    if (!currentDefinition || !newDefinition) return null;

    const currentData = currentDefinition.getData(element) as unknown as Record<string, unknown>;
    const id = element.getAttribute('data-block-id') || generateId();

    let textContent = '';
    if (typeof currentData.content === 'string') {
      textContent = currentData.content;
    } else if (Array.isArray(currentData.items)) {
      textContent = currentData.items
        .map((item: { content?: string }) => item?.content || '')
        .filter(Boolean)
        .join(' ');
    } else if (typeof currentData.title === 'string') {
      textContent = currentData.title;
    }

    const createPayload: Record<string, unknown> = {
      id,
      type: newType,
      ...(extraData as Record<string, unknown> | undefined),
    };

    if (
      newType === 'bulletList' ||
      newType === 'numberedList' ||
      newType === 'checkList'
    ) {
      if (!createPayload.items) {
        createPayload.items = Array.isArray(currentData.items)
          ? currentData.items
          : [{ id: generateId(), content: textContent }];
      }
    } else if (createPayload.content === undefined && textContent) {
      createPayload.content = textContent;
    }

    if (createPayload.align === undefined && currentData.align) {
      createPayload.align = currentData.align;
    }

    const newElement = this.createBlock(newType, createPayload as Partial<BlockData>);
    if (!newElement) return null;

    // Fallback transfer only if block did not already populate its editable content
    if (newDefinition.editable && textContent) {
      const editableChild =
        newElement.querySelector('[contenteditable="true"]') ||
        (newElement.getAttribute('contenteditable') === 'true' ? newElement : null);
      if (
        editableChild instanceof HTMLElement &&
        !editableChild.innerHTML.trim() &&
        !editableChild.textContent?.trim()
      ) {
        safeSetInnerHTML(editableChild, textContent);
      }
    }

    return newElement;
  }
}

/**
 * Create an isolated block registry instance (optionally pre-seeded with definitions).
 */
export function createBlockRegistry(definitions: BlockDefinition[] = []): BlockRegistry {
  const registry = new BlockRegistry();
  for (const def of definitions) {
    registry.register(def);
  }
  return registry;
}

// Default singleton instance retained for 0.x compatibility
export const blockRegistry = new BlockRegistry();

export { BlockRegistry };
