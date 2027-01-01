export type NodeId = string;

export type TextAlign = 'left' | 'center' | 'right' | 'justify';

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export type ListType = 'bullet' | 'ordered' | 'check';

export type OrderedListStyle = 'decimal' | 'lower-alpha' | 'upper-alpha' | 'lower-roman' | 'upper-roman';

export type CalloutType = 'info' | 'note' | 'tip' | 'success' | 'warning' | 'error';

export type DividerStyle = 'solid' | 'dashed' | 'dotted' | 'double' | 'stars';

export type ImageAlign = 'left' | 'center' | 'right' | 'full' | 'float-left' | 'float-right';

export type VideoAspectRatio = '16:9' | '4:3' | '1:1' | '9:16';

export type LinkPreviewLayout = 'card' | 'compact';

export type TextCaseMode = 'uppercase' | 'lowercase' | 'titlecase' | 'sentencecase';

export type DateTokenFormat = 'short' | 'medium' | 'long' | 'relative' | 'iso';

export type EditorPreset = 'full' | 'minimal' | 'floating' | 'headless';

export type ThemeMode = 'light' | 'dark' | 'system' | 'high-contrast';

export type RootBlockType =
  | 'paragraph'
  | 'heading'
  | 'toggleHeading'
  | 'quote'
  | 'list'
  | 'code'
  | 'callout'
  | 'accordion'
  | 'table'
  | 'columns'
  | 'divider'
  | 'image'
  | 'video'
  | 'linkPreview'
  | 'excalidraw'
  | 'math'
  | 'mermaid';

export type InternalBlockType =
  | 'listItem'
  | 'tableRow'
  | 'tableCell'
  | 'column'
  | 'footnoteItem';

export type BuiltInBlockType = RootBlockType | InternalBlockType;

/** User-friendly slash / config names matching logical block concepts. */
export type PublicBlockName =
  | RootBlockType
  | 'bulletList'
  | 'orderedList'
  | 'checkList'
  | 'date'
  | 'time'
  | 'footnotes';

export type Mark =
  | { type: 'bold' }
  | { type: 'italic' }
  | { type: 'underline' }
  | { type: 'strikethrough' }
  | { type: 'code' }
  | { type: 'sup' }
  | { type: 'sub' }
  | {
      type: 'link';
      attrs: {
        href: string;
        target?: '_blank' | '_self';
        rel?: string;
        title?: string;
      };
    }
  | { type: 'highlight'; attrs: { color: string } }
  | { type: 'textColor'; attrs: { color: string } }
  | { type: 'fontFamily'; attrs: { family: string } }
  | { type: 'fontSize'; attrs: { size: string } }
  | {
      type: 'comment';
      attrs: {
        threadId: string;
        resolved?: boolean;
      };
    }
  | {
      type: 'suggestion';
      attrs: {
        id: string;
        kind: 'insert' | 'delete' | 'replace';
        author?: string;
        createdAt?: string;
      };
    };

export type MarkType = Mark['type'];

export interface TextNode {
  type: 'text';
  text: string;
  marks?: Mark[];
}

export interface HardBreakNode {
  type: 'hardBreak';
}

export interface InlineMathNode {
  type: 'inlineMath';
  attrs: { latex: string };
}

export interface FootnoteRefNode {
  type: 'footnoteRef';
  attrs: { id: string; label?: string };
}

export interface DateTokenNode {
  type: 'date';
  attrs: {
    iso: string;
    format: DateTokenFormat;
    locale?: string;
  };
}

export interface TimeTokenNode {
  type: 'time';
  attrs: {
    hour: number;
    minute: number;
    period: 'AM' | 'PM';
    timezone: string;
    format?: '12h' | '24h';
  };
}

export interface HashtagNode {
  type: 'hashtag';
  attrs: { tag: string };
}

export interface MentionNode {
  type: 'mention';
  attrs: {
    id: string;
    label: string;
    href?: string;
    avatar?: string;
  };
}

export interface EmojiNode {
  type: 'emoji';
  attrs: {
    shortcode: string;
    char: string;
  };
}

export type InlineTokenNode =
  | HardBreakNode
  | InlineMathNode
  | FootnoteRefNode
  | DateTokenNode
  | TimeTokenNode
  | HashtagNode
  | MentionNode
  | EmojiNode;

export type InlineTokenType = InlineTokenNode['type'];

export type InlineNode = TextNode | InlineTokenNode;

