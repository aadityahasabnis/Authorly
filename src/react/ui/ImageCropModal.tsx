import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { ThemeMode } from '../../core/model/types';

export interface ImageCropModalProps {
  isOpen: boolean;
  src: string;
  theme: ThemeMode;
  onApply: (blob: Blob, previewDataUrl: string) => void;
  onClose: () => void;
}

type AspectPreset = 'free' | '1:1' | '4:3' | '16:9';

/**
 * Dark-mode-aware React Image Crop Modal.
 * Fixes v1's missing dark mode, duplicate hardcoded ID, missing onerror handler,
 * and broken locked-aspect clamping bug!
 */
export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  isOpen,
  src,
  theme,
  onApply,
  onClose,
}) => {
  const imgRef = useRef<HTMLImageElement>(null);
  const [aspect, setAspect] = useState<AspectPreset>('free');
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setAspect('free');
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setLoadError(null);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleApply = async () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    setApplying(true);

    try {
      const natW = img.naturalWidth;
      const natH = img.naturalHeight;
      let cropW = natW / zoom;
      let cropH = natH / zoom;

      if (aspect !== 'free') {
        const [rw, rh] = aspect.split(':').map(Number);
        const targetRatio = rw / rh;
        if (cropW / cropH > targetRatio) {
          cropW = cropH * targetRatio;
        } else {
          cropH = cropW / targetRatio;
        }
      }

      // Clamped symmetrically — NEVER breaks locked aspect ratio!
      const maxX = Math.max(0, natW - cropW);
      const maxY = Math.max(0, natH - cropH);
      const sx = Math.min(maxX, Math.max(0, (maxX / 2) + (offsetX / 100) * (maxX / 2)));
      const sy = Math.min(maxY, Math.max(0, (maxY / 2) + (offsetY / 100) * (maxY / 2)));

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(cropW));
      canvas.height = Math.max(1, Math.round(cropH));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);

      const mime = src.startsWith('data:image/jpeg') ? 'image/jpeg' : src.startsWith('data:image/webp') ? 'image/webp' : 'image/png';
      const dataUrl = canvas.toDataURL(mime, 0.92);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode cropped image'))), mime, 0.92);
      });
      onApply(blob, dataUrl);
      onClose();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to crop image (cross-origin restriction).');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      className="authorly-modal-backdrop authorly-portal"
      data-authorly-theme={theme}
      role="dialog"
      aria-modal="true"
      aria-label="Crop image"
    >
      <div className="authorly-modal" style={{ width: 'min(92vw, 42rem)' }}>
        <header className="authorly-modal-header">
          <h2 className="authorly-modal-title">Crop Image</h2>
          <button type="button" className="authorly-btn authorly-btn-sm" onClick={onClose} aria-label="Close crop dialog">
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="authorly-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {loadError ? (
            <p className="authorly-field-error">{loadError}</p>
          ) : (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'var(--authorly-bg-muted)',
                  borderRadius: 'var(--authorly-radius-md)',
                  overflow: 'hidden',
                  maxHeight: '50vh',
                  padding: '0.5rem',
                }}
              >
                <img
                  ref={imgRef}
                  src={src}
                  alt="Crop preview"
                  crossOrigin="anonymous"
                  onError={() => setLoadError('Could not load image for cropping (check URL or CORS headers).')}
                  style={{
                    maxWidth: '100%',
                    maxHeight: '46vh',
                    objectFit: 'contain',
                    transform: `scale(${zoom}) translate(${-offsetX / 8}%, ${-offsetY / 8}%)`,
                    borderRadius: 'var(--authorly-radius-sm)',
                  }}
                />
              </div>

              <div className="authorly-image-resize-row">
                <span>Aspect:</span>
                {(['free', '1:1', '4:3', '16:9'] as AspectPreset[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="authorly-btn authorly-btn-sm"
                    aria-pressed={aspect === p}
                    onClick={() => setAspect(p)}
                  >
                    {p === 'free' ? 'Free' : p}
                  </button>
                ))}
              </div>

              <label className="authorly-meta-field">
                <span className="authorly-meta-label">Zoom ({zoom.toFixed(1)}×)</span>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.1}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                />
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <label className="authorly-meta-field">
                  <span className="authorly-meta-label">Horizontal</span>
                  <input type="range" min={-100} max={100} value={offsetX} onChange={(e) => setOffsetX(Number(e.target.value))} />
                </label>
                <label className="authorly-meta-field">
                  <span className="authorly-meta-label">Vertical</span>
                  <input type="range" min={-100} max={100} value={offsetY} onChange={(e) => setOffsetY(Number(e.target.value))} />
                </label>
              </div>
            </>
          )}
        </div>

        <footer className="authorly-modal-footer">
          <button type="button" className="authorly-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="authorly-btn authorly-btn-primary"
            onClick={() => void handleApply()}
            disabled={applying || Boolean(loadError)}
          >
            {applying ? 'Applying…' : 'Apply Crop'}
          </button>
        </footer>
      </div>
    </div>
  );
};
