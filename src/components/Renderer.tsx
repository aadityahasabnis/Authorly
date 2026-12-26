/**
 * Thin compatibility re-export shim.
 * Canonical modules live in `src/renderer/AuthorlyRenderer.tsx` and `src/renderer/process-html.ts`.
 */

export {
  AuthorlyRenderer,
  ContentBlocksRenderer,
  processHtml,
  type AuthorlyRendererProps,
  type ContentBlocksRendererProps,
  type ProcessHtmlOptions,
} from '../renderer/AuthorlyRenderer';
export { AuthorlyRenderer as default } from '../renderer/AuthorlyRenderer';