export interface BlockAttrsMap {
  paragraph: {
    align?: TextAlign;
    variant?: 'default' | 'lead' | 'dropcap';
    tint?: string;
  };
  heading: {
    level: HeadingLevel;
    align?: TextAlign;
    slug?: string;
  };
  toggleHeading: {
    level: HeadingLevel;
    open?: boolean;
    align?: TextAlign;
    slug?: string;
    title: string;
  };
  quote: {
    align?: TextAlign;
    variant?: 'default' | 'pull' | 'serif';
    citation?: string;
    citationUrl?: string;
  };
  list: {
    listType: ListType;
    start?: number;
    orderedStyle?: OrderedListStyle;
    align?: TextAlign;
  };
  listItem: {
    checked?: boolean;
    align?: TextAlign;
  };
  code: {
    language: string;
    filename?: string;
    lineNumbers?: boolean;
    wrapLines?: boolean;
    highlightLines?: string;
    diff?: boolean;
    code: string;
  };
  callout: {
    calloutType: CalloutType;
    title?: string;
    icon?: string;
    accentColor?: string;
    collapsible?: boolean;
    open?: boolean;
    align?: TextAlign;
  };
  accordion: {
    title: string;
    open?: boolean;
    group?: string;
    variant?: 'default' | 'bordered' | 'minimal';
    align?: TextAlign;
  };
  table: {
    caption?: string;
    hasHeaderRow?: boolean;
    hasHeaderCol?: boolean;
    striped?: boolean;
    columnWidths?: number[];
  };
  tableRow: {
    header?: boolean;
  };
  tableCell: {
    header?: boolean;
    colSpan?: number;
    rowSpan?: number;
    align?: TextAlign;
    valign?: 'top' | 'middle' | 'bottom';
    bgColor?: string;
  };
  columns: {
    count: 2 | 3 | 4;
    gap?: 'sm' | 'md' | 'lg';
    stackOnMobile?: boolean;
  };
  column: {
    width?: number;
  };
  divider: {
    style: DividerStyle;
    label?: string;
    spacing?: 'sm' | 'md' | 'lg';
  };
  image: {
    src: string;
    alt?: string;
    caption?: string;
    align?: ImageAlign;
    width?: number;
    height?: number;
    widthPercent?: number;
    publicId?: string;
    srcset?: string;
    sizes?: string;
    href?: string;
    aspectRatio?: string;
    provider?: 'cloudinary' | 's3' | 'custom' | 'local' | 'external';
  };
  video: {
    src: string;
    caption?: string;
    poster?: string;
    align?: 'left' | 'center' | 'right' | 'full';
    widthPercent?: number;
    aspectRatio?: VideoAspectRatio;
    controls?: boolean;
    loop?: boolean;
    muted?: boolean;
    autoplay?: boolean;
    facade?: boolean;
  };
  linkPreview: {
    url: string;
    layout?: LinkPreviewLayout;
    title?: string;
    description?: string;
    image?: string;
    siteName?: string;
    favicon?: string;
    author?: string;
    publishedTime?: string;
    status?: 'idle' | 'loading' | 'loaded' | 'error';
    errorMessage?: string;
  };
  excalidraw: {
    elements?: string;
    appState?: string;
    files?: Record<string, { id: string; mimeType: string; dataURL: string; created?: number }>;
    sceneUrl?: string;
    imageUrl?: string;
    imageDataUrl?: string;
    caption?: string;
    align?: 'left' | 'center' | 'right' | 'full';
    widthPercent?: number;
  };
  math: {
    latex: string;
    label?: string;
  };
  mermaid: {
    code: string;
    caption?: string;
    theme?: 'auto' | 'default' | 'dark' | 'neutral';
  };
  footnoteItem: {
    key: string;
  };
}

export type BlockNode<
  TType extends string = string,
  TAttrs extends Record<string, unknown> = Record<string, unknown>,
> = {
  id: NodeId;
  type: TType;
  attrs: TAttrs;
  content?: InlineNode[];
  children?: BlockNode[];
};

export type TypedBlockNode<K extends BuiltInBlockType> = BlockNode<K, BlockAttrsMap[K]>;

export interface DocumentMeta {
  title?: string;
  description?: string;
  slug?: string;
  tags?: string[];
  coverImage?: string;
  author?: string;
  publishDate?: string;
  canonicalUrl?: string;
  custom?: Record<string, string>;
}

export interface AuthorlyDocument {
  schemaVersion: 2;
  meta?: DocumentMeta;
  blocks: BlockNode[];
  footnotes?: Record<string, BlockNode[]>;
}

