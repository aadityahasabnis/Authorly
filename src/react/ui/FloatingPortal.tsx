import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { autoUpdate, computePosition, flip, offset, shift, size, type Placement } from '@floating-ui/dom';
import type { ThemeMode } from '../../core/model/types';

export interface FloatingPortalProps {
  open: boolean;
  anchorEl: HTMLElement | { getBoundingClientRect: () => DOMRect } | null;
  placement?: Placement;
  offsetPx?: number;
  theme: ThemeMode;
  onClose?: () => void;
  className?: string;
  children: React.ReactNode;
}

/**
 * Collision-safe, auto-flipping, viewport-sized, theme-synced portal powered by `@floating-ui/dom`.
 * Dynamically sets `--authorly-portal-max-h` and `--authorly-portal-max-w` from real viewport space
 * so popovers use available room cleanly without EVER clipping off-screen!
 */
export const FloatingPortal: React.FC<FloatingPortalProps> = ({
  open,
  anchorEl,
  placement = 'bottom-start',
  offsetPx = 6,
  theme,
  onClose,
  className = '',
  children,
}) => {
  const [floatingEl, setFloatingEl] = useState<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!open || !anchorEl || !floatingEl) {
      setCoords(null);
      return;
    }

    const update = async () => {
      try {
        const pos = await computePosition(anchorEl, floatingEl, {
          placement,
          strategy: 'fixed',
          middleware: [
            offset(offsetPx),
            flip({ padding: 8, fallbackPlacements: ['top-start', 'bottom-end', 'top-end'] }),
            shift({ padding: 8 }),
            size({
              padding: 8,
              apply({ availableHeight, availableWidth, elements }) {
                const maxH = Math.max(160, Math.min(Math.floor(availableHeight), 520));
                const maxW = Math.max(200, Math.min(Math.floor(availableWidth), 560));
                elements.floating.style.setProperty('--authorly-portal-max-h', `${maxH}px`);
                elements.floating.style.setProperty('--authorly-portal-max-w', `${maxW}px`);
              },
            }),
          ],
        });
        setCoords({ x: pos.x, y: pos.y });
      } catch {
        // Ignore detached reference errors
      }
    };

    const cleanup = autoUpdate(anchorEl, floatingEl, () => {
      void update();
    });
    return cleanup;
  }, [open, anchorEl, floatingEl, placement, offsetPx]);

  useEffect(() => {
    if (!open || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (!floatingEl) return;
      const target = e.target as Node;
      if (floatingEl.contains(target)) return;
      if (anchorEl instanceof HTMLElement && anchorEl.contains(target)) return;
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousedown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('mousedown', onPointerDown, true);
    };
  }, [open, onClose, floatingEl, anchorEl]);

  if (!open || !anchorEl || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={setFloatingEl}
      className={`authorly-portal ${className}`.trim()}
      data-authorly-theme={theme}
      style={{
        position: 'fixed',
        top: coords ? `${coords.y}px` : '-9999px',
        left: coords ? `${coords.x}px` : '-9999px',
        visibility: coords ? 'visible' : 'hidden',
        zIndex: 'var(--authorly-z-popover)' as unknown as number,
      }}
    >
      {children}
    </div>,
    document.body
  );
};
