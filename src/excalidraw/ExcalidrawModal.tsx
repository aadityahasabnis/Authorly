import React, { useEffect, useRef, useState } from 'react';
import { X, Download } from 'lucide-react';
import type { UploadAdapter } from '../core/model/types';
import {
  MAX_EXCALIDRAW_APPSTATE_BYTES,
  MAX_EXCALIDRAW_ELEMENTS_BYTES,
  utf8ByteLength,
} from '../core/serialization/sanitize-shared';
import { fileToDataUrl } from '../media/xhr';

export interface ExcalidrawSavePayload {
  elements: string;
  appState: string;
  files?: Record<string, { id: string; mimeType: string; dataURL: string; created?: number }>;
  imageDataUrl?: string;
  imageUrl?: string;
  sceneUrl?: string;
}

export interface ExcalidrawModalProps {
  isOpen: boolean;
  darkMode?: boolean;
  initialElements?: string;
  initialAppState?: string;
  initialFiles?: Record<string, { id: string; mimeType: string; dataURL: string; created?: number }>;
  uploadAdapter?: UploadAdapter;
  onSave: (payload: ExcalidrawSavePayload) => void;
  onClose: () => void;
}

interface ExcalidrawApi {
  getSceneElements: () => ReadonlyArray<Record<string, unknown>>;
  getAppState: () => Record<string, unknown>;
  getFiles: () => Record<string, { id: string; mimeType: string; dataURL: string; created?: number }>;
}

interface ExcalidrawModuleShape {
  Excalidraw: React.ComponentType<Record<string, unknown>>;
  exportToBlob?: (opts: Record<string, unknown>) => Promise<Blob>;
}

/**
 * Strips transient UI state before persisting so appState stays lean and clean.
 */
function pickPersistableAppState(raw: Record<string, unknown>): Record<string, unknown> {
  return {
    viewBackgroundColor: raw.viewBackgroundColor,
    gridSize: raw.gridSize,
    theme: raw.theme,
  };
}

/**
 * Optional lazy-loaded Excalidraw Modal (`authorly-editor/excalidraw`).
 * - Syncs dark theme into canvas (`theme: 'dark' | 'light'`).
 * - Preserves embedded `files` (fixes silent image loss on re-edit!).
 * - Uploads preview + scene JSON via `UploadAdapter` when configured.
 * - Aspect-fit blob export (no hardcoded 1200×800 clipping!).
 * - Memo-safe `onClose` via ref (never tears down modal on parent re-render!).
 */
