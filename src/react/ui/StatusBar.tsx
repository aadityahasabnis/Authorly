import React, { useEffect, useState } from 'react';
import { Check, Clock, FileText, Type } from 'lucide-react';
import type { DocumentMetrics } from '../../core/model/types';

export interface StatusBarProps {
  metrics: DocumentMetrics;
  selectedCount?: number;
  lastSavedAt?: Date | null;
  saveStatus?: 'idle' | 'dirty' | 'saving' | 'saved' | 'error';
}

function formatRelative(date: Date, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - date.getTime()) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString();
}

/**
 * Pure model-driven StatusBar:
 * - Shows exact real words/chars (`0 words · 0 chars` when empty — NEVER counts placeholders or chrome!).
 * - Live-ticking relative save timestamp (updates every 30s!).
 * - No `role="status"` spamming screen readers on every keystroke!
 */
export const StatusBar: React.FC<StatusBarProps> = ({
  metrics,
  selectedCount = 0,
  lastSavedAt,
  saveStatus = 'idle',
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!lastSavedAt) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [lastSavedAt]);

  return (
    <footer className="authorly-status-bar" aria-label="Document statistics">
      <div className="authorly-status-group">
        {selectedCount > 0 && (
          <span className="authorly-badge">
            {selectedCount} selected · Ctrl+C Copy · Ctrl+X Cut · Del Delete · Esc Clear
          </span>
        )}
        <span className="authorly-status-item">
          <FileText size={13} aria-hidden="true" />
          {metrics.words} {metrics.words === 1 ? 'word' : 'words'}
        </span>
        <span className="authorly-status-item">
          <Type size={13} aria-hidden="true" />
          {metrics.chars} {metrics.chars === 1 ? 'char' : 'chars'}
        </span>
        <span className="authorly-status-item">
          <Clock size={13} aria-hidden="true" />
          {metrics.readingTimeMinutes === 0 ? '0 min read' : `${metrics.readingTimeMinutes} min read`}
        </span>
      </div>

      <div className="authorly-status-group">
        {saveStatus === 'saving' && <span className="authorly-status-item">Saving…</span>}
        {saveStatus === 'error' && <span className="authorly-field-error">Save failed</span>}
        {saveStatus === 'dirty' && <span className="authorly-status-item">Unsaved changes</span>}
        {(saveStatus === 'saved' || lastSavedAt) && lastSavedAt && saveStatus !== 'saving' && saveStatus !== 'error' && (
          <span className="authorly-status-item">
            <Check size={13} aria-hidden="true" />
            Saved {formatRelative(lastSavedAt, nowMs)}
          </span>
        )}
      </div>
    </footer>
  );
};
