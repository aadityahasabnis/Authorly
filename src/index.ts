/**
 * Authorly — Rich Text Editor for Blogs & Publishing
 * Explicit public API surface (zero wildcard leaks, zero internal helper exports).
 *
 * @packageDocumentation
 */

// Styles
import './styles/editor.css';
import './styles/renderer.css';

// Main components
export {
  AuthorlyEditor,
  ContentBlocksEditor, // @deprecated - Use AuthorlyEditor instead
  type EditorRef,
  type GetHTMLOptions,
} from './components/Editor';
export {
  AuthorlyRenderer,
  ContentBlocksRenderer, // @deprecated - Use AuthorlyRenderer instead
  processHtml,
  type AuthorlyRendererProps,
  type ContentBlocksRendererProps, // @deprecated - Use AuthorlyRendererProps instead
  type ProcessHtmlOptions,
} from './renderer/AuthorlyRenderer';
export {
  AuthorlyTOC,
  TableOfContents, // @deprecated - Use AuthorlyTOC instead
  parseHeadings,
  type TocItem,
  type AuthorlyTOCProps,
  type TableOfContentsProps, // @deprecated - Use AuthorlyTOCProps instead
} from './renderer/AuthorlyTOC';
export { Toolbar } from './components/Toolbar';
export { SelectionToolbar, type SelectionToolbarProps } from './components/SelectionToolbar';
export { BlockMenu } from './components/BlockMenu';
export { BlockWrapper } from './components/BlockWrapper'; // @deprecated - Removed in 0.2.0
export { StatusBar, calculateReadingTime, type StatusBarProps } from './components/StatusBar';
export { MetadataPanel, type EditorMetadata, type MetadataPanelProps } from './components/MetadataPanel';

// Core types, registry, selection & commands
export { blockRegistry, createBlockRegistry, BlockRegistry } from './core/block-registry';
export type {
  BlockType,
  HeadingLevel,
  InlineFormat,
  CalloutType,
  BlockDefinition,
  BaseBlockData,
  ParagraphData,
  HeadingData,
  ListData,
  ListItem,
  QuoteData,
  CodeData,
  ImageData,
  VideoData,
  DividerData,
  CalloutData,
  AccordionData,
  TableData,
  TableRow,
  TableCell,
  DateData,
  LinkPreviewMeta,
  LinkPreviewBlockData,
  ExcalidrawData,
  BlockData,
  EditorConfig,
  HistoryEntry,
  EditorState,
  CommandName,
  Command,
  EditorInstance,
  EditorEvents,
  Point,
  Rect,
  DragState,
  AuthorlyEditorProps,
  ContentBlocksEditorProps,
  ToolbarProps,
  BlockMenuProps,
} from './core/types';
export {
  getSelectionState,
  saveSelection as saveSelectionState,
  restoreSelection as restoreSelectionState,
  getSelectedText,
  getSelectedHtml,
  isSelectionInElement,
  isMultiBlockSelection,
  selectAllInElement,
  collapseToStart,
  collapseToEnd,
  setCursorPosition,
  getCursorOffset,
  isCursorAtStart,
  isCursorAtEnd,
  moveCursorToStart,
  moveCursorToEnd,
  wrapSelection,
  unwrapElement,
  findElementsInSelection,
  type SelectionState,
} from './core/selection';
export {
  isFormatActive,
  toggleFormat,
  toggleBold,
  toggleItalic,
  toggleUnderline,
  toggleStrikethrough,
  toggleInlineCode,
  insertLink,
  removeLink,
  setTextColor,
  setHighlightColor,
  setFontFamily,
  setFontSize,
  setAlignment,
  clearFormatting,
  insertBlock,
  deleteBlock,
  moveBlockUp,
  moveBlockDown,
  duplicateBlock,
  transformBlock,
  mergeBlocks,
  splitBlock,
  indentBlock,
  outdentBlock,
  createCommandExecutor,
} from './core/commands';

// Blocks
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
  imageBlock,
  setImageSrc,
  setImageAlign,
  createImageFromFile,
  videoBlock,
  setVideoSrc,
  getEmbedUrl,
  dividerBlock,
  setDividerStyle,
  calloutBlock,
  setCalloutType,
  addCalloutTitle,
  accordionBlock,
  toggleAccordion,
  setAccordionOpen,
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
  allBlocks,
  defaultBlocks,
  blockMap,
  getBlockDefinition,
} from './blocks';

// Utilities & OpenGraph
export {
  generateId,
  deepClone,
  debounce,
  throttle,
  isBlockElement,
  getBlockFromChild,
  getTextContent,
  countWords,
  countCharacters,
  isSelectionCollapsed,
  getSelectionRange,
  setSelectionRange,
  saveSelection,
  restoreSelection,
  placeCursorAtEnd,
  placeCursorAtStart,
  isElementEmpty,
  stripHtml,
  slugify,
  generateHeadingId,
  resetHeadingIds,
  escapeHtml,
  parseHtml,
  safeSetInnerHTML,
  createElementFromHTML,
  serializeElement,
  getElementIndex,
  insertAfter,
  insertBefore,
  swapElements,
  matchesKeyCombo,
  createElement,
  isMobile,
  isTouchDevice,
  getComputedStyleValue,
  nextFrame,
  cancelFrame,
  storage,
  EventEmitter,
} from './utils/helpers';
export {
  isValidUrl,
  normalizeUrl,
  isVideoUrl,
  fetchLinkPreview,
  fetchLinkPreviewFromBackend,
  extractDomain,
  getFaviconUrl,
  clearPreviewCache,
  type LinkPreviewData,
  type FetchLinkPreviewOptions,
} from './media/opengraph';

// Media / Upload services & config helpers (no internal warning helpers exported!)
export {
  createCloudinaryConfig,
  createS3Config,
  createCustomUploadConfig,
  validateCloudinaryEnv,
  validateS3Env,
} from './media/config-helpers';
export { ImageUploadService, isUploadConfigValid } from './media/upload-service';
export { uploadToCloudinary, optimizeCloudinaryUrl, generateCloudinarySrcset } from './media/adapters/cloudinary';
export { uploadToS3, generateS3Url, generateCloudFrontUrl } from './media/adapters/s3-presigned';
export {
  UploadError,
  type UploadResult,
  type UploadProgress,
  type CloudinaryConfig,
  type S3Config,
  type CustomUploadFunction,
  type UploadConfig,
} from './media/types';

// Serialization & Sanitization
// SECURITY NOTE: All external HTML content MUST be sanitized via these functions
export {
  sanitizeHtml,
  sanitizePaste,
  convertPlainTextToHtml,
  normalizeHtml,
  sanitizeUrl,
  isSafeUrl,
  getSafeEmbedUrl,
  escapeHtmlText,
  type SanitizeOptions,
  type UrlContext,
} from './serialization/sanitize';

// Drag & drop
export {
  initDragDrop,
  createDragHandle,
  isDragDropSupported,
  type DragHandleState,
  type DragDropOptions,
} from './drag/drag-handle';

// Icons (re-export from lucide-react)
export { iconMap, getIcon, type IconName } from './icons';
