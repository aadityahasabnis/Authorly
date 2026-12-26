/**
 * Video Block (Canonical: `src/blocks/media/video.ts`)
 * Validates embed/media URLs BEFORE clearing existing DOM, preserves poster & dimensions,
 * adds iframe title & lazy loading.
 */

import type { BlockDefinition, VideoData } from '../../core/types';
import { generateId } from '../../utils/helpers';
import {
  getSafeEmbedUrl,
  sanitizeUrl,
  TRUSTED_IFRAME_SANDBOX,
  TRUSTED_IFRAME_REFERRER_POLICY,
} from '../../serialization/sanitize';

function applyDimensions(el: HTMLElement, width?: number | string, height?: number | string): void {
  if (width) {
    const val = typeof width === 'number' ? String(width) : width.replace(/px$/i, '');
    if (/^\d+$/.test(val)) el.setAttribute('width', val);
  }
  if (height) {
    const val = typeof height === 'number' ? String(height) : height.replace(/px$/i, '');
    if (/^\d+$/.test(val)) el.setAttribute('height', val);
  }
}

function buildVideoMediaElement(
  src: string,
  poster?: string,
  width?: number | string,
  height?: number | string,
): HTMLElement | null {
  const embedUrl = getSafeEmbedUrl(src);
  if (embedUrl) {
    const iframe = document.createElement('iframe');
    iframe.className = 'cb-video-iframe';
    iframe.src = embedUrl;
    iframe.title = 'Embedded video';
    iframe.setAttribute('loading', 'lazy');
    iframe.setAttribute('frameborder', '0');
    iframe.setAttribute('allowfullscreen', 'true');
    iframe.setAttribute('sandbox', TRUSTED_IFRAME_SANDBOX);
    iframe.setAttribute('referrerpolicy', TRUSTED_IFRAME_REFERRER_POLICY);
    iframe.setAttribute(
      'allow',
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
    );
    applyDimensions(iframe, width, height);
    return iframe;
  }

  const safeVideoSrc = sanitizeUrl(src, 'media');
  if (!safeVideoSrc) {
    console.warn('videoBlock: Rejected unsafe video URL');
    return null;
  }

  const video = document.createElement('video');
  video.className = 'cb-video-element';
  video.src = safeVideoSrc;
  video.controls = true;

  const safePoster = poster ? sanitizeUrl(poster, 'image') : null;
  if (safePoster) {
    video.poster = safePoster;
  }
  applyDimensions(video, width, height);
  return video;
}

export const videoBlock: BlockDefinition<VideoData> = {
  name: 'video',
  tag: 'figure',
  editable: false,
  allowedChildren: [],
  className: 'cb-video',
  icon: 'video',
  label: 'Video',

  create(data?: Partial<VideoData>): HTMLElement {
    const figure = document.createElement('figure');
    figure.className = 'cb-video';
    figure.setAttribute('data-block-id', data?.id || generateId());
    figure.setAttribute('data-block-type', 'video');

    const container = document.createElement('div');
    container.className = 'cb-video-container';

    if (data?.src) {
      const mediaEl = buildVideoMediaElement(data.src, data.poster, data.width, data.height);
      if (mediaEl) {
        container.appendChild(mediaEl);
      }
    } else {
      const placeholder = document.createElement('div');
      placeholder.className = 'cb-video-placeholder';
      placeholder.innerHTML = `
        <div class="cb-video-placeholder-content">
          <div class="cb-video-placeholder-icon">
            <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="m22 8-6 4 6 4V8Z"/>
              <rect width="14" height="12" x="2" y="6" rx="2" ry="2"/>
            </svg>
          </div>
          <div class="cb-video-placeholder-text">
            <span class="cb-video-placeholder-title">Embed video from YouTube, Vimeo, or Dailymotion</span>
            <span class="cb-video-placeholder-hint">Paste a video embed or direct MP4 URL and press Enter</span>
          </div>
        </div>
        <div class="cb-video-url-wrapper" contenteditable="false">
          <input type="url" class="cb-video-url-input" placeholder="https://youtube.com/watch?v=..., vimeo.com/..., or .mp4" aria-label="Video URL" />
        </div>
      `;
      container.appendChild(placeholder);
    }

    figure.appendChild(container);

    const caption = document.createElement('figcaption');
    caption.className = 'cb-video-caption';
    caption.setAttribute('contenteditable', 'true');
    caption.setAttribute('data-placeholder', 'Add a caption...');
    if (data?.caption) caption.textContent = data.caption;
    figure.appendChild(caption);

    return figure;
  },

  getData(element: HTMLElement): VideoData {
    const iframe = element.querySelector('iframe');
    const video = element.querySelector('video');
    const caption = element.querySelector('figcaption');
    const media = iframe || video;

    return {
      id: element.getAttribute('data-block-id') || generateId(),
      type: 'video',
      src: media?.getAttribute('src') || '',
      poster: video?.getAttribute('poster') || undefined,
      caption: caption?.textContent || undefined,
      width: media?.getAttribute('width') || undefined,
      height: media?.getAttribute('height') || undefined,
    };
  },

  update(element: HTMLElement, data: Partial<VideoData>): void {
    const existingVideo = element.querySelector('video');
    const existingPoster = existingVideo?.getAttribute('poster') || undefined;

    if (data.src) {
      const container = element.querySelector('.cb-video-container');
      // Build and validate BEFORE clearing existing container!
      const mediaEl = buildVideoMediaElement(
        data.src,
        data.poster ?? existingPoster,
        data.width,
        data.height,
      );
      if (container && mediaEl) {
        container.innerHTML = '';
        container.appendChild(mediaEl);
      }
    } else if (data.poster !== undefined && existingVideo) {
      const safePoster = data.poster ? sanitizeUrl(data.poster, 'image') : null;
      if (safePoster) existingVideo.poster = safePoster;
      else existingVideo.removeAttribute('poster');
    }

    if (data.caption !== undefined) {
      const caption = element.querySelector('figcaption');
      if (caption) caption.textContent = data.caption;
    }
  },
};

export function getEmbedUrl(url: string): string | null {
  return getSafeEmbedUrl(url);
}

export function setVideoSrc(figure: HTMLElement, src: string, poster?: string): boolean {
  const container = figure.querySelector('.cb-video-container');
  if (!container || !src) return false;

  const existingPoster =
    poster ?? (figure.querySelector('video')?.getAttribute('poster') || undefined);
  // Validate BEFORE clearing container!
  const mediaEl = buildVideoMediaElement(src, existingPoster);
  if (!mediaEl) return false;

  container.innerHTML = '';
  container.appendChild(mediaEl);
  return true;
}
