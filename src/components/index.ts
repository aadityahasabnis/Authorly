/**
 * Components Index (Explicit Named Exports)
 */

export {
  AuthorlyEditor,
  ContentBlocksEditor, // @deprecated - Use AuthorlyEditor instead
  type EditorRef,
  type GetHTMLOptions,
} from './Editor';
export {
  AuthorlyRenderer,
  ContentBlocksRenderer, // @deprecated - Use AuthorlyRenderer instead
  processHtml,
  type AuthorlyRendererProps,
  type ContentBlocksRendererProps, // @deprecated - Use AuthorlyRendererProps instead
  type ProcessHtmlOptions,
} from '../renderer/AuthorlyRenderer';
export {
  AuthorlyTOC,
  TableOfContents, // @deprecated - Use AuthorlyTOC instead
  parseHeadings,
  type TocItem,
  type AuthorlyTOCProps,
  type TableOfContentsProps, // @deprecated - Use AuthorlyTOCProps instead
} from '../renderer/AuthorlyTOC';
export { Toolbar } from './Toolbar';
export { SelectionToolbar, type SelectionToolbarProps } from './SelectionToolbar';
export { BlockMenu } from './BlockMenu';
export { BlockWrapper } from './BlockWrapper'; // @deprecated - Removed in 0.2.0
export { StatusBar, calculateReadingTime, type StatusBarProps } from './StatusBar';
export { MetadataPanel, type EditorMetadata, type MetadataPanelProps } from './MetadataPanel';