export const ExcalidrawModal: React.FC<ExcalidrawModalProps> = ({
  isOpen,
  darkMode = false,
  initialElements,
  initialAppState,
  initialFiles,
  uploadAdapter,
  onSave,
  onClose,
}) => {
  const apiRef = useRef<ExcalidrawApi | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [mod, setMod] = useState<ExcalidrawModuleShape | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoadError(null);
    setSaveError(null);

    const load = async () => {
      try {
        const imported = (await import('@excalidraw/excalidraw')) as unknown as ExcalidrawModuleShape;
        try {
          await import('@excalidraw/excalidraw/index.css');
        } catch {
          // Optional stylesheet import if host bundler loads CSS separately
        }
        if (active) setMod(imported);
      } catch (err) {
        if (active) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Install optional peer dependency @excalidraw/excalidraw to use drawings.'
          );
        }
      }
    };

    void load();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      active = false;
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      apiRef.current = null;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const parsedElements = (() => {
    if (!initialElements) return undefined;
    try {
      const p: unknown = JSON.parse(initialElements);
      return Array.isArray(p) ? p : undefined;
    } catch {
      return undefined;
    }
  })();

  const parsedAppState = (() => {
    const base: Record<string, unknown> = {
      theme: darkMode ? 'dark' : 'light',
      viewBackgroundColor: darkMode ? '#0f172a' : '#ffffff',
    };
    if (!initialAppState) return base;
    try {
      const p: unknown = JSON.parse(initialAppState);
      if (p && typeof p === 'object' && !Array.isArray(p)) {
        return { ...base, ...(p as Record<string, unknown>), theme: darkMode ? 'dark' : 'light' };
      }
    } catch {
      // ignore invalid initial state
    }
    return base;
  })();

  const handleSave = async () => {
    const api = apiRef.current;
    if (!api || !mod) return;
    setSaving(true);
    setSaveError(null);

    try {
      const elements = api.getSceneElements();
      const appStateRaw = api.getAppState();
      const files = api.getFiles();
      const elementsJson = JSON.stringify(elements);
      const appStateJson = JSON.stringify(pickPersistableAppState(appStateRaw));

      if (utf8ByteLength(elementsJson) > MAX_EXCALIDRAW_ELEMENTS_BYTES) {
        throw new Error('Drawing scene exceeds 1 MB inline limit. Remove complex paths or configure an UploadAdapter.');
      }
      if (utf8ByteLength(appStateJson) > MAX_EXCALIDRAW_APPSTATE_BYTES) {
        throw new Error('Drawing state exceeds 500 KB limit.');
      }

      let imageDataUrl: string | undefined;
      let imageUrl: string | undefined;
      let sceneUrl: string | undefined;

      if (typeof mod.exportToBlob === 'function' && elements.length > 0) {
        const blob = await mod.exportToBlob({
          elements,
          appState: { ...appStateRaw, exportWithDarkMode: darkMode },
          files,
          mimeType: 'image/png',
          exportPadding: 16,
        });

        if (uploadAdapter) {
          const uploaded = await uploadAdapter.upload(blob, {
            kind: 'excalidraw-asset',
            filename: `excalidraw-${Date.now()}.png`,
          });
          imageUrl = uploaded.url;
          try {
            const sceneBlob = new Blob([JSON.stringify({ elements, appState: pickPersistableAppState(appStateRaw), files })], {
              type: 'application/json',
            });
            const sceneUploaded = await uploadAdapter.upload(sceneBlob, {
              kind: 'excalidraw-scene',
              filename: `excalidraw-${Date.now()}.json`,
            });
            sceneUrl = sceneUploaded.url;
          } catch {
            // Optional scene upload; keep inline elements fallback intact
          }
        } else {
          imageDataUrl = await fileToDataUrl(blob);
        }
      }

      onSave({
        elements: elementsJson,
        appState: appStateJson,
        files: Object.keys(files).length > 0 ? files : undefined,
        imageDataUrl,
        imageUrl,
        sceneUrl,
      });
      onCloseRef.current();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save drawing.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportPng = async () => {
    const api = apiRef.current;
    if (!api || !mod?.exportToBlob) return;
    const blob = await mod.exportToBlob({
      elements: api.getSceneElements(),
      appState: { ...api.getAppState(), exportWithDarkMode: darkMode },
      files: api.getFiles(),
      mimeType: 'image/png',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `authorly-drawing-${Date.now()}.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const ExcalidrawComp = mod?.Excalidraw;

  return (
    <div
      className="authorly-modal-backdrop authorly-portal"
      data-authorly-theme={darkMode ? 'dark' : 'light'}
      role="dialog"
      aria-modal="true"
      aria-label="Excalidraw drawing editor"
    >
      <div className="authorly-modal authorly-modal-fullscreen">
        <header className="authorly-modal-header">
          <h2 className="authorly-modal-title">Excalidraw Drawing</h2>
          <div className="authorly-toolbar-group">
            <button type="button" className="authorly-btn authorly-btn-sm" onClick={() => void handleExportPng()} disabled={!ExcalidrawComp}>
              <Download size={14} aria-hidden="true" />
              PNG
            </button>
            <button type="button" className="authorly-btn authorly-btn-sm" onClick={() => onCloseRef.current()} aria-label="Close drawing modal">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="authorly-modal-body" style={{ padding: 0 }}>
          {loadError ? (
            <div style={{ padding: '2rem', textAlign: 'center' }}>
              <p className="authorly-field-error">{loadError}</p>
            </div>
          ) : !ExcalidrawComp ? (
            <div style={{ padding: '2rem', display: 'flex', gap: '0.75rem', alignItems: 'center', justifyContent: 'center' }}>
              <span className="authorly-spinner" aria-hidden="true" />
              <span>Loading Excalidraw canvas…</span>
            </div>
          ) : (
            <ExcalidrawComp
              excalidrawAPI={(api: ExcalidrawApi) => {
                apiRef.current = api;
              }}
              theme={darkMode ? 'dark' : 'light'}
              initialData={{
                elements: parsedElements,
                appState: parsedAppState,
                files: initialFiles,
              }}
            />
          )}
        </div>

        <footer className="authorly-modal-footer">
          {saveError && <span className="authorly-field-error" style={{ marginRight: 'auto' }}>{saveError}</span>}
          <button type="button" className="authorly-btn" onClick={() => onCloseRef.current()}>
            Cancel
          </button>
          <button
            type="button"
            className="authorly-btn authorly-btn-primary"
            onClick={() => void handleSave()}
            disabled={!ExcalidrawComp || saving}
          >
            {saving ? 'Saving…' : 'Save Drawing'}
          </button>
        </footer>
      </div>
    </div>
  );
};

export default ExcalidrawModal;
