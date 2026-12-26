/**
 * Thin compatibility re-export shim.
 * Canonical module lives in `src/renderer/AuthorlyTOC.tsx`.
 */

export {
  AuthorlyTOC,
  TableOfContents,
  parseHeadings,
  type TocItem,
  type AuthorlyTOCProps,
  type TableOfContentsProps,
} from '../renderer/AuthorlyTOC';
export { AuthorlyTOC as default } from '../renderer/AuthorlyTOC';
