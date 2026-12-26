/**
 * SelectionToolbar Component - Contextual floating toolbar above selected text
 * Reuses shared popovers from `src/ui/shared/`, uses deterministic Range ops
 * (zero `execCommand`, zero `setTimeout` formatting races), supports `inlineFormats` & `readOnly`.
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { EditorInstance, InlineFormat } from '../core/types';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  Palette,
  Highlighter,
  Link,
  CaseSensitive,
  AlignLeft,
  Type,
  TextCursorInput,
  X,
} from 'lucide-react';
import {
  toggleBold,
  toggleItalic,
  toggleUnderline,
  toggleStrikethrough,
  toggleInlineCode,
  insertLink,
  setTextColor,
  setHighlightColor,
  setAlignment,
  setFontFamily,
  setFontSize,
} from '../core/commands';
import { applyTextCase, type TextCaseMode } from '../inline/text-case';
import { getBlockFromChild } from '../utils/helpers';
import { ColorPalette } from '../ui/shared/ColorPalette';
import { LinkPopover } from '../ui/shared/LinkPopover';
import { AlignmentMenu, type TextAlignment } from '../ui/shared/AlignmentMenu';
import { TextCaseMenu } from '../ui/shared/TextCaseMenu';

export interface SelectionToolbarProps {
  editor: EditorInstance | null;
  darkMode?: boolean;
  readOnly?: boolean;
  inlineFormats?: InlineFormat[];
  onContentMutate?: (operation?: string) => void;
}

type PopoverType = 'textColor' | 'highlight' | 'link' | 'textCase' | 'align' | 'fontFamily' | 'fontSize' | null;

const FONT_FAMILIES = [
  { value: 'inherit', label: 'Default' },
  { value: 'Arial, sans-serif', label: 'Arial' },
  { value: '"Times New Roman", serif', label: 'Times New Roman' },
  { value: '"Courier New", monospace', label: 'Courier New' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: 'Verdana, sans-serif', label: 'Verdana' },
  { value: '"Trebuchet MS", sans-serif', label: 'Trebuchet' },
  { value: 'Tahoma, sans-serif', label: 'Tahoma' },
] as const;

const FONT_SIZES = [
  { value: '0.75rem', label: '12px' },
  { value: '0.875rem', label: '14px' },
  { value: '1rem', label: '16px' },
  { value: '1.125rem', label: '18px' },
  { value: '1.25rem', label: '20px' },
  { value: '1.5rem', label: '24px' },
  { value: '1.875rem', label: '30px' },
  { value: '2.25rem', label: '36px' },
  { value: '3rem', label: '48px' },
] as const;

export const SelectionToolbar: React.FC<SelectionToolbarProps> = ({
  editor,
  darkMode = false,
  readOnly = false,
  inlineFormats,
  onContentMutate,
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const [activePopover, setActivePopover] = useState<PopoverType>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const toolbarRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const isInteractingRef = useRef(false);
  const leaveTimerRef = useRef<number | null>(null);

  const allows = (fmt: InlineFormat) => !inlineFormats || inlineFormats.includes(fmt);

  const saveSelection = useCallback(() => {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      if (editor?.container && editor.container.contains(range.commonAncestorContainer)) {
        savedRangeRef.current = range.cloneRange();
      }
    }
  }, [editor]);

  const restoreSelection = useCallback(() => {
    if (!savedRangeRef.current || !editor?.container) return;
    const selection = window.getSelection();
    if (!selection) return;
    try {
      selection.removeAllRanges();
      selection.addRange(savedRangeRef.current);
      const ancestor = savedRangeRef.current.commonAncestorContainer;
      let focusTarget: HTMLElement | null =
        ancestor.nodeType === Node.ELEMENT_NODE ? (ancestor as HTMLElement) : ancestor.parentElement;
      while (focusTarget && focusTarget !== editor.container) {
        if (focusTarget.getAttribute('contenteditable') === 'true') {
          focusTarget.focus();
          break;
        }
        focusTarget = focusTarget.parentElement;
      }
    } catch {
      // Ignore detached range
    }
  }, [editor]);

  const updateToolbar = useCallback(() => {
    if (readOnly) {
      setIsVisible(false);
      setActivePopover(null);
      return;
    }
    if (isInteractingRef.current) return;

    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) {
      setIsVisible(false);
      setActivePopover(null);
      savedRangeRef.current = null;
      return;
    }

    const range = selection.getRangeAt(0);
    if (!editor?.container || !editor.container.contains(range.commonAncestorContainer)) {
      setIsVisible(false);
      setActivePopover(null);
      savedRangeRef.current = null;
      return;
    }

    const rect = range.getBoundingClientRect();
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const halfWidth = 190;
    const rawLeft = rect.left + window.scrollX + rect.width / 2;
    const clampedLeft = Math.max(window.scrollX + halfWidth + 8, Math.min(rawLeft, window.scrollX + vw - halfWidth - 8));
    const top = Math.max(window.scrollY + 8, rect.top + window.scrollY - 50);

    setPosition({ top, left: clampedLeft });
    setIsVisible(true);
    saveSelection();
  }, [editor, readOnly, saveSelection]);

  useEffect(() => {
    let rafId: number | null = null;
    const schedule = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        updateToolbar();
      });
    };

    document.addEventListener('selectionchange', schedule);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      document.removeEventListener('selectionchange', schedule);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [updateToolbar]);

  useEffect(() => {
    return () => {
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleMouseEnter = () => {
      isInteractingRef.current = true;
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current);
        leaveTimerRef.current = null;
      }
    };
    const handleMouseLeave = () => {
      isInteractingRef.current = false;
      if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = window.setTimeout(() => {
        if (!isInteractingRef.current) updateToolbar();
      }, 120);
    };

    const toolbar = toolbarRef.current;
    const popover = popoverRef.current;
    toolbar?.addEventListener('mouseenter', handleMouseEnter);
    toolbar?.addEventListener('mouseleave', handleMouseLeave);
    popover?.addEventListener('mouseenter', handleMouseEnter);
    popover?.addEventListener('mouseleave', handleMouseLeave);

    return () => {
      toolbar?.removeEventListener('mouseenter', handleMouseEnter);
      toolbar?.removeEventListener('mouseleave', handleMouseLeave);
      popover?.removeEventListener('mouseenter', handleMouseEnter);
      popover?.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [updateToolbar, activePopover, isVisible]);

  useEffect(() => {
    if (!activePopover) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node) &&
        !toolbarRef.current?.contains(e.target as Node)
      ) {
        setActivePopover(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setActivePopover(null);
        restoreSelection();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [activePopover, restoreSelection]);

  const runSyncFormat = (fn: (container: HTMLElement) => void, operation: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    if (!editor?.container) return;
    restoreSelection();
    fn(editor.container);
    saveSelection();
    onContentMutate?.(operation);
  };

  const togglePopover = (next: PopoverType) => (e: React.MouseEvent) => {
    e.preventDefault();
    saveSelection();
    if (next === 'link' && editor?.container) {
      let existingHref = '';
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        let node: Node | null = selection.getRangeAt(0).commonAncestorContainer;
        while (node && node !== editor.container) {
          if (node instanceof HTMLAnchorElement) {
            existingHref = node.getAttribute('href') || '';
            break;
          }
          node = node.parentNode;
        }
      }
      setLinkUrl(existingHref);
    }
    setActivePopover((curr) => (curr === next ? null : next));
  };

  const handleClosePopover = () => {
    setActivePopover(null);
    restoreSelection();
  };

  const handleInsertLink = () => {
    restoreSelection();
    if (editor?.container && linkUrl.trim()) {
      insertLink(editor.container, linkUrl.trim());
      onContentMutate?.('insertLink');
    }
    setLinkUrl('');
    setActivePopover(null);
  };

  const handleAlign = (align: TextAlignment) => {
    restoreSelection();
    if (savedRangeRef.current && editor?.container) {
      const block = getBlockFromChild(savedRangeRef.current.commonAncestorContainer);
      if (block && editor.container.contains(block)) {
        setAlignment(block, align);
        onContentMutate?.('alignment');
      }
    }
    setActivePopover(null);
  };

  const handleTextCase = (mode: TextCaseMode) => {
    restoreSelection();
    if (editor?.container && applyTextCase(editor.container, mode)) {
      onContentMutate?.(`textCase:${mode}`);
    }
    setActivePopover(null);
  };

  if (!isVisible || readOnly || !editor) return null;

  return createPortal(
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label="Selection formatting toolbar"
      className={`cb-selection-toolbar ${darkMode ? 'cb-dark' : ''}`.trim()}
      style={{
        position: 'absolute',
        top: `${position.top}px`,
        left: `${position.left}px`,
        transform: 'translateX(-50%)',
        zIndex: 10000,
      }}
      onMouseDown={(e) => {
        const target = e.target as HTMLElement | null;
        if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) {
          return;
        }
        e.preventDefault();
        saveSelection();
      }}
    >
      <div className="cb-selection-toolbar-content">
        {allows('bold') && (
          <button type="button" className="cb-toolbar-btn" onClick={runSyncFormat(toggleBold, 'bold')} title="Bold (Ctrl+B)" aria-label="Bold">
            <Bold size={16} aria-hidden="true" />
          </button>
        )}
        {allows('italic') && (
          <button type="button" className="cb-toolbar-btn" onClick={runSyncFormat(toggleItalic, 'italic')} title="Italic (Ctrl+I)" aria-label="Italic">
            <Italic size={16} aria-hidden="true" />
          </button>
        )}
        {allows('underline') && (
          <button type="button" className="cb-toolbar-btn" onClick={runSyncFormat(toggleUnderline, 'underline')} title="Underline (Ctrl+U)" aria-label="Underline">
            <Underline size={16} aria-hidden="true" />
          </button>
        )}
        {allows('strikethrough') && (
          <button type="button" className="cb-toolbar-btn" onClick={runSyncFormat(toggleStrikethrough, 'strikethrough')} title="Strikethrough" aria-label="Strikethrough">
            <Strikethrough size={16} aria-hidden="true" />
          </button>
        )}
        {allows('code') && (
          <button type="button" className="cb-toolbar-btn" onClick={runSyncFormat(toggleInlineCode, 'inlineCode')} title="Inline Code" aria-label="Inline Code">
            <Code size={16} aria-hidden="true" />
          </button>
        )}

        <div className="cb-selection-toolbar-divider" />

        <button
          type="button"
          className={`cb-toolbar-btn ${activePopover === 'fontFamily' ? 'cb-toolbar-btn-active' : ''}`}
          onClick={togglePopover('fontFamily')}
          title="Font Family"
          aria-label="Font Family"
          aria-expanded={activePopover === 'fontFamily'}
        >
          <Type size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`cb-toolbar-btn ${activePopover === 'fontSize' ? 'cb-toolbar-btn-active' : ''}`}
          onClick={togglePopover('fontSize')}
          title="Font Size"
          aria-label="Font Size"
          aria-expanded={activePopover === 'fontSize'}
        >
          <TextCursorInput size={16} aria-hidden="true" />
        </button>

        {(allows('textColor') || allows('highlight')) && <div className="cb-selection-toolbar-divider" />}

        {allows('textColor') && (
          <button
            type="button"
            className={`cb-toolbar-btn ${activePopover === 'textColor' ? 'cb-toolbar-btn-active' : ''}`}
            onClick={togglePopover('textColor')}
            title="Text Color"
            aria-label="Text Color"
            aria-expanded={activePopover === 'textColor'}
          >
            <Palette size={16} aria-hidden="true" />
          </button>
        )}
        {allows('highlight') && (
          <button
            type="button"
            className={`cb-toolbar-btn ${activePopover === 'highlight' ? 'cb-toolbar-btn-active' : ''}`}
            onClick={togglePopover('highlight')}
            title="Highlight"
            aria-label="Highlight"
            aria-expanded={activePopover === 'highlight'}
          >
            <Highlighter size={16} aria-hidden="true" />
          </button>
        )}

        <div className="cb-selection-toolbar-divider" />

        {allows('link') && (
          <button
            type="button"
            className={`cb-toolbar-btn ${activePopover === 'link' ? 'cb-toolbar-btn-active' : ''}`}
            onClick={togglePopover('link')}
            title="Insert Link (Ctrl+K)"
            aria-label="Insert Link"
            aria-expanded={activePopover === 'link'}
          >
            <Link size={16} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className={`cb-toolbar-btn ${activePopover === 'align' ? 'cb-toolbar-btn-active' : ''}`}
          onClick={togglePopover('align')}
          title="Alignment"
          aria-label="Alignment"
          aria-expanded={activePopover === 'align'}
        >
          <AlignLeft size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`cb-toolbar-btn ${activePopover === 'textCase' ? 'cb-toolbar-btn-active' : ''}`}
          onClick={togglePopover('textCase')}
          title="Text Case"
          aria-label="Text Case"
          aria-expanded={activePopover === 'textCase'}
        >
          <CaseSensitive size={16} aria-hidden="true" />
        </button>
      </div>

      {activePopover && (
        <div
          ref={popoverRef}
          className="cb-selection-toolbar-popover cb-popover"
          style={{
            position: 'absolute',
            top: '100%',
            left: '50%',
            transform: 'translateX(-50%)',
            marginTop: '8px',
          }}
        >
          {activePopover === 'textColor' && (
            <ColorPalette
              title="Text Color"
              mode="text"
              onSelect={(color) => {
                restoreSelection();
                if (editor.container) setTextColor(editor.container, color);
                onContentMutate?.('textColor');
                setActivePopover(null);
              }}
              onClose={handleClosePopover}
            />
          )}
          {activePopover === 'highlight' && (
            <ColorPalette
              title="Highlight"
              mode="highlight"
              onSelect={(color) => {
                restoreSelection();
                if (editor.container) setHighlightColor(editor.container, color);
                onContentMutate?.('highlight');
                setActivePopover(null);
              }}
              onClose={handleClosePopover}
            />
          )}
          {activePopover === 'link' && (
            <LinkPopover
              url={linkUrl}
              onChangeUrl={setLinkUrl}
              onSubmit={handleInsertLink}
              onClose={handleClosePopover}
            />
          )}
          {activePopover === 'align' && (
            <AlignmentMenu onSelect={handleAlign} onClose={handleClosePopover} />
          )}
          {activePopover === 'textCase' && (
            <TextCaseMenu onSelectCase={handleTextCase} onClose={handleClosePopover} />
          )}
          {activePopover === 'fontFamily' && (
            <div className="cb-popover-content">
              <div className="cb-popover-header">
                <span className="cb-popover-title">Font Family</span>
                <button type="button" className="cb-popover-close" onClick={handleClosePopover} aria-label="Close font family menu">
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
              <div className="cb-popover-menu">
                {FONT_FAMILIES.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    className="cb-popover-menu-item"
                    style={{ fontFamily: value }}
                    onClick={() => {
                      restoreSelection();
                      setFontFamily(editor.container, value);
                      onContentMutate?.('fontFamily');
                      setActivePopover(null);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {activePopover === 'fontSize' && (
            <div className="cb-popover-content">
              <div className="cb-popover-header">
                <span className="cb-popover-title">Font Size</span>
                <button type="button" className="cb-popover-close" onClick={handleClosePopover} aria-label="Close font size menu">
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
              <div className="cb-popover-menu">
                {FONT_SIZES.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    className="cb-popover-menu-item"
                    onClick={() => {
                      restoreSelection();
                      setFontSize(editor.container, value);
                      onContentMutate?.('fontSize');
                      setActivePopover(null);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
};
