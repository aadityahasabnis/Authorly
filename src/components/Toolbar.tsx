/**
 * Toolbar Component - Refactored with shared popovers (`src/ui/shared/`),
 * deterministic DOM Range ops (zero `execCommand` / `queryCommandState`),
 * unified date/time tokens (`src/inline/tokens.ts`), and `cb-link-tooltip` class
 * (resolving the P0 `.cb-link-preview` CSS collision).
 */

import React, { useState, useCallback, useRef, useEffect, useMemo, JSX } from 'react';
import { createPortal } from 'react-dom';
import { sanitizeHtml, sanitizeUrl } from '../serialization/sanitize';
import { getToday, getTomorrow, getYesterday } from '../blocks/rich/date';
import { exportHtmlToPdf } from '../serialization/pdf-export';
import type { ToolbarProps, BlockType, InlineFormat } from '../core/types';
import {
  isFormatActive,
  toggleBold,
  toggleItalic,
  toggleUnderline,
  toggleStrikethrough,
  toggleInlineCode,
  insertLink,
  removeLink,
  setTextColor,
  setHighlightColor,
  setAlignment,
  clearFormatting,
} from '../core/commands';
import {
  createInlineDateElement,
  createInlineTimeElement,
  formatDateToken,
  formatTimeToken,
  parseLocalDate,
  toIsoDateString,
} from '../inline/tokens';
import { applyTextCase, type TextCaseMode } from '../inline/text-case';
import { getBlockFromChild } from '../utils/helpers';
import { ColorPalette } from '../ui/shared/ColorPalette';
import { LinkPopover } from '../ui/shared/LinkPopover';
import { AlignmentMenu, type TextAlignment } from '../ui/shared/AlignmentMenu';
import { TextCaseMenu } from '../ui/shared/TextCaseMenu';
import { TimePickerForm, type TimePickerValue } from '../ui/shared/TimePickerForm';
import {
  Bold,
  Italic,
  Underline,
  Code,
  Link,
  Highlighter,
  AlignLeft,
  Undo,
  Redo,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Heading1,
  Heading2,
  Heading3,
  Image,
  Video,
  Minus,
  Table,
  PenTool,
  Eraser,
  Download,
  FileCode,
  FileText,
  ChevronDown,
  AlertCircle,
  Palette,
  X,
  Edit3,
  Trash2,
  Calendar,
  Clock,
  CaseSensitive,
  type LucideIcon,
} from 'lucide-react';

interface ToolbarButton {
  key: string;
  icon: LucideIcon;
  label: string;
  action: (e: React.MouseEvent) => void;
  isActive?: () => boolean;
  shortcut?: string;
}

interface ToolbarGroup {
  name: string;
  buttons: ToolbarButton[];
}

type PopoverType = 'link' | 'highlight' | 'textColor' | 'date' | 'time' | 'textCase' | 'alignment' | 'insert' | null;

