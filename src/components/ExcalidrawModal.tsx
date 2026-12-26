/**
 * ExcalidrawModal Component - Lazy-loaded full-screen modal for Excalidraw drawing.
 * `@excalidraw/excalidraw` is an optional peer dependency and is only imported when
 * the modal is opened, keeping the core JS and CSS bundles lightweight.
 */

import React, { useState, useCallback, useEffect, useRef, useId } from 'react';
import { createPortal } from 'react-dom';
import { X, Check } from 'lucide-react';

export type ExcalidrawElementRecord = Record<string, unknown>;
export type ExcalidrawAppState = Record<string, unknown>;

interface ExcalidrawAPI {
  getSceneElements: () => readonly ExcalidrawElementRecord[];
  getAppState: () => ExcalidrawAppState;
  getFiles: () => Record<string, unknown>;
}

interface ExcalidrawModule {
  Excalidraw: React.ComponentType<{
    excalidrawAPI?: (api: ExcalidrawAPI) => void;
    initialData?: {
      elements?: readonly ExcalidrawElementRecord[];
      appState?: Partial<ExcalidrawAppState>;
    };
    theme?: 'dark' | 'light';
  }>;
  exportToBlob: (opts: {
    elements: readonly ExcalidrawElementRecord[];
    appState: Record<string, unknown>;
    files: Record<string, unknown>;
    getDimensions?: () => { width: number; height: number };
  }) => Promise<Blob>;
}

const MAX_ELEMENTS_BYTES = 1_000_000;
const MAX_APP_STATE_BYTES = 500_000;
const MAX_DATA_URL_BYTES = 1_500_000;

function byteLength(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).byteLength;
  }
  return str.length;
}

export interface ExcalidrawModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    imageDataUrl: string,
    elements: readonly ExcalidrawElementRecord[],
    appState: Partial<ExcalidrawAppState>
  ) => void;
  initialElements?: readonly ExcalidrawElementRecord[];
  initialAppState?: Partial<ExcalidrawAppState>;
  darkMode?: boolean;
}

