import type { BlockDefinition, SlashMenuItem } from '../model/types';

export interface BlockRegistry {
  register: (def: BlockDefinition) => void;
  unregister: (type: string) => boolean;
  get: (type: string) => BlockDefinition | undefined;
  has: (type: string) => boolean;
  list: () => BlockDefinition[];
  getSlashItems: (enabledTypes?: Set<string>) => SlashMenuItem[];
  clone: () => BlockRegistry;
}

/**
 * Isolated per-instance block registry factory (zero forced global singleton mutation!).
 */
export function createBlockRegistry(initialDefinitions: BlockDefinition[] = []): BlockRegistry {
  const map = new Map<string, BlockDefinition>();
  for (const def of initialDefinitions) {
    map.set(def.type, def);
  }

  const registry: BlockRegistry = {
    register(def) {
      map.set(def.type, def);
    },
    unregister(type) {
      return map.delete(type);
    },
    get(type) {
      return map.get(type);
    },
    has(type) {
      return map.has(type);
    },
    list() {
      return Array.from(map.values());
    },
    getSlashItems(enabledTypes) {
      const items: SlashMenuItem[] = [];
      for (const def of map.values()) {
        if (!def.slashItems) continue;
        for (const item of def.slashItems) {
          if (enabledTypes && !enabledTypes.has(item.blockType) && !enabledTypes.has(item.id)) {
            continue;
          }
          items.push(item);
        }
      }
      return items;
    },
    clone() {
      return createBlockRegistry(Array.from(map.values()));
    },
  };

  return registry;
}