export const Toolbar: React.FC<ToolbarProps> = ({
  editor,
  className = '',
  darkMode = false,
  inlineFormats,
  enabledBlocks,
  readOnly = false,
  onContentMutate,
}) => {
  const [activePopover, setActivePopover] = useState<PopoverType>(null);
  const [popoverPosition, setPopoverPosition] = useState({ x: 0, y: 0 });
  const [linkUrl, setLinkUrl] = useState('');
  const [formatState, setFormatState] = useState({
    bold: false,
    italic: false,
    underline: false,
    code: false,
  });

  const [linkTooltip, setLinkTooltip] = useState<{
    url: string;
    element: HTMLAnchorElement;
    position: { x: number; y: number };
  } | null>(null);

  const [dateCalendar, setDateCalendar] = useState<{
    date: Date;
    element: HTMLElement;
    position: { x: number; y: number };
  } | null>(null);

  const [timePickerState, setTimePickerState] = useState<TimePickerValue>({
    hour: 12,
    minute: 0,
    period: 'AM',
    timezone: 'IST',
  });

  const [timePicker, setTimePicker] = useState<{
    element: HTMLElement;
    position: { x: number; y: number };
  } | null>(null);

  const toolbarRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const linkTooltipRef = useRef<HTMLDivElement>(null);
  const dateCalendarRef = useRef<HTMLDivElement>(null);
  const timePickerRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastPopoverAnchorRef = useRef<{ x: number; y: number }>({ x: 0, y: 44 });
  const linkHoverTimeoutRef = useRef<number | null>(null);
  const linkCloseTimeoutRef = useRef<number | null>(null);
  const dateHoverTimeoutRef = useRef<number | null>(null);
  const dateCloseTimeoutRef = useRef<number | null>(null);
  const timeHoverTimeoutRef = useRef<number | null>(null);
  const timeCloseTimeoutRef = useRef<number | null>(null);

  const allowsFormat = (fmt: InlineFormat) => !inlineFormats || inlineFormats.includes(fmt);
  const allowsBlock = (blk: BlockType) => !enabledBlocks || enabledBlocks.includes(blk);

  // RAF-throttled active-format detection via deterministic DOM inspection (zero queryCommandState)
  useEffect(() => {
    let rafId: number | null = null;
    const updateFormatState = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const container = editor?.container;
        if (!container) return;
        const selection = window.getSelection();
        if (!selection || !selection.rangeCount) return;
        if (!container.contains(selection.getRangeAt(0).commonAncestorContainer)) return;

        setFormatState({
          bold: isFormatActive('bold', container),
          italic: isFormatActive('italic', container),
          underline: isFormatActive('underline', container),
          code: isFormatActive('code', container),
        });
      });
    };

    document.addEventListener('selectionchange', updateFormatState);
    return () => {
      document.removeEventListener('selectionchange', updateFormatState);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [editor]);

  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years: JSX.Element[] = [];
    for (let year = currentYear - 25; year <= currentYear + 25; year++) {
      years.push(
        <option key={year} value={year}>
          {year}
        </option>,
      );
    }
    return years;
  }, []);

  const restoreSavedSelection = useCallback((clearAfter = true) => {
    const range = savedRangeRef.current;
    const container = editor?.container;
    if (!range || !container) return false;
    try {
      const selection = window.getSelection();
      if (!selection) return false;
      selection.removeAllRanges();
      selection.addRange(range);

      const ancestor = range.commonAncestorContainer;
      let focusTarget: HTMLElement | null =
        ancestor.nodeType === Node.ELEMENT_NODE ? (ancestor as HTMLElement) : ancestor.parentElement;
      while (focusTarget && focusTarget !== container) {
        if (focusTarget.getAttribute('contenteditable') === 'true') {
          focusTarget.focus();
          break;
        }
        focusTarget = focusTarget.parentElement;
      }
      return true;
    } catch {
      return false;
    } finally {
      if (clearAfter) savedRangeRef.current = null;
    }
  }, [editor]);

  // Close popovers & hover portals on outside click (includes timePicker!)
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        !toolbarRef.current?.contains(target)
      ) {
        setActivePopover(null);
        restoreSavedSelection(true);
      }
      if (linkTooltipRef.current && !linkTooltipRef.current.contains(target)) {
        setLinkTooltip(null);
      }
      if (dateCalendarRef.current && !dateCalendarRef.current.contains(target)) {
        setDateCalendar(null);
      }
      if (timePickerRef.current && !timePickerRef.current.contains(target)) {
        setTimePicker(null);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [restoreSavedSelection]);

  // Link hover tooltip (uses `.cb-link-tooltip`, zero collision with `.cb-link-preview` block!)
  useEffect(() => {
    const container = editor?.container;
    if (!container || readOnly) return;

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (linkCloseTimeoutRef.current) {
        window.clearTimeout(linkCloseTimeoutRef.current);
        linkCloseTimeoutRef.current = null;
      }
      const link = target?.closest('a.cb-link') as HTMLAnchorElement | null;
      if (link?.getAttribute('href')) {
        if (linkHoverTimeoutRef.current) window.clearTimeout(linkHoverTimeoutRef.current);
        linkHoverTimeoutRef.current = window.setTimeout(() => {
          const rect = link.getBoundingClientRect();
          setLinkTooltip({
            url: link.getAttribute('href') || '',
            element: link,
            position: { x: rect.left + window.scrollX, y: rect.bottom + window.scrollY + 8 },
          });
        }, 280);
      }
    };

    const handleMouseOut = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const related = e.relatedTarget as HTMLElement | null;
      if (target?.closest('a.cb-link')) {
        if (linkHoverTimeoutRef.current) {
          window.clearTimeout(linkHoverTimeoutRef.current);
          linkHoverTimeoutRef.current = null;
        }
        if (!related?.closest?.('.cb-link-tooltip')) {
          linkCloseTimeoutRef.current = window.setTimeout(() => setLinkTooltip(null), 200);
        }
      }
    };

    const handleScroll = () => setLinkTooltip(null);
    container.addEventListener('mouseover', handleMouseOver);
    container.addEventListener('mouseout', handleMouseOut);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      container.removeEventListener('mouseover', handleMouseOver);
      container.removeEventListener('mouseout', handleMouseOut);
      window.removeEventListener('scroll', handleScroll, true);
      if (linkHoverTimeoutRef.current) window.clearTimeout(linkHoverTimeoutRef.current);
      if (linkCloseTimeoutRef.current) window.clearTimeout(linkCloseTimeoutRef.current);
    };
  }, [editor, readOnly]);

  // Date & Time hover pickers
  useEffect(() => {
    const container = editor?.container;
    if (!container || readOnly) return;

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (dateCloseTimeoutRef.current) {
        window.clearTimeout(dateCloseTimeoutRef.current);
        dateCloseTimeoutRef.current = null;
      }
      if (timeCloseTimeoutRef.current) {
        window.clearTimeout(timeCloseTimeoutRef.current);
        timeCloseTimeoutRef.current = null;
      }

      const dateEl = target?.closest('.cb-date-inline') as HTMLElement | null;
      if (dateEl) {
        if (dateHoverTimeoutRef.current) window.clearTimeout(dateHoverTimeoutRef.current);
        dateHoverTimeoutRef.current = window.setTimeout(() => {
          const rect = dateEl.getBoundingClientRect();
          const parsed = parseLocalDate(dateEl.getAttribute('data-date') || dateEl.getAttribute('datetime')) || new Date();
          setDateCalendar({
            date: parsed,
            element: dateEl,
            position: { x: rect.left + window.scrollX, y: rect.bottom + window.scrollY + 8 },
          });
        }, 280);
      }

      const timeEl = target?.closest('.cb-time-inline') as HTMLElement | null;
      if (timeEl) {
        if (timeHoverTimeoutRef.current) window.clearTimeout(timeHoverTimeoutRef.current);
        timeHoverTimeoutRef.current = window.setTimeout(() => {
          const rect = timeEl.getBoundingClientRect();
          setTimePickerState({
            hour: parseInt(timeEl.getAttribute('data-hour') || '12', 10) || 12,
            minute: parseInt(timeEl.getAttribute('data-minute') || '0', 10) || 0,
            period: (timeEl.getAttribute('data-period') === 'PM' ? 'PM' : 'AM'),
            timezone: timeEl.getAttribute('data-timezone') || 'IST',
          });
          setTimePicker({
            element: timeEl,
            position: { x: rect.left + window.scrollX, y: rect.bottom + window.scrollY + 8 },
          });
        }, 280);
      }
    };

    const handleMouseOut = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const related = e.relatedTarget as HTMLElement | null;
      if (target?.closest('.cb-date-inline')) {
        if (dateHoverTimeoutRef.current) {
          window.clearTimeout(dateHoverTimeoutRef.current);
          dateHoverTimeoutRef.current = null;
        }
        if (!related?.closest?.('.cb-date-calendar')) {
          dateCloseTimeoutRef.current = window.setTimeout(() => setDateCalendar(null), 200);
        }
      }
      if (target?.closest('.cb-time-inline')) {
        if (timeHoverTimeoutRef.current) {
          window.clearTimeout(timeHoverTimeoutRef.current);
          timeHoverTimeoutRef.current = null;
        }
        if (!related?.closest?.('.cb-time-picker-hover')) {
          timeCloseTimeoutRef.current = window.setTimeout(() => setTimePicker(null), 200);
        }
      }
    };

    const handleScroll = () => {
      setDateCalendar(null);
      setTimePicker(null);
    };
    container.addEventListener('mouseover', handleMouseOver);
    container.addEventListener('mouseout', handleMouseOut);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      container.removeEventListener('mouseover', handleMouseOver);
      container.removeEventListener('mouseout', handleMouseOut);
      window.removeEventListener('scroll', handleScroll, true);
      if (dateHoverTimeoutRef.current) window.clearTimeout(dateHoverTimeoutRef.current);
      if (dateCloseTimeoutRef.current) window.clearTimeout(dateCloseTimeoutRef.current);
      if (timeHoverTimeoutRef.current) window.clearTimeout(timeHoverTimeoutRef.current);
      if (timeCloseTimeoutRef.current) window.clearTimeout(timeCloseTimeoutRef.current);
    };
  }, [editor, readOnly]);

  const computeClampedPopoverPos = useCallback((x: number, y: number) => {
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const popoverW = 280;
    const clampedX = Math.max(8, Math.min(x, Math.max(8, viewportW - popoverW - 8)));
    return { x: clampedX, y: Math.max(8, y) };
  }, []);

  const openPopover = useCallback(
    (type: PopoverType, e?: React.MouseEvent, reuseAnchor = false) => {
      if (readOnly) return;
      if (activePopover === type && !reuseAnchor) {
        setActivePopover(null);
        return;
      }

      if (reuseAnchor) {
        setPopoverPosition(computeClampedPopoverPos(lastPopoverAnchorRef.current.x, lastPopoverAnchorRef.current.y));
      } else if (e) {
        const button = e.currentTarget as HTMLElement;
        const rect = button.getBoundingClientRect();
        const rawPos = {
          x: rect.left,
          y: rect.bottom + 8,
        };
        lastPopoverAnchorRef.current = rawPos;
        setPopoverPosition(computeClampedPopoverPos(rawPos.x, rawPos.y));
      }
      setActivePopover(type);
      setLinkUrl('');
    },
    [activePopover, readOnly, computeClampedPopoverPos],
  );

  const handleClosePopover = useCallback(() => {
    setActivePopover(null);
    restoreSavedSelection(true);
  }, [restoreSavedSelection]);

  const handleInsertLink = useCallback(() => {
    if (linkUrl.trim() && editor?.container) {
      restoreSavedSelection(true);
      insertLink(editor.container, linkUrl.trim());
      onContentMutate?.('insertLink');
      setActivePopover(null);
      setLinkUrl('');
    }
  }, [linkUrl, editor, restoreSavedSelection, onContentMutate]);

  const handleTextColor = useCallback(
    (color: string) => {
      if (editor?.container) {
        restoreSavedSelection(true);
        setTextColor(editor.container, color);
        onContentMutate?.('textColor');
        setActivePopover(null);
      }
    },
    [editor, restoreSavedSelection, onContentMutate],
  );

  const handleHighlight = useCallback(
    (color: string) => {
      if (editor?.container) {
        restoreSavedSelection(true);
        // Clear highlight ONLY (never calls removeFormat!)
        setHighlightColor(editor.container, color);
        onContentMutate?.('highlight');
        setActivePopover(null);
      }
    },
    [editor, restoreSavedSelection, onContentMutate],
  );

  const handleAlign = useCallback(
    (align: TextAlignment) => {
      const range = savedRangeRef.current;
      const targetNode = range?.commonAncestorContainer || document.activeElement;
      const block = getBlockFromChild(targetNode);
      if (block && editor?.container.contains(block)) {
        setAlignment(block, align);
        onContentMutate?.('alignment');
      }
      setActivePopover(null);
      restoreSavedSelection(true);
    },
    [editor, onContentMutate, restoreSavedSelection],
  );

  const handleTextCase = useCallback(
    (mode: TextCaseMode) => {
      if (editor?.container) {
        restoreSavedSelection(true);
        if (applyTextCase(editor.container, mode)) {
          onContentMutate?.(`textCase:${mode}`);
        }
        setActivePopover(null);
      }
    },
    [editor, restoreSavedSelection, onContentMutate],
  );

  const handleEditLink = useCallback(() => {
    if (!linkTooltip || !editor?.container) return;
    setLinkUrl(linkTooltip.url);
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(linkTooltip.element);
      selection.removeAllRanges();
      selection.addRange(range);
      savedRangeRef.current = range.cloneRange();
    }
    const rect = linkTooltip.element.getBoundingClientRect();
    const toolbarRect = toolbarRef.current?.getBoundingClientRect();
    setPopoverPosition(
      computeClampedPopoverPos(rect.left - (toolbarRect?.left || 0), rect.bottom - (toolbarRect?.top || 0) + 8),
    );
    setLinkTooltip(null);
    setActivePopover('link');
  }, [linkTooltip, editor, computeClampedPopoverPos]);

  const handleRemoveLink = useCallback(() => {
    if (!linkTooltip || !editor?.container) return;
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(linkTooltip.element);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    removeLink(editor.container);
    onContentMutate?.('removeLink');
    setLinkTooltip(null);
  }, [linkTooltip, editor, onContentMutate]);

  const handleExport = useCallback(() => {
    if (!editor) return;
    const html = sanitizeHtml(editor.getHTML());
    const content = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Document</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 800px; margin: 0 auto; padding: 2rem; line-height: 1.6; }
    img { max-width: 100%; height: auto; }
    pre { background: #f3f4f6; padding: 1rem; border-radius: 0.5rem; overflow-x: auto; }
    code { font-family: monospace; }
    blockquote { border-left: 4px solid #3b82f6; margin: 1rem 0; padding: 0.5rem 1rem; background: #f8fafc; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #e5e7eb; padding: 0.5rem; text-align: left; }
    th { background: #f9fafb; font-weight: 600; }
  </style>
</head>
<body>
${html}
</body>
</html>`;
    const blob = new Blob([content], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'document.html';
    a.click();
    URL.revokeObjectURL(url);
  }, [editor]);

  const handleExportPDF = useCallback(() => {
    if (!editor) return;
    exportHtmlToPdf(editor.getHTML());
  }, [editor]);

  const handleInsertDate = useCallback(
    (date: Date) => {
      if (!editor?.container) return;
      restoreSavedSelection(false);
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      const dateEl = createInlineDateElement(date, 'medium');
      if (!dateEl) return;
      range.deleteContents();
      range.insertNode(dateEl);
      range.setStartAfter(dateEl);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      onContentMutate?.('insertDate');
      setActivePopover(null);
      savedRangeRef.current = null;
    },
    [editor, restoreSavedSelection, onContentMutate],
  );

  const handleInsertTime = useCallback(
    (val: TimePickerValue) => {
      if (!editor?.container) return;
      restoreSavedSelection(false);
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      const timeEl = createInlineTimeElement(val.hour, val.minute, val.period, val.timezone);
      range.deleteContents();
      range.insertNode(timeEl);
      range.setStartAfter(timeEl);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      onContentMutate?.('insertTime');
      setActivePopover(null);
      savedRangeRef.current = null;
    },
    [editor, restoreSavedSelection, onContentMutate],
  );

  const handleUpdateDate = useCallback(
    (newDate: Date) => {
      if (!dateCalendar) return;
      const iso = toIsoDateString(newDate);
      const el = dateCalendar.element;
      const fmt = el.getAttribute('data-format') || 'medium';
      el.setAttribute('datetime', iso);
      el.setAttribute('data-date', iso);
      el.textContent = formatDateToken(newDate, fmt);
      onContentMutate?.('updateDate');
      setDateCalendar(null);
    },
    [dateCalendar, onContentMutate],
  );

  const handleUpdateTime = useCallback(() => {
    if (!timePicker) return;
    const { hour, minute, period, timezone } = timePickerState;
    const h24 = period === 'PM' ? (hour === 12 ? 12 : hour + 12) : hour === 12 ? 0 : hour;
    const mStr = String(minute).padStart(2, '0');
    const el = timePicker.element;
    el.setAttribute('datetime', `${String(h24).padStart(2, '0')}:${mStr}`);
    el.setAttribute('data-hour', String(hour));
    el.setAttribute('data-minute', mStr);
    el.setAttribute('data-period', period);
    el.setAttribute('data-timezone', timezone);
    el.textContent = formatTimeToken(hour, minute, period, timezone);
    onContentMutate?.('updateTime');
    setTimePicker(null);
  }, [timePicker, timePickerState, onContentMutate]);

  if (!editor) return null;

  const handleBlockAction = (type: BlockType, data?: Record<string, unknown>) => {
    if (readOnly) return;
    const activeElement = document.activeElement;
    const block = activeElement?.closest('.cb-block') || getBlockFromChild(savedRangeRef.current?.commonAncestorContainer || null);
    const blockId = block?.getAttribute('data-block-id');
    const currentType = block?.getAttribute('data-block-type');
    const editable = block?.querySelector('[contenteditable="true"]');

    if (blockId && currentType === 'paragraph' && editable && !editable.textContent?.trim()) {
      editor.transformBlock(block as HTMLElement, type, data);
    } else {
      editor.insertBlock(type, data);
    }
    onContentMutate?.(`block:${type}`);
  };

  const formattingButtons: ToolbarButton[] = [
    allowsFormat('bold')
      ? { key: 'bold', icon: Bold, label: 'Bold', action: () => { toggleBold(editor.container); onContentMutate?.('bold'); }, isActive: () => formatState.bold, shortcut: 'Ctrl+B' }
      : null,
    allowsFormat('italic')
      ? { key: 'italic', icon: Italic, label: 'Italic', action: () => { toggleItalic(editor.container); onContentMutate?.('italic'); }, isActive: () => formatState.italic, shortcut: 'Ctrl+I' }
      : null,
    allowsFormat('underline')
      ? { key: 'underline', icon: Underline, label: 'Underline', action: () => { toggleUnderline(editor.container); onContentMutate?.('underline'); }, isActive: () => formatState.underline, shortcut: 'Ctrl+U' }
      : null,
    allowsFormat('code')
      ? { key: 'code', icon: Code, label: 'Inline Code', action: () => { toggleInlineCode(editor.container); onContentMutate?.('inlineCode'); }, isActive: () => formatState.code }
      : null,
  ].filter(Boolean) as ToolbarButton[];

  const richButtons: ToolbarButton[] = [
    allowsFormat('link') ? { key: 'link', icon: Link, label: 'Insert Link', action: (e: React.MouseEvent) => openPopover('link', e), shortcut: 'Ctrl+K' } : null,
    allowsFormat('highlight') ? { key: 'highlight', icon: Highlighter, label: 'Highlight', action: (e: React.MouseEvent) => openPopover('highlight', e) } : null,
    allowsFormat('textColor') ? { key: 'textColor', icon: Palette, label: 'Text Color', action: (e: React.MouseEvent) => openPopover('textColor', e) } : null,
    { key: 'textCase', icon: CaseSensitive, label: 'Text Case & Strikethrough', action: (e: React.MouseEvent) => openPopover('textCase', e) },
    { key: 'alignment', icon: AlignLeft, label: 'Text Alignment', action: (e: React.MouseEvent) => openPopover('alignment', e) },
  ].filter(Boolean) as ToolbarButton[];

  const headingButtons: ToolbarButton[] = allowsBlock('heading')
    ? [
        { key: 'h1', icon: Heading1, label: 'Heading 1', action: () => handleBlockAction('heading', { level: 1 }), shortcut: 'Ctrl+1' },
        { key: 'h2', icon: Heading2, label: 'Heading 2', action: () => handleBlockAction('heading', { level: 2 }), shortcut: 'Ctrl+2' },
        { key: 'h3', icon: Heading3, label: 'Heading 3', action: () => handleBlockAction('heading', { level: 3 }), shortcut: 'Ctrl+3' },
      ]
    : [];

  const blockButtons: ToolbarButton[] = [
    allowsBlock('bulletList') ? { key: 'ul', icon: List, label: 'Bullet List', action: () => handleBlockAction('bulletList') } : null,
    allowsBlock('numberedList') ? { key: 'ol', icon: ListOrdered, label: 'Numbered List', action: () => handleBlockAction('numberedList') } : null,
    allowsBlock('checkList') ? { key: 'cl', icon: CheckSquare, label: 'Checklist', action: () => handleBlockAction('checkList') } : null,
    allowsBlock('quote') ? { key: 'quote', icon: Quote, label: 'Quote', action: () => handleBlockAction('quote') } : null,
    allowsBlock('table') ? { key: 'table', icon: Table, label: 'Table', action: () => { editor.insertBlock('table'); onContentMutate?.('table'); } } : null,
  ].filter(Boolean) as ToolbarButton[];

  const toolbarGroups: ToolbarGroup[] = [
    {
      name: 'history',
      buttons: [
        { key: 'undo', icon: Undo, label: 'Undo', action: () => editor.undo(), shortcut: 'Ctrl+Z' },
        { key: 'redo', icon: Redo, label: 'Redo', action: () => editor.redo(), shortcut: 'Ctrl+Y' },
      ],
    },
    ...(formattingButtons.length ? [{ name: 'formatting', buttons: formattingButtons }] : []),
    ...(richButtons.length ? [{ name: 'richtext', buttons: richButtons }] : []),
    ...(headingButtons.length ? [{ name: 'headings', buttons: headingButtons }] : []),
    ...(blockButtons.length ? [{ name: 'blocks', buttons: blockButtons }] : []),
    {
      name: 'insert',
      buttons: [{ key: 'insert', icon: ChevronDown, label: 'Insert', action: (e) => openPopover('insert', e) }],
    },
    {
      name: 'utils',
      buttons: [
        { key: 'clear', icon: Eraser, label: 'Clear Formatting', action: () => { clearFormatting(editor.container); onContentMutate?.('clearFormat'); } },
        { key: 'html', icon: Download, label: 'Export HTML', action: handleExport },
        { key: 'pdf', icon: FileText, label: 'Export PDF', action: handleExportPDF },
      ],
    },
  ];

  return (
    <div
      ref={toolbarRef}
      className={`cb-toolbar ${className} ${darkMode ? 'cb-toolbar-dark cb-dark' : ''}`.trim()}
      role="toolbar"
      aria-label="Editor formatting options"
      aria-disabled={readOnly || undefined}
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
          const range = selection.getRangeAt(0);
          if (editor.container.contains(range.commonAncestorContainer)) {
            savedRangeRef.current = range.cloneRange();
          }
        }
        if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') {
          return;
        }
        if (!target.closest('.cb-popover')) {
          e.preventDefault();
        }
      }}
    >
      {toolbarGroups.map((group) => (
        <div key={group.name} className="cb-toolbar-group" role="group">
          {group.buttons.map((button) => (
            <button
              key={button.key}
              type="button"
              disabled={readOnly && (group.name !== 'utils' || button.key === 'clear')}
              className={`cb-toolbar-btn ${button.isActive?.() ? 'cb-toolbar-btn-active' : ''}`.trim()}
              onClick={button.action}
              title={`${button.label}${button.shortcut ? ` (${button.shortcut})` : ''}`}
              aria-label={button.label}
              aria-pressed={button.isActive ? button.isActive() : undefined}
            >
              <button.icon size={18} aria-hidden="true" />
            </button>
          ))}
        </div>
      ))}

      {activePopover &&
        typeof document !== 'undefined' &&
        createPortal(
        <div
          ref={popoverRef}
          className={`cb-popover ${darkMode ? 'cb-dark' : ''}`.trim()}
          style={{
            position: 'fixed',
            left: popoverPosition.x,
            top: popoverPosition.y,
            zIndex: 10001,
          }}
        >
          {activePopover === 'link' && (
            <LinkPopover
              url={linkUrl}
              onChangeUrl={setLinkUrl}
              onSubmit={handleInsertLink}
              onClose={handleClosePopover}
            />
          )}
          {activePopover === 'highlight' && (
            <ColorPalette
              title="Highlight Color"
              mode="highlight"
              onSelect={handleHighlight}
              onClose={handleClosePopover}
            />
          )}
          {activePopover === 'textColor' && (
            <ColorPalette
              title="Text Color"
              mode="text"
              onSelect={handleTextColor}
              onClose={handleClosePopover}
            />
          )}
          {activePopover === 'date' && (
            <div className="cb-popover-content cb-date-popover">
              <div className="cb-popover-header">
                <span className="cb-popover-title">Insert Date</span>
                <button type="button" className="cb-popover-close" onClick={handleClosePopover} aria-label="Close date popover">
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
              <div className="cb-popover-body">
                <div className="cb-date-quick-options">
                  <button type="button" className="cb-date-option-btn" onClick={() => handleInsertDate(getToday())}>
                    Today
                  </button>
                  <button
                    type="button"
                    className="cb-date-option-btn"
                    onClick={() => handleInsertDate(getTomorrow())}
                  >
                    Tomorrow
                  </button>
                  <button
                    type="button"
                    className="cb-date-option-btn"
                    onClick={() => handleInsertDate(getYesterday())}
                  >
                    Yesterday
                  </button>
                </div>
              </div>
            </div>
          )}
          {activePopover === 'time' && (
            <div className="cb-popover-content cb-time-popover">
              <div className="cb-popover-header">
                <span className="cb-popover-title">Set Time</span>
                <button type="button" className="cb-popover-close" onClick={handleClosePopover} aria-label="Close time popover">
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
              <div className="cb-popover-body">
                <TimePickerForm
                  value={timePickerState}
                  onChange={setTimePickerState}
                  onSubmit={() => handleInsertTime(timePickerState)}
                  submitLabel="Insert time"
                />
              </div>
            </div>
          )}
          {activePopover === 'textCase' && (
            <TextCaseMenu
              onSelectCase={handleTextCase}
              onToggleStrikethrough={() => {
                restoreSavedSelection(true);
                toggleStrikethrough(editor.container);
                onContentMutate?.('strikethrough');
                setActivePopover(null);
              }}
              onClose={handleClosePopover}
            />
          )}
          {activePopover === 'alignment' && (
            <AlignmentMenu onSelect={handleAlign} onClose={handleClosePopover} />
          )}
          {activePopover === 'insert' && (
            <div className="cb-popover-content cb-insert-popover">
              <div className="cb-popover-header">
                <span className="cb-popover-title">Insert</span>
                <button type="button" className="cb-popover-close" onClick={handleClosePopover} aria-label="Close insert menu">
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
              <div className="cb-popover-body">
                <div className="cb-insert-grid">
                  {allowsBlock('date') && (
                    <button
                      type="button"
                      className="cb-insert-item"
                      onClick={() => openPopover('date', undefined, true)}
                      title="Insert Date"
                    >
                      <Calendar size={20} aria-hidden="true" />
                      <span>Date</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="cb-insert-item"
                    onClick={() => openPopover('time', undefined, true)}
                    title="Insert Time"
                  >
                    <Clock size={20} aria-hidden="true" />
                    <span>Time</span>
                  </button>
                  {allowsBlock('accordion') && (
                    <button type="button" className="cb-insert-item" onClick={() => { handleBlockAction('accordion'); setActivePopover(null); }} title="Insert Accordion">
                      <ChevronDown size={20} aria-hidden="true" />
                      <span>Accordion</span>
                    </button>
                  )}
                  {allowsBlock('callout') && (
                    <button type="button" className="cb-insert-item" onClick={() => { handleBlockAction('callout'); setActivePopover(null); }} title="Insert Callout">
                      <AlertCircle size={20} aria-hidden="true" />
                      <span>Callout</span>
                    </button>
                  )}
                  {allowsBlock('image') && (
                    <button type="button" className="cb-insert-item" onClick={() => { editor.insertBlock('image'); onContentMutate?.('image'); setActivePopover(null); }} title="Insert Image">
                      <Image size={20} aria-hidden="true" />
                      <span>Image</span>
                    </button>
                  )}
                  {allowsBlock('video') && (
                    <button type="button" className="cb-insert-item" onClick={() => { editor.insertBlock('video'); onContentMutate?.('video'); setActivePopover(null); }} title="Insert Video">
                      <Video size={20} aria-hidden="true" />
                      <span>Video</span>
                    </button>
                  )}
                  {allowsBlock('code') && (
                    <button type="button" className="cb-insert-item" onClick={() => { handleBlockAction('code'); setActivePopover(null); }} title="Insert Code Block">
                      <FileCode size={20} aria-hidden="true" />
                      <span>Code</span>
                    </button>
                  )}
                  {allowsBlock('divider') && (
                    <button type="button" className="cb-insert-item" onClick={() => { editor.insertBlock('divider'); onContentMutate?.('divider'); setActivePopover(null); }} title="Insert Divider">
                      <Minus size={20} aria-hidden="true" />
                      <span>Divider</span>
                    </button>
                  )}
                  {allowsBlock('excalidraw') && (
                    <button type="button" className="cb-insert-item" onClick={() => { editor.insertBlock('excalidraw'); onContentMutate?.('excalidraw'); setActivePopover(null); }} title="Insert Excalidraw">
                      <PenTool size={20} aria-hidden="true" />
                      <span>Excalidraw</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>,
        document.body,
      )}

      {/* Link Hover Tooltip — uses `.cb-link-tooltip` (fixes collision with `.cb-link-preview` block!) */}
      {linkTooltip &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={linkTooltipRef}
            className={`cb-link-tooltip ${darkMode ? 'cb-dark' : ''}`.trim()}
            style={{
              position: 'absolute',
              left: linkTooltip.position.x,
              top: linkTooltip.position.y,
              zIndex: 10000,
            }}
            onMouseEnter={() => {
              if (linkCloseTimeoutRef.current) {
                window.clearTimeout(linkCloseTimeoutRef.current);
                linkCloseTimeoutRef.current = null;
              }
            }}
            onMouseLeave={() => {
              linkCloseTimeoutRef.current = window.setTimeout(() => setLinkTooltip(null), 200);
            }}
          >
            <div className="cb-link-tooltip-content">
              <a
                href={sanitizeUrl(linkTooltip.url, 'link') ?? '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="cb-link-tooltip-url"
                title={linkTooltip.url}
              >
                {linkTooltip.url}
              </a>
              <div className="cb-link-tooltip-divider" />
              <div className="cb-link-tooltip-actions">
                <button type="button" className="cb-link-tooltip-btn" onClick={handleEditLink} title="Edit link" aria-label="Edit link">
                  <Edit3 size={16} aria-hidden="true" />
                </button>
                <button type="button" className="cb-link-tooltip-btn cb-link-tooltip-btn-danger" onClick={handleRemoveLink} title="Remove link" aria-label="Remove link">
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Date Calendar Hover Portal */}
      {dateCalendar &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={dateCalendarRef}
            className={`cb-date-calendar ${darkMode ? 'cb-dark' : ''}`.trim()}
            style={{
              position: 'absolute',
              left: dateCalendar.position.x,
              top: dateCalendar.position.y,
              zIndex: 10000,
            }}
            onMouseEnter={() => {
              if (dateCloseTimeoutRef.current) {
                window.clearTimeout(dateCloseTimeoutRef.current);
                dateCloseTimeoutRef.current = null;
              }
            }}
            onMouseLeave={() => {
              dateCloseTimeoutRef.current = window.setTimeout(() => setDateCalendar(null), 200);
            }}
          >
            <div className="cb-calendar-content">
              <div className="cb-calendar-header">
                <button
                  type="button"
                  className="cb-calendar-nav-btn"
                  aria-label="Previous month"
                  onClick={() => {
                    const next = new Date(dateCalendar.date);
                    next.setMonth(next.getMonth() - 1);
                    setDateCalendar({ ...dateCalendar, date: next });
                  }}
                >
                  ‹
                </button>
                <div className="cb-calendar-month-year">
                  <span className="cb-calendar-month">
                    {dateCalendar.date.toLocaleDateString('en-US', { month: 'long' })}
                  </span>
                  <select
                    className="cb-calendar-year-select"
                    aria-label="Year"
                    value={dateCalendar.date.getFullYear()}
                    onChange={(e) => {
                      const next = new Date(dateCalendar.date);
                      next.setFullYear(parseInt(e.target.value, 10));
                      setDateCalendar({ ...dateCalendar, date: next });
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {yearOptions}
                  </select>
                </div>
                <button
                  type="button"
                  className="cb-calendar-nav-btn"
                  aria-label="Next month"
                  onClick={() => {
                    const next = new Date(dateCalendar.date);
                    next.setMonth(next.getMonth() + 1);
                    setDateCalendar({ ...dateCalendar, date: next });
                  }}
                >
                  ›
                </button>
              </div>
              <div className="cb-calendar-grid">
                <div className="cb-calendar-weekdays">
                  {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, i) => (
                    <div key={i} className="cb-calendar-weekday">{day}</div>
                  ))}
                </div>
                <div className="cb-calendar-days">
                  {(() => {
                    const year = dateCalendar.date.getFullYear();
                    const month = dateCalendar.date.getMonth();
                    const firstDay = new Date(year, month, 1);
                    const lastDay = new Date(year, month + 1, 0);
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    const selectedDay = new Date(dateCalendar.date).setHours(0, 0, 0, 0);
                    const cells: JSX.Element[] = [];
                    for (let i = 0; i < firstDay.getDay(); i++) {
                      cells.push(<div key={`e-${i}`} className="cb-calendar-day-empty" />);
                    }
                    for (let day = 1; day <= lastDay.getDate(); day++) {
                      const d = new Date(year, month, day);
                      const isToday = d.getTime() === today.getTime();
                      const isSelected = d.getTime() === selectedDay;
                      cells.push(
                        <button
                          key={day}
                          type="button"
                          className={`cb-calendar-day ${isToday ? 'cb-calendar-day-today' : ''} ${isSelected ? 'cb-calendar-day-selected' : ''}`.trim()}
                          onClick={() => handleUpdateDate(d)}
                        >
                          {day}
                        </button>,
                      );
                    }
                    return cells;
                  })()}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Time Picker Hover Portal (reuses shared TimePickerForm) */}
      {timePicker &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={timePickerRef}
            className={`cb-time-picker-hover ${darkMode ? 'cb-dark' : ''}`.trim()}
            style={{
              position: 'absolute',
              left: timePicker.position.x,
              top: timePicker.position.y,
              zIndex: 10000,
            }}
            onMouseEnter={() => {
              if (timeCloseTimeoutRef.current) {
                window.clearTimeout(timeCloseTimeoutRef.current);
                timeCloseTimeoutRef.current = null;
              }
            }}
            onMouseLeave={() => {
              timeCloseTimeoutRef.current = window.setTimeout(() => setTimePicker(null), 200);
            }}
          >
            <div className="cb-time-picker-hover-content">
              <div className="cb-time-hover-header">Edit Time</div>
              <TimePickerForm
                value={timePickerState}
                onChange={setTimePickerState}
                onSubmit={handleUpdateTime}
                submitLabel="Update time"
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