export const ExcalidrawModal: React.FC<ExcalidrawModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialElements = [],
  initialAppState = {},
  darkMode = false,
}) => {
  const apiRef = useRef<ExcalidrawAPI | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const isSavingRef = useRef(false);
  const isOpenRef = useRef(isOpen);
  const activeReaderRef = useRef<FileReader | null>(null);
  const titleId = useId();

  const [excalidrawMod, setExcalidrawMod] = useState<ExcalidrawModule | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    isSavingRef.current = isSaving;
  }, [isSaving]);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  // Dynamically load optional peer `@excalidraw/excalidraw` (+ CSS) only when modal opens
  useEffect(() => {
    if (!isOpen || excalidrawMod) return;
    let cancelled = false;
    setLoadError(null);

    const load = async () => {
      try {
        const mod = (await import('@excalidraw/excalidraw')) as unknown as ExcalidrawModule;
        try {
          await import('@excalidraw/excalidraw/index.css');
        } catch {
          // Consumer may already include Excalidraw CSS globally
        }
        if (!cancelled) {
          setExcalidrawMod(mod);
        }
      } catch {
        if (!cancelled) {
          setLoadError(
            'Excalidraw is not installed. Install optional peer dependency "@excalidraw/excalidraw" to enable drawing blocks.'
          );
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, excalidrawMod]);

  // Focus management, Escape close, and body scroll lock
  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frame = requestAnimationFrame(() => {
      dialogRef.current?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSavingRef.current) {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (activeReaderRef.current) {
        activeReaderRef.current.abort();
        activeReaderRef.current = null;
      }
      apiRef.current = null;
      previousFocusRef.current?.focus();
    };
  }, [isOpen, onClose]);

  const sanitizedAppState: Partial<ExcalidrawAppState> = {
    ...initialAppState,
    collaborators: undefined,
    selectedElementIds: undefined,
    hoveredElementIds: undefined,
    viewBackgroundColor:
      typeof initialAppState.viewBackgroundColor === 'string' && initialAppState.viewBackgroundColor
        ? initialAppState.viewBackgroundColor
        : darkMode
          ? '#1e1e1e'
          : '#ffffff',
    theme: darkMode ? 'dark' : 'light',
  };

  const handleSave = useCallback(async () => {
    const api = apiRef.current;
    if (!api || !excalidrawMod) return;

    setSaveError(null);
    setIsSaving(true);
    try {
      const elements = api.getSceneElements();
      const appState = api.getAppState();
      const files = api.getFiles();

      const elementsBytes = byteLength(JSON.stringify(elements));
      if (elementsBytes > MAX_ELEMENTS_BYTES) {
        setSaveError('Drawing elements exceed the 1 MB limit. Please simplify your drawing.');
        setIsSaving(false);
        return;
      }

      const appStateBytes = byteLength(JSON.stringify(appState));
      if (appStateBytes > MAX_APP_STATE_BYTES) {
        setSaveError('Drawing state exceeds the 500 KB limit. Please simplify your drawing.');
        setIsSaving(false);
        return;
      }

      const filesBytes = byteLength(JSON.stringify(files || {}));
      if (filesBytes > MAX_DATA_URL_BYTES) {
        setSaveError('Embedded files in this drawing exceed the 1.5 MB limit.');
        setIsSaving(false);
        return;
      }

      const blob = await excalidrawMod.exportToBlob({
        elements,
        appState: {
          ...appState,
          exportBackground: true,
          exportWithDarkMode: darkMode,
        },
        files,
        getDimensions: () => ({ width: 1200, height: 800 }),
      });

      if (!isOpenRef.current) return;

      const reader = new FileReader();
      activeReaderRef.current = reader;
      reader.onloadend = () => {
        activeReaderRef.current = null;
        if (!isOpenRef.current) return;
        const dataUrl = String(reader.result || '');
        if (byteLength(dataUrl) > MAX_DATA_URL_BYTES) {
          setSaveError('Exported preview image exceeds the 1.5 MB limit.');
          setIsSaving(false);
          return;
        }
        setIsSaving(false);
        onSave(dataUrl, elements, appState);
      };
      reader.onerror = () => {
        activeReaderRef.current = null;
        if (!isOpenRef.current) return;
        setSaveError('Failed to read exported image. Please try again.');
        setIsSaving(false);
      };
      reader.onabort = () => {
        activeReaderRef.current = null;
      };
      reader.readAsDataURL(blob);
    } catch {
      if (!isOpenRef.current) return;
      setSaveError('Failed to export drawing. Please try again.');
      setIsSaving(false);
    }
  }, [excalidrawMod, onSave, darkMode]);

  if (!isOpen || typeof document === 'undefined') return null;

  const ExcalidrawComponent = excalidrawMod?.Excalidraw;

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      className={`cb-excalidraw-modal ${darkMode ? 'cb-dark' : ''}`.trim()}
    >
      <div className="cb-excalidraw-modal-header">
        <h2 id={titleId} className="cb-excalidraw-modal-title">
          Excalidraw Drawing
        </h2>
        <div className="cb-excalidraw-modal-actions">
          <button
            type="button"
            className="cb-excalidraw-modal-btn cb-excalidraw-modal-btn-primary"
            onClick={handleSave}
            disabled={isSaving || !excalidrawMod}
          >
            <Check size={16} aria-hidden="true" />
            {isSaving ? 'Saving...' : 'Save'}
          </button>
          <button
            type="button"
            className="cb-excalidraw-modal-btn"
            onClick={onClose}
            disabled={isSaving}
          >
            <X size={16} aria-hidden="true" />
            Cancel
          </button>
        </div>
      </div>

      {saveError && (
        <div className="cb-excalidraw-modal-error" role="alert">
          {saveError}
        </div>
      )}

      <div className="cb-excalidraw-modal-canvas">
        {loadError ? (
          <div className="cb-excalidraw-modal-fallback" role="alert">
            {loadError}
          </div>
        ) : ExcalidrawComponent ? (
          <ExcalidrawComponent
            excalidrawAPI={(api) => {
              apiRef.current = api;
            }}
            initialData={{
              elements: initialElements,
              appState: sanitizedAppState,
            }}
            theme={darkMode ? 'dark' : 'light'}
          />
        ) : (
          <div className="cb-excalidraw-modal-fallback">Loading drawing canvas...</div>
        )}
      </div>
    </div>,
    document.body
  );
};
