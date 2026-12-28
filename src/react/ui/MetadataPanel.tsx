import React, { useId, useState } from 'react';
import { X } from 'lucide-react';
import { slugifyHeading } from '../../core/model/ids';
import type { DocumentMeta } from '../../core/model/types';
import { sanitizeUrl } from '../../core/serialization/sanitize-shared';

export interface MetadataPanelProps {
  value: DocumentMeta;
  onChange: (next: DocumentMeta) => void;
  className?: string;
}

function isStrictHttpUrl(raw: string): boolean {
  if (!raw.trim()) return true;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export const MetadataPanel: React.FC<MetadataPanelProps> = ({ value, onChange, className = '' }) => {
  const uid = useId();
  const [tagDraft, setTagDraft] = useState('');
  const patch = (partial: Partial<DocumentMeta>) => onChange({ ...value, ...partial });

  const commitTags = () => {
    const additions = tagDraft
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (additions.length === 0) return;
    const merged = Array.from(new Set([...(value.tags ?? []), ...additions]));
    patch({ tags: merged });
    setTagDraft('');
  };

  const titleLen = (value.title ?? '').length;
  const descLen = (value.description ?? '').length;
  const safeCover = value.coverImage ? sanitizeUrl(value.coverImage, 'image') : '';
  const canonicalValid = isStrictHttpUrl(value.canonicalUrl ?? '');

  return (
    <section className={`authorly-metadata-panel ${className}`.trim()} aria-label="Document metadata">
      <div className="authorly-meta-field">
        <label className="authorly-meta-label" htmlFor={`${uid}-title`}>
          <span>SEO Title</span>
          <span className={titleLen > 60 ? 'authorly-field-error' : ''}>{titleLen}/60</span>
        </label>
        <input
          id={`${uid}-title`}
          type="text"
          className="authorly-input"
          value={value.title ?? ''}
          placeholder="Compelling article title"
          onChange={(e) => patch({ title: e.target.value })}
        />
      </div>

      <div className="authorly-meta-field">
        <label className="authorly-meta-label" htmlFor={`${uid}-slug`}>
          <span>URL Slug</span>
          <button
            type="button"
            className="authorly-btn authorly-btn-sm"
            onClick={() => value.title && patch({ slug: slugifyHeading(value.title) })}
          >
            Auto-generate
          </button>
        </label>
        <input
          id={`${uid}-slug`}
          type="text"
          className="authorly-input"
          value={value.slug ?? ''}
          placeholder="my-article-slug"
          onChange={(e) => patch({ slug: slugifyHeading(e.target.value) })}
        />
      </div>

      <div className="authorly-meta-field">
        <label className="authorly-meta-label" htmlFor={`${uid}-desc`}>
          <span>Meta Description</span>
          <span className={descLen > 160 ? 'authorly-field-error' : ''}>{descLen}/160</span>
        </label>
        <textarea
          id={`${uid}-desc`}
          rows={2}
          className="authorly-textarea"
          value={value.description ?? ''}
          placeholder="Concise summary for search engines and social cards"
          onChange={(e) => patch({ description: e.target.value })}
        />
      </div>

      <div className="authorly-meta-field">
        <label className="authorly-meta-label" htmlFor={`${uid}-tags`}>Tags</label>
        <div className="authorly-tag-list">
          {(value.tags ?? []).map((tag) => (
            <span key={tag} className="authorly-tag-chip">
              {tag}
              <button
                type="button"
                aria-label={`Remove tag ${tag}`}
                style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', color: 'inherit', display: 'grid' }}
                onClick={() => patch({ tags: (value.tags ?? []).filter((t) => t !== tag) })}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
        <input
          id={`${uid}-tags`}
          type="text"
          className="authorly-input"
          value={tagDraft}
          placeholder="Add tag and press Enter or comma"
          onChange={(e) => setTagDraft(e.target.value)}
          onBlur={commitTags}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              commitTags();
            }
          }}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
        <div className="authorly-meta-field">
          <label className="authorly-meta-label" htmlFor={`${uid}-author`}>Author</label>
          <input id={`${uid}-author`} type="text" className="authorly-input" value={value.author ?? ''} onChange={(e) => patch({ author: e.target.value })} />
        </div>
        <div className="authorly-meta-field">
          <label className="authorly-meta-label" htmlFor={`${uid}-date`}>Publish Date (local)</label>
          <input id={`${uid}-date`} type="datetime-local" className="authorly-input" value={value.publishDate ?? ''} onChange={(e) => patch({ publishDate: e.target.value })} />
        </div>
      </div>

      <div className="authorly-meta-field">
        <label className="authorly-meta-label" htmlFor={`${uid}-canonical`}>Canonical URL</label>
        <input
          id={`${uid}-canonical`}
          type="url"
          className="authorly-input"
          value={value.canonicalUrl ?? ''}
          placeholder="https://example.com/posts/my-article"
          onChange={(e) => patch({ canonicalUrl: e.target.value })}
        />
        {!canonicalValid && <span className="authorly-field-error">Enter a valid http:// or https:// URL.</span>}
      </div>

      <div className="authorly-meta-field">
        <label className="authorly-meta-label" htmlFor={`${uid}-cover`}>Cover Image URL</label>
        <input
          id={`${uid}-cover`}
          type="url"
          className="authorly-input"
          value={value.coverImage ?? ''}
          placeholder="https://example.com/cover.jpg"
          onChange={(e) => patch({ coverImage: e.target.value })}
        />
        {safeCover && (
          <img
            src={safeCover}
            alt="Cover preview"
            style={{ width: '100%', maxHeight: '140px', objectFit: 'cover', borderRadius: 'var(--authorly-radius-sm)', marginTop: '0.25rem' }}
          />
        )}
      </div>
    </section>
  );
};
