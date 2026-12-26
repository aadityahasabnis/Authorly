/**
 * Blocks Index - Canonical exports (deduplicated single imports)
 */

import type { BlockDefinition } from '../core/types';
import { paragraphBlock } from './text/paragraph';
import {
  headingBlock,
  heading1Block,
  heading2Block,
  heading3Block,
  heading4Block,
  heading5Block,
  heading6Block,
  createHeading,
} from './text/heading';
import { quoteBlock, addCitation, removeCitation } from './text/quote';
import {
  bulletListBlock,
  numberedListBlock,
  checkListBlock,
  parseListItems,
  addListItem,
  removeListItem,
  toggleChecklistItem,
  indentListItem,
  outdentListItem,
} from './lists/list';
import {
  accordionBlock,
  toggleAccordion,
  setAccordionOpen,
  handleAccordionDelegatedClick,
  handleAccordionDelegatedKeydown,
} from './rich/accordion';
import {
  codeBlock,
  setLanguage,
  getCode,
  LANGUAGES,
  normalizeCodeLanguage,
  handleCodeDelegatedClick,
  handleCodeDelegatedChange,
} from './rich/code';
import { calloutBlock, CALLOUT_ICONS, setCalloutType, addCalloutTitle } from './rich/callout';
import {
  tableBlock,
  addTableRow,
  addTableColumn,
  deleteTableRow,
  deleteTableColumn,
  setCellAlignment,
  getFocusedCell,
  getCellPosition,
} from './rich/table';
import { dividerBlock, setDividerStyle } from './rich/divider';
import {
  dateBlock,
  formatDate,
  parseDate,
  getToday,
  getTomorrow,
  getYesterday,
  setDate,
} from './rich/date';
import {
  imageBlock,
  addImageControls,
  setImageSrc,
  setImageAlign,
  createImageFromFile,
  cropImage,
  createCropModal,
} from './media/image';
import { videoBlock, setVideoSrc, getEmbedUrl } from './media/video';
import { linkPreviewBlock } from './media/linkPreview';
import { excalidrawBlock } from './embeds/excalidraw';

export {
  paragraphBlock,
  headingBlock,
  heading1Block,
  heading2Block,
  heading3Block,
  heading4Block,
  heading5Block,
  heading6Block,
  createHeading,
  bulletListBlock,
  numberedListBlock,
  checkListBlock,
  parseListItems,
  addListItem,
  removeListItem,
  toggleChecklistItem,
  indentListItem,
  outdentListItem,
  quoteBlock,
  addCitation,
  removeCitation,
  codeBlock,
  setLanguage,
  getCode,
  LANGUAGES,
  normalizeCodeLanguage,
  handleCodeDelegatedClick,
  handleCodeDelegatedChange,
  imageBlock,
  addImageControls,
  setImageSrc,
  setImageAlign,
  createImageFromFile,
  cropImage,
  createCropModal,
  videoBlock,
  setVideoSrc,
  getEmbedUrl,
  dividerBlock,
  setDividerStyle,
  calloutBlock,
  CALLOUT_ICONS,
  setCalloutType,
  addCalloutTitle,
  accordionBlock,
  toggleAccordion,
  setAccordionOpen,
  handleAccordionDelegatedClick,
  handleAccordionDelegatedKeydown,
  dateBlock,
  formatDate,
  parseDate,
  getToday,
  getTomorrow,
  getYesterday,
  setDate,
  tableBlock,
  addTableRow,
  addTableColumn,
  deleteTableRow,
  deleteTableColumn,
  setCellAlignment,
  getFocusedCell,
  getCellPosition,
  linkPreviewBlock,
  excalidrawBlock,
};

/**
 * All built-in block definitions (single parameterized `headingBlock` entry).
 */
export const allBlocks: BlockDefinition[] = [
  paragraphBlock,
  headingBlock,
  bulletListBlock,
  numberedListBlock,
  checkListBlock,
  quoteBlock,
  codeBlock,
  imageBlock,
  videoBlock,
  dividerBlock,
  calloutBlock,
  accordionBlock,
  dateBlock,
  tableBlock,
  linkPreviewBlock,
  excalidrawBlock,
] as BlockDefinition[];

/**
 * Default blocks for minimal editor.
 */
export const defaultBlocks: BlockDefinition[] = [
  paragraphBlock,
  headingBlock,
  bulletListBlock,
  numberedListBlock,
  quoteBlock,
  codeBlock,
  imageBlock,
  dividerBlock,
] as BlockDefinition[];

/**
 * Block map by canonical block name.
 */
export const blockMap = new Map<string, BlockDefinition>(
  allBlocks.map((block) => [block.name, block]),
);

export function getBlockDefinition(name: string): BlockDefinition | undefined {
  return blockMap.get(name);
}
