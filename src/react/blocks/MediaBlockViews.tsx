import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Crop,
  ExternalLink,
  ImagePlus,
  Link2,
  Maximize2,
  PenTool,
  RefreshCw,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type {
  BlockNode,
  ImageAlign,
  LinkPreviewMeta,
  ThemeMode,
  UploadAdapter,
  VideoAspectRatio,
} from '../../core/model/types';
import { resolveVideoEmbed, sanitizeUrl } from '../../core/serialization/sanitize-shared';
import { createLocalDataUrlAdapter } from '../../media/adapters';
import { buildFallbackLinkPreview } from '../../media/opengraph';
import { ImageCropModal } from '../ui/ImageCropModal';

const LazyExcalidrawModal = lazy(() =>
  import('../../excalidraw/ExcalidrawModal').then((m) => ({ default: m.ExcalidrawModal }))
);

export interface MediaBlockCommonProps {
  block: BlockNode;
  readOnly: boolean;
  theme: ThemeMode;
  uploadAdapter?: UploadAdapter;
  fetchLinkPreview?: (url: string, signal?: AbortSignal) => Promise<LinkPreviewMeta>;
  onUpdateAttrs: (attrs: Record<string, unknown>) => void;
  onDelete: () => void;
}

export const ImageBlockView: React.FC<MediaBlockCommonProps> = ({
  block,
  readOnly,
  theme,
  uploadAdapter,
  onUpdateAttrs,
  onDelete,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastFileRef = useRef<File | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showAlt, setShowAlt] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);

  const src = sanitizeUrl(String(block.attrs.src ?? ''), 'image');
  const alt = String(block.attrs.alt ?? '');
  const caption = String(block.attrs.caption ?? '');
  const align = (String(block.attrs.align ?? 'center') as ImageAlign);
  const widthPercent = typeof block.attrs.widthPercent === 'number' ? block.attrs.widthPercent : 100;
  const activeAdapter = uploadAdapter ?? createLocalDataUrlAdapter();

  useEffect(() => () => abortRef.current?.abort(), []);

  const performUpload = async (file: File | Blob, filename?: string) => {
    if (readOnly) return;
    if (file instanceof File) lastFileRef.current = file;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setUploading(true);
    setProgress(0);
    setUploadError(null);
    setUrlError(null);

    try {
      const result = await activeAdapter.upload(file, {
        kind: 'image',
        filename,
        signal: controller.signal,
        onProgress: (p) => setProgress(p.percent),
      });
      onUpdateAttrs({
        src: result.url,
        publicId: result.publicId,
        width: result.width,
        height: result.height,
        srcset: result.srcset,
        sizes: result.sizes,
        provider: result.provider,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setUploadError(err instanceof Error ? err.message : 'Image upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const safe = sanitizeUrl(urlInput, 'image');
    if (!safe) {
      setUrlError('Enter a valid http(s):// image URL (SVG URLs are blocked for safety).');
      return;
    }
    setUrlError(null);
    onUpdateAttrs({ src: safe, provider: 'external', publicId: undefined, srcset: undefined });
    setUrlInput('');
  };

  if (!src) {
    return (
      <div
        className="authorly-media-placeholder"
        data-drag-over={dragOver ? 'true' : undefined}
        onDragOver={(e) => {
          if (readOnly) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          if (readOnly) return;
          e.preventDefault();
          setDragOver(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void performUpload(file);
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp,image/avif"
          style={{ display: 'none' }}
          disabled={readOnly}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void performUpload(file);
            e.target.value = '';
          }}
        />
        <ImagePlus size={28} aria-hidden="true" />
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            type="button"
            className="authorly-btn authorly-btn-primary"
            disabled={readOnly || uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} aria-hidden="true" />
            Choose Image
          </button>
          <span className="authorly-badge">
            {uploadAdapter ? uploadAdapter.name : 'Local inline'}
          </span>
        </div>
        <span style={{ fontSize: 'var(--authorly-text-xs)', color: 'var(--authorly-text-muted)' }}>
          or drag & drop an image file here
        </span>

        {uploading && (
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35rem' }}>
            <div className="authorly-progress-track">
              <div className="authorly-progress-fill" style={{ width: `${progress}%` }} />
            </div>
            <button type="button" className="authorly-btn authorly-btn-sm" onClick={() => abortRef.current?.abort()}>
              Cancel ({progress}%)
            </button>
          </div>
        )}

        {uploadError && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'center' }}>
            <span className="authorly-field-error" role="alert">{uploadError}</span>
            <div className="authorly-toolbar-group">
              {lastFileRef.current && (
                <button
                  type="button"
                  className="authorly-btn authorly-btn-sm authorly-btn-primary"
                  onClick={() => lastFileRef.current && void performUpload(lastFileRef.current)}
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  Try Again
                </button>
              )}
              <button
                type="button"
                className="authorly-btn authorly-btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                Pick Another
              </button>
            </div>
          </div>
        )}

        <form className="authorly-inline-form" onSubmit={handleUrlSubmit}>
          <input
            type="url"
            name={`image-url-${block.id}`}
            className="authorly-input"
            placeholder="https://example.com/photo.jpg"
            value={urlInput}
            disabled={readOnly}
            aria-label="Image URL"
            onChange={(e) => {
              setUrlInput(e.target.value);
              setUrlError(null);
            }}
          />
          <button type="submit" className="authorly-btn" disabled={readOnly || !urlInput.trim()}>
            Embed
          </button>
        </form>
        {urlError && <span className="authorly-field-error" role="alert">{urlError}</span>}
      </div>
    );
  }

  return (
    <figure className={`authorly-figure authorly-image-figure authorly-align-${align}`}>
      {!readOnly && (
        <div className="authorly-media-controls" role="toolbar" aria-label="Image controls">
          <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={align === 'left'} aria-label="Align left" onClick={() => onUpdateAttrs({ align: 'left' })}>
            <AlignLeft size={14} aria-hidden="true" />
          </button>
          <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={align === 'center'} aria-label="Align center" onClick={() => onUpdateAttrs({ align: 'center' })}>
            <AlignCenter size={14} aria-hidden="true" />
          </button>
          <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={align === 'right'} aria-label="Align right" onClick={() => onUpdateAttrs({ align: 'right' })}>
            <AlignRight size={14} aria-hidden="true" />
          </button>
          <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={align === 'full'} aria-label="Full width" onClick={() => onUpdateAttrs({ align: 'full', widthPercent: 100 })}>
            <Maximize2 size={14} aria-hidden="true" />
          </button>
          <span className="authorly-toolbar-divider" />
          {[25, 50, 75, 100].map((pct) => (
            <button
              key={pct}
              type="button"
              className="authorly-btn authorly-btn-sm"
              aria-pressed={widthPercent === pct}
              onClick={() => onUpdateAttrs({ widthPercent: pct })}
            >
              {pct}%
            </button>
          ))}
          <span className="authorly-toolbar-divider" />
          <button type="button" className="authorly-btn authorly-btn-sm" onClick={() => setCropOpen(true)} aria-label="Crop image">
            <Crop size={14} aria-hidden="true" />
            Crop
          </button>
          <button type="button" className="authorly-btn authorly-btn-sm" aria-expanded={showAlt} onClick={() => setShowAlt((v) => !v)}>
            Alt
          </button>
          <button type="button" className="authorly-btn authorly-btn-sm" onClick={() => onUpdateAttrs({ src: '' })} aria-label="Replace image">
            Replace
          </button>
          <button type="button" className="authorly-btn authorly-btn-sm authorly-btn-danger" onClick={onDelete} aria-label="Delete image">
            <Trash2 size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      {showAlt && !readOnly && (
        <div className="authorly-inline-form" style={{ maxWidth: '100%' }}>
          <input
            type="text"
            name={`image-alt-${block.id}`}
            className="authorly-input"
            placeholder="Describe this image for accessibility (alt text)..."
            value={alt}
            aria-label="Image alt text"
            onChange={(e) => onUpdateAttrs({ alt: e.target.value })}
          />
          <button type="button" className="authorly-btn authorly-btn-sm" onClick={() => setShowAlt(false)} aria-label="Close alt editor">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        style={widthPercent < 100 ? { width: `${widthPercent}%` } : undefined}
      />

      {!readOnly ? (
        <input
          type="text"
          name={`image-caption-${block.id}`}
          className="authorly-input authorly-caption-input"
          placeholder="Add a caption..."
          value={caption}
          aria-label="Image caption"
          onChange={(e) => onUpdateAttrs({ caption: e.target.value })}
        />
      ) : (
        caption && <figcaption>{caption}</figcaption>
      )}

      <ImageCropModal
        isOpen={cropOpen}
        src={src}
        theme={theme}
        onClose={() => setCropOpen(false)}
        onApply={(blob, dataUrl) => {
          if (uploadAdapter) {
            void performUpload(blob, `cropped-${Date.now()}.png`);
          } else {
            onUpdateAttrs({ src: dataUrl, publicId: undefined, srcset: undefined, provider: 'local' });
          }
        }}
      />
    </figure>
  );
};

export const VideoBlockView: React.FC<MediaBlockCommonProps> = ({
  block,
  readOnly,
  onUpdateAttrs,
}) => {
  const rawSrc = String(block.attrs.src ?? '');
  const resolved = resolveVideoEmbed(rawSrc);
  const ratio = (String(block.attrs.aspectRatio ?? '16:9') as VideoAspectRatio);
  const align = String(block.attrs.align ?? 'center');
  const caption = String(block.attrs.caption ?? '');
  const [urlInput, setUrlInput] = useState(rawSrc);
  const [editing, setEditing] = useState(!resolved);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = resolveVideoEmbed(urlInput);
    if (!check) {
      setError('Enter a supported YouTube, Vimeo, Dailymotion, Loom, or direct MP4/WebM URL.');
      return;
    }
    setError(null);
    onUpdateAttrs({ src: urlInput.trim() });
    setEditing(false);
  };

  if (editing || !resolved) {
    return (
      <div className="authorly-media-placeholder">
        <Video size={26} aria-hidden="true" />
        <span style={{ fontSize: 'var(--authorly-text-sm)', fontWeight: 'var(--authorly-weight-medium)' }}>
          Embed Video
        </span>
        <form className="authorly-inline-form" onSubmit={handleSubmit}>
          <input
            type="url"
            name={`video-url-${block.id}`}
            className="authorly-input"
            placeholder="Paste YouTube, Vimeo, Loom, or MP4 URL"
            value={urlInput}
            disabled={readOnly}
            aria-label="Video URL"
            onChange={(e) => {
              setUrlInput(e.target.value);
              setError(null);
            }}
          />
          <button type="submit" className="authorly-btn authorly-btn-primary" disabled={readOnly || !urlInput.trim()}>
            Embed
          </button>
        </form>
        {error && <span className="authorly-field-error" role="alert">{error}</span>}
      </div>
    );
  }

  return (
    <figure className={`authorly-figure authorly-video-figure authorly-align-${align}`}>
      {!readOnly && (
        <div className="authorly-media-controls" role="toolbar" aria-label="Video controls">
          <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={align === 'left'} aria-label="Align video left" onClick={() => onUpdateAttrs({ align: 'left' })}>
            <AlignLeft size={14} aria-hidden="true" />
          </button>
          <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={align === 'center'} aria-label="Align video center" onClick={() => onUpdateAttrs({ align: 'center' })}>
            <AlignCenter size={14} aria-hidden="true" />
          </button>
          <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={align === 'right'} aria-label="Align video right" onClick={() => onUpdateAttrs({ align: 'right' })}>
            <AlignRight size={14} aria-hidden="true" />
          </button>
          <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={align === 'full'} aria-label="Full width video" onClick={() => onUpdateAttrs({ align: 'full' })}>
            <Maximize2 size={14} aria-hidden="true" />
          </button>
          <span className="authorly-toolbar-divider" />
          {(['16:9', '4:3', '1:1', '9:16'] as VideoAspectRatio[]).map((r) => (
            <button
              key={r}
              type="button"
              className="authorly-btn authorly-btn-sm"
              aria-pressed={ratio === r}
              onClick={() => onUpdateAttrs({ aspectRatio: r })}
            >
              {r}
            </button>
          ))}
          <span className="authorly-toolbar-divider" />
          <button type="button" className="authorly-btn authorly-btn-sm" onClick={() => setEditing(true)}>
            Replace URL
          </button>
        </div>
      )}
      <div className="authorly-video-frame" style={{ aspectRatio: ratio.replace(':', ' / ') }}>
        {resolved.kind === 'iframe' ? (
          <iframe
            src={resolved.src}
            title="Embedded video"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            referrerPolicy="strict-origin-when-cross-origin"
            loading="lazy"
            allowFullScreen
          />
        ) : (
          <video
            src={resolved.src}
            preload="metadata"
            controls={block.attrs.controls !== false}
            loop={Boolean(block.attrs.loop)}
            muted={Boolean(block.attrs.muted)}
          />
        )}
      </div>
      {!readOnly ? (
        <input
          type="text"
          name={`video-caption-${block.id}`}
          className="authorly-input authorly-caption-input"
          placeholder="Add a caption..."
          value={caption}
          aria-label="Video caption"
          onChange={(e) => onUpdateAttrs({ caption: e.target.value })}
        />
      ) : (
        caption && <figcaption>{caption}</figcaption>
      )}
    </figure>
  );
};

export const LinkPreviewBlockView: React.FC<MediaBlockCommonProps> = ({
  block,
  readOnly,
  fetchLinkPreview,
  onUpdateAttrs,
  onDelete,
}) => {
  const url = sanitizeUrl(String(block.attrs.url ?? ''), 'link');
  const [urlInput, setUrlInput] = useState(url);
  const [editing, setEditing] = useState(!url);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const loadMetadata = async (raw: string) => {
    const safe = sanitizeUrl(raw, 'link');
    if (!safe) {
      setError('Enter a valid http:// or https:// URL.');
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);

    try {
      const meta = fetchLinkPreview
        ? await fetchLinkPreview(safe, ctrl.signal)
        : buildFallbackLinkPreview(safe);
      onUpdateAttrs({
        url: safe,
        title: meta.title ?? safe,
        description: meta.description,
        image: meta.image,
        siteName: meta.siteName,
        favicon: meta.favicon,
        author: meta.author,
        publishedTime: meta.publishedTime,
        status: 'loaded',
      });
      setEditing(false);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const fallback = buildFallbackLinkPreview(safe);
      onUpdateAttrs({ ...fallback, status: 'loaded' });
      setEditing(false);
    } finally {
      setLoading(false);
    }
  };

  // Fixes v1's dead-end empty box — always renders an editable inline URL form!
  if (editing || !url) {
    return (
      <div className="authorly-media-placeholder">
        <Link2 size={24} aria-hidden="true" />
        <span style={{ fontSize: 'var(--authorly-text-sm)', fontWeight: 'var(--authorly-weight-medium)' }}>
          Embed Link Preview
        </span>
        <form
          className="authorly-inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            void loadMetadata(urlInput);
          }}
        >
          <input
            type="url"
            name={`lp-url-${block.id}`}
            className="authorly-input"
            placeholder="https://example.com/article"
            value={urlInput}
            disabled={readOnly || loading}
            aria-label="Link preview URL"
            onChange={(e) => {
              setUrlInput(e.target.value);
              setError(null);
            }}
          />
          <button type="submit" className="authorly-btn authorly-btn-primary" disabled={readOnly || loading || !urlInput.trim()}>
            {loading ? 'Loading…' : 'Preview'}
          </button>
        </form>
        {error && <span className="authorly-field-error" role="alert">{error}</span>}
      </div>
    );
  }

  const layout = block.attrs.layout === 'compact' ? 'compact' : 'card';
  const title = String(block.attrs.title ?? url);
  const desc = typeof block.attrs.description === 'string' ? block.attrs.description : '';
  const image = typeof block.attrs.image === 'string' ? sanitizeUrl(block.attrs.image, 'image') : '';
  const siteName = String(block.attrs.siteName ?? '');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
      {!readOnly && (
        <div className="authorly-media-controls" role="toolbar" aria-label="Link preview controls">
          <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={layout === 'card'} onClick={() => onUpdateAttrs({ layout: 'card' })}>
            Card
          </button>
          <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={layout === 'compact'} onClick={() => onUpdateAttrs({ layout: 'compact' })}>
            Compact
          </button>
          <button type="button" className="authorly-btn authorly-btn-sm" onClick={() => setEditing(true)}>
            Edit URL
          </button>
          <button type="button" className="authorly-btn authorly-btn-sm" onClick={() => void loadMetadata(url)} aria-label="Refresh preview">
            <RefreshCw size={13} aria-hidden="true" />
          </button>
          <button type="button" className="authorly-btn authorly-btn-sm authorly-btn-danger" onClick={onDelete} aria-label="Remove link preview">
            <Trash2 size={13} aria-hidden="true" />
          </button>
        </div>
      )}
      <div className={`authorly-link-preview authorly-link-preview-${layout}`}>
        <a className="authorly-lp-anchor" href={url} target="_blank" rel="noopener noreferrer">
          <div className="authorly-lp-body">
            <div className="authorly-lp-title">{title}</div>
            {desc && <p className="authorly-lp-desc">{desc}</p>}
            <div className="authorly-lp-meta">
              <ExternalLink size={12} aria-hidden="true" />
              <span>{siteName || url}</span>
            </div>
          </div>
          {image && (
            <div className="authorly-lp-media">
              <img src={image} alt="" loading="lazy" decoding="async" />
            </div>
          )}
        </a>
      </div>
    </div>
  );
};

export const ExcalidrawBlockView: React.FC<MediaBlockCommonProps> = ({
  block,
  readOnly,
  theme,
  uploadAdapter,
  onUpdateAttrs,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const imgSrc =
    sanitizeUrl(String(block.attrs.imageUrl ?? ''), 'image') ||
    sanitizeUrl(String(block.attrs.imageDataUrl ?? ''), 'image');
  const isDark = theme === 'dark' || theme === 'high-contrast';
  const align = String(block.attrs.align ?? 'center');

  return (
    <figure className={`authorly-figure authorly-excalidraw-figure authorly-align-${align}`}>
      {imgSrc ? (
        <>
          {!readOnly && (
            <div className="authorly-media-controls" role="toolbar" aria-label="Drawing controls">
              <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={align === 'left'} aria-label="Align drawing left" onClick={() => onUpdateAttrs({ align: 'left' })}>
                <AlignLeft size={14} aria-hidden="true" />
              </button>
              <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={align === 'center'} aria-label="Align drawing center" onClick={() => onUpdateAttrs({ align: 'center' })}>
                <AlignCenter size={14} aria-hidden="true" />
              </button>
              <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={align === 'right'} aria-label="Align drawing right" onClick={() => onUpdateAttrs({ align: 'right' })}>
                <AlignRight size={14} aria-hidden="true" />
              </button>
              <button type="button" className="authorly-btn authorly-btn-sm" aria-pressed={align === 'full'} aria-label="Full width drawing" onClick={() => onUpdateAttrs({ align: 'full' })}>
                <Maximize2 size={14} aria-hidden="true" />
              </button>
              <span className="authorly-toolbar-divider" />
              <button type="button" className="authorly-btn authorly-btn-sm authorly-btn-primary" onClick={() => setModalOpen(true)}>
                <PenTool size={13} aria-hidden="true" />
                Edit Drawing
              </button>
            </div>
          )}
          <img src={imgSrc} alt="Excalidraw diagram" loading="lazy" decoding="async" />
        </>
      ) : (
        <div
          className="authorly-media-placeholder"
          role="button"
          tabIndex={readOnly ? -1 : 0}
          aria-label="Create Excalidraw drawing"
          onClick={() => !readOnly && setModalOpen(true)}
          onKeyDown={(e) => {
            if (!readOnly && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              setModalOpen(true);
            }
          }}
          style={{ cursor: readOnly ? 'default' : 'pointer' }}
        >
          <PenTool size={26} aria-hidden="true" />
          <span style={{ fontSize: 'var(--authorly-text-sm)', fontWeight: 'var(--authorly-weight-medium)' }}>
            Click or press Enter to create an Excalidraw drawing
          </span>
        </div>
      )}

      {modalOpen && (
        <Suspense fallback={null}>
          <LazyExcalidrawModal
            isOpen={modalOpen}
            darkMode={isDark}
            initialElements={typeof block.attrs.elements === 'string' ? block.attrs.elements : undefined}
            initialAppState={typeof block.attrs.appState === 'string' ? block.attrs.appState : undefined}
            initialFiles={block.attrs.files as Record<string, { id: string; mimeType: string; dataURL: string; created?: number }> | undefined}
            uploadAdapter={uploadAdapter}
            onClose={() => setModalOpen(false)}
            onSave={(payload) => {
              onUpdateAttrs({
                elements: payload.elements,
                appState: payload.appState,
                ...(payload.files ? { files: payload.files } : {}),
                ...(payload.imageUrl ? { imageUrl: payload.imageUrl } : {}),
                ...(payload.imageDataUrl ? { imageDataUrl: payload.imageDataUrl } : {}),
                ...(payload.sceneUrl ? { sceneUrl: payload.sceneUrl } : {}),
              });
            }}
          />
        </Suspense>
      )}
    </figure>
  );
};
