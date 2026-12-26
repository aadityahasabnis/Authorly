import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { exportHtmlToPdf } from '../serialization/pdf-export';

describe('Phase 2.2.1 PDF Export Service (exportHtmlToPdf)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.querySelectorAll('iframe').forEach((el) => el.remove());
  });

  it('sanitizes HTML, configures sandboxed iframe, prints, and cleans up', () => {
    const printMock = vi.fn();
    const focusMock = vi.fn();
    const writeMock = vi.fn();
    const openMock = vi.fn();
    const closeMock = vi.fn();

    const origCreateElement = document.createElement.bind(document);
    let createdIframe: HTMLIFrameElement | null = null;
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName.toLowerCase() === 'iframe') {
        createdIframe = el as HTMLIFrameElement;
        Object.defineProperty(el, 'contentWindow', {
          value: {
            focus: focusMock,
            print: printMock,
            document: {
              open: openMock,
              write: writeMock,
              close: closeMock,
            },
          },
          configurable: true,
        });
      }
      return el;
    });

    exportHtmlToPdf('<p>Hello</p><script>alert(1)</script>');

    expect(createdIframe).not.toBeNull();
    expect(createdIframe!.getAttribute('sandbox')).toBe('allow-modals allow-same-origin');
    expect(document.body.contains(createdIframe)).toBe(true);

    const writtenHtml = String(writeMock.mock.calls[0][0]);
    expect(writtenHtml).toContain('<p>Hello</p>');
    expect(writtenHtml).not.toContain('<script>');
    expect(writtenHtml).toContain('size: A4');

    expect(focusMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(250);
    expect(printMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1000);
    expect(document.body.contains(createdIframe)).toBe(false);
  });

  it('removes iframe even if print() throws an exception', () => {
    const origCreateElement = document.createElement.bind(document);
    let createdIframe: HTMLIFrameElement | null = null;
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName.toLowerCase() === 'iframe') {
        createdIframe = el as HTMLIFrameElement;
        Object.defineProperty(el, 'contentWindow', {
          value: {
            focus: vi.fn(),
            print: () => {
              throw new Error('Print failed');
            },
            document: {
              open: vi.fn(),
              write: vi.fn(),
              close: vi.fn(),
            },
          },
          configurable: true,
        });
      }
      return el;
    });

    exportHtmlToPdf('<p>Test</p>');
    expect(() => vi.advanceTimersByTime(250)).toThrow('Print failed');
    vi.advanceTimersByTime(1000);
    expect(document.body.contains(createdIframe)).toBe(false);
  });
});