export interface DocPoint {
  blockId: NodeId;
  /** Character/token offset inside the block's inline content. */
  offset: number;
  /** Optional sub-field key for compound blocks (e.g., 'title', 'caption', 'citation'). */
  field?: string;
}

export type AuthorlySelection =
  | {
      type: 'text';
      anchor: DocPoint;
      head: DocPoint;
    }
  | {
      type: 'blocks';
      blockIds: NodeId[];
    }
  | null;

export interface DocumentMetrics {
  words: number;
  chars: number;
  charsNoSpaces: number;
  sentences: number;
  blocks: number;
  readingTimeMinutes: number;
}

export interface UploadProgress {
  loaded: number;
  total: number;
  percent: number;
}

export interface UploadResult {
  url: string;
  publicId?: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
  mimeType?: string;
  filename?: string;
  srcset?: string;
  sizes?: string;
  provider: 'cloudinary' | 's3' | 'custom' | 'local';
}

export type UploadKind = 'image' | 'video' | 'file' | 'excalidraw-scene' | 'excalidraw-asset';

export interface UploadRequestOptions {
  kind: UploadKind;
  signal?: AbortSignal;
  onProgress?: (progress: UploadProgress) => void;
  folder?: string;
  filename?: string;
}

export interface UploadAdapter {
  name: string;
  maxSizeBytes?: number;
  allowedMimeTypes?: string[];
  upload: (file: Blob | File, options: UploadRequestOptions) => Promise<UploadResult>;
  delete?: (publicIdOrUrl: string, signal?: AbortSignal) => Promise<void>;
}

export interface LinkPreviewMeta {
  url: string;
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
  favicon?: string;
  author?: string;
  publishedTime?: string;
}

export type LinkPreviewFetcher = (
  url: string,
  signal?: AbortSignal
) => Promise<LinkPreviewMeta | null>;

export interface StorageSnapshotMeta {
  id: string;
  name: string;
  createdAt: string;
  words: number;
  chars: number;
}

export interface StoredDraftRecord {
  key: string;
  doc: AuthorlyDocument;
  updatedAt: string;
  schemaVersion: 2;
}

export interface StorageAdapter {
  name: string;
  load: (key: string) => Promise<StoredDraftRecord | null>;
  save: (key: string, doc: AuthorlyDocument) => Promise<StoredDraftRecord>;
  remove: (key: string) => Promise<void>;
  listSnapshots: (key: string) => Promise<StorageSnapshotMeta[]>;
  saveSnapshot: (key: string, name: string, doc: AuthorlyDocument) => Promise<StorageSnapshotMeta>;
  restoreSnapshot: (key: string, snapshotId: string) => Promise<AuthorlyDocument | null>;
}

export interface BlockValidationError {
  path: string;
  message: string;
}

export interface SlashMenuItem {
  id: string;
  blockType: string;
  label: string;
  description: string;
  category: 'Text' | 'Lists' | 'Rich' | 'Layout' | 'Media' | 'Embeds' | 'Inline' | 'Custom';
  icon: string;
  keywords: string[];
  shortcut?: string;
  attrs?: Record<string, unknown>;
  inline?: boolean;
}

export interface BlockDefinition<TAttrs extends Record<string, unknown> = Record<string, unknown>> {
  type: string;
  label: string;
  category: SlashMenuItem['category'];
  isContainer?: boolean;
  isInternal?: boolean;
  isVoid?: boolean;
  allowedParentTypes?: string[];
  allowedChildTypes?: string[];
  defaultAttrs: () => TAttrs;
  validateAttrs?: (attrs: Record<string, unknown>) => TAttrs;
  /** Returns plain text representation for metrics / search / fallback export. */
  getPlainText?: (node: BlockNode<string, TAttrs>) => string;
  /** Slash menu entries exposed by this block definition. */
  slashItems?: SlashMenuItem[];
  /** Custom block HTML serializer (canonical for publish + roundtrip + renderer). */
  toHTML?: (
    node: BlockNode<string, TAttrs>,
    ctx: {
      mode: 'publish' | 'roundtrip';
      renderChildren: (blocks: BlockNode[]) => string;
      renderInline: (nodes: InlineNode[]) => string;
    }
  ) => string;
  /** Custom block Markdown serializer. */
  toMarkdown?: (
    node: BlockNode<string, TAttrs>,
    ctx: {
      renderChildren: (blocks: BlockNode[], indent?: string) => string;
      renderInline: (nodes: InlineNode[]) => string;
      depth: number;
    }
  ) => string;
}

export interface EditorPlugin {
  name: string;
  blocks?: BlockDefinition[];
  onInit?: () => void;
  onDestroy?: () => void;
}
