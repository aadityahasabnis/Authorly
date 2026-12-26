/**
 * Metadata Panel Component - For article/post metadata
 */

import React, { useState, useCallback, useEffect, useId } from 'react';
import { FileText, Tag, Link, Image, Calendar, X } from 'lucide-react';
import { sanitizeUrl } from '../serialization/sanitize';

export interface EditorMetadata {
  title?: string;
  description?: string;
  tags?: string[];
  canonicalUrl?: string;
  coverImage?: string;
  publishDate?: string;
  author?: string;
  slug?: string;
}

export interface MetadataPanelProps {
  metadata?: EditorMetadata;
  onChange?: (metadata: EditorMetadata) => void;
  darkMode?: boolean;
  className?: string;
}

const EMPTY_METADATA: EditorMetadata = {};

function normalizeSlug(raw: string, trimEdges = true): string {
  const normalized = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  return trimEdges ? normalized.replace(/^-+|-+$/g, '') : normalized;
}

export const MetadataPanel: React.FC<MetadataPanelProps> = ({
  metadata = EMPTY_METADATA,
  onChange,
  darkMode = false,
  className = '',
}) => {
  const idPrefix = useId();
  const isControlled = onChange !== undefined;
  const [localMetadata, setLocalMetadata] = useState<EditorMetadata>(metadata);
  const [tagInput, setTagInput] = useState('');
  const [coverError, setCoverError] = useState(false);
  const metadataKey = JSON.stringify(metadata);
  const prevCoverRef = React.useRef(metadata.coverImage);

  useEffect(() => {
    if (!isControlled) return;
    setLocalMetadata(metadata);
    if (prevCoverRef.current !== metadata.coverImage) {
      prevCoverRef.current = metadata.coverImage;
      setCoverError(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metadataKey, isControlled]);

  const emitUpdate = useCallback(
    (updated: EditorMetadata) => {
      setLocalMetadata(updated);
      onChange?.(updated);
    },
    [onChange]
  );

  const handleChange = useCallback(
    (field: keyof EditorMetadata, value: string) => {
      if (field === 'coverImage') {
        setCoverError(false);
      }
      const nextValue = field === 'slug' ? normalizeSlug(value, false) : value;
      emitUpdate({ ...localMetadata, [field]: nextValue });
    },
    [localMetadata, emitUpdate]
  );

  const commitTags = useCallback(
    (raw: string) => {
      const currentTags = localMetadata.tags || [];
      const incoming = raw
        .split(',')
        .map((t) => t.trim().replace(/^#+/, '').toLowerCase())
        .filter(Boolean);
      const uniqueNew = incoming.filter((t) => !currentTags.includes(t));
      if (uniqueNew.length > 0) {
        emitUpdate({
          ...localMetadata,
          tags: [...currentTags, ...uniqueNew],
        });
      }
    },
    [localMetadata, emitUpdate]
  );

  const handleTagKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if ((e.key === 'Enter' || e.key === ',') && tagInput.trim()) {
        e.preventDefault();
        commitTags(tagInput);
        setTagInput('');
      } else if (e.key === 'Backspace' && !tagInput && (localMetadata.tags?.length || 0) > 0) {
        const nextTags = (localMetadata.tags || []).slice(0, -1);
        emitUpdate({ ...localMetadata, tags: nextTags });
      }
    },
    [tagInput, commitTags, localMetadata, emitUpdate]
  );

  const handleRemoveTag = useCallback(
    (tagToRemove: string) => {
      emitUpdate({
        ...localMetadata,
        tags: (localMetadata.tags || []).filter((tag) => tag !== tagToRemove),
      });
    },
    [localMetadata, emitUpdate]
  );

  const safeCoverUrl = localMetadata.coverImage
    ? sanitizeUrl(localMetadata.coverImage, 'image')
    : null;
  const safeCanonicalUrl = localMetadata.canonicalUrl
    ? sanitizeUrl(localMetadata.canonicalUrl, 'link')
    : null;
  const titleLength = (localMetadata.title || '').length;
  const descLength = (localMetadata.description || '').length;

  const titleId = `${idPrefix}-title`;
  const titleHintId = `${idPrefix}-title-hint`;
  const descId = `${idPrefix}-description`;
  const descHintId = `${idPrefix}-description-hint`;
  const slugId = `${idPrefix}-slug`;
  const tagsId = `${idPrefix}-tags`;
  const coverId = `${idPrefix}-cover`;
  const authorId = `${idPrefix}-author`;
  const dateId = `${idPrefix}-date`;
  const canonicalId = `${idPrefix}-canonical`;

  return (
    <div className={`cb-metadata-panel ${darkMode ? 'cb-dark' : ''} ${className}`.trim()}>
      <div className="cb-metadata-header">
        <FileText size={20} aria-hidden="true" />
        <h3>Post Metadata</h3>
      </div>

      <div className="cb-metadata-content">
        {/* Title */}
        <div className="cb-metadata-field">
          <label htmlFor={titleId} className="cb-metadata-label">
            <FileText size={16} aria-hidden="true" />
            <span>Title</span>
          </label>
          <input
            id={titleId}
            type="text"
            className="cb-metadata-input"
            placeholder="Enter post title..."
            value={localMetadata.title || ''}
            aria-describedby={titleHintId}
            onChange={(e) => handleChange('title', e.target.value)}
          />
          <span
            id={titleHintId}
            className={`cb-metadata-hint ${titleLength > 60 ? 'cb-metadata-hint-warn' : ''}`.trim()}
          >
            {titleLength}/60 characters
          </span>
        </div>

        {/* Description */}
        <div className="cb-metadata-field">
          <label htmlFor={descId} className="cb-metadata-label">
            <FileText size={16} aria-hidden="true" />
            <span>Description</span>
          </label>
          <textarea
            id={descId}
            className="cb-metadata-textarea"
            placeholder="Brief description for SEO and social media..."
            rows={3}
            value={localMetadata.description || ''}
            aria-describedby={descHintId}
            onChange={(e) => handleChange('description', e.target.value)}
          />
          <span
            id={descHintId}
            className={`cb-metadata-hint ${descLength > 160 ? 'cb-metadata-hint-warn' : ''}`.trim()}
          >
            {descLength}/160 characters
          </span>
        </div>

        {/* Slug */}
        <div className="cb-metadata-field">
          <label htmlFor={slugId} className="cb-metadata-label">
            <Link size={16} aria-hidden="true" />
            <span>URL Slug</span>
          </label>
          <input
            id={slugId}
            type="text"
            className="cb-metadata-input"
            placeholder="url-friendly-slug"
            value={localMetadata.slug || ''}
            onChange={(e) => handleChange('slug', e.target.value)}
          />
          <span className="cb-metadata-hint">Lowercase letters, numbers, and hyphens</span>
        </div>

        {/* Tags */}
        <div className="cb-metadata-field">
          <label htmlFor={tagsId} className="cb-metadata-label">
            <Tag size={16} aria-hidden="true" />
            <span>Tags</span>
          </label>

          {localMetadata.tags && localMetadata.tags.length > 0 && (
            <ul className="cb-metadata-tags" aria-label="Post tags">
              {localMetadata.tags.map((tag) => (
                <li key={tag} className="cb-metadata-tag">
                  <span>{tag}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    className="cb-metadata-tag-remove"
                    aria-label={`Remove ${tag}`}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <input
            id={tagsId}
            type="text"
            className="cb-metadata-input"
            placeholder="Type tags and press Enter or comma..."
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={handleTagKeyDown}
          />
        </div>

        {/* Cover Image */}
        <div className="cb-metadata-field">
          <label htmlFor={coverId} className="cb-metadata-label">
            <Image size={16} aria-hidden="true" />
            <span>Cover Image URL</span>
          </label>
          <input
            id={coverId}
            type="url"
            className="cb-metadata-input"
            placeholder="https://example.com/image.jpg"
            value={localMetadata.coverImage || ''}
            aria-invalid={Boolean(localMetadata.coverImage && !safeCoverUrl)}
            onChange={(e) => handleChange('coverImage', e.target.value)}
          />
          {localMetadata.coverImage && !safeCoverUrl && (
            <span className="cb-metadata-hint cb-metadata-hint-warn" role="alert">
              Invalid or unsupported image URL
            </span>
          )}
          {safeCoverUrl && !coverError && (
            <div className="cb-metadata-preview">
              <img
                src={safeCoverUrl}
                alt="Cover preview"
                onError={() => setCoverError(true)}
              />
            </div>
          )}
          {safeCoverUrl && coverError && (
            <span className="cb-metadata-hint cb-metadata-hint-warn" role="alert">
              Unable to load preview image
            </span>
          )}
        </div>

        {/* Author */}
        <div className="cb-metadata-field">
          <label htmlFor={authorId} className="cb-metadata-label">
            <FileText size={16} aria-hidden="true" />
            <span>Author</span>
          </label>
          <input
            id={authorId}
            type="text"
            className="cb-metadata-input"
            placeholder="Author name"
            value={localMetadata.author || ''}
            onChange={(e) => handleChange('author', e.target.value)}
          />
        </div>

        {/* Publish Date */}
        <div className="cb-metadata-field">
          <label htmlFor={dateId} className="cb-metadata-label">
            <Calendar size={16} aria-hidden="true" />
            <span>Publish Date</span>
          </label>
          <input
            id={dateId}
            type="datetime-local"
            className="cb-metadata-input"
            value={localMetadata.publishDate || ''}
            onChange={(e) => handleChange('publishDate', e.target.value)}
          />
        </div>

        {/* Canonical URL */}
        <div className="cb-metadata-field">
          <label htmlFor={canonicalId} className="cb-metadata-label">
            <Link size={16} aria-hidden="true" />
            <span>Canonical URL</span>
          </label>
          <input
            id={canonicalId}
            type="url"
            className="cb-metadata-input"
            placeholder="https://example.com/original-post"
            value={localMetadata.canonicalUrl || ''}
            aria-invalid={Boolean(localMetadata.canonicalUrl && !safeCanonicalUrl)}
            onChange={(e) => handleChange('canonicalUrl', e.target.value)}
          />
          <span
            className={`cb-metadata-hint ${
              localMetadata.canonicalUrl && !safeCanonicalUrl ? 'cb-metadata-hint-warn' : ''
            }`.trim()}
          >
            {localMetadata.canonicalUrl && !safeCanonicalUrl
              ? 'Enter a valid http:// or https:// URL'
              : 'For cross-posted or syndicated content'}
          </span>
        </div>
      </div>
    </div>
  );
};
