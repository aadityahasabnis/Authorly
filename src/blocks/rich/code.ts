/**
 * Code Block (Pre/Code for multi-line code) (Canonical: `src/blocks/rich/code.ts`)
 * Pure DOM creation with exported delegated event helpers (survives undo/redo!).
 */

import type { BlockDefinition, CodeData } from '../../core/types';
import { generateId } from '../../utils/helpers';

export const LANGUAGES = [
  { value: 'plaintext', label: 'Plain Text' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'java', label: 'Java' },
  { value: 'csharp', label: 'C#' },
  { value: 'cpp', label: 'C++' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
  { value: 'php', label: 'PHP' },
  { value: 'ruby', label: 'Ruby' },
  { value: 'swift', label: 'Swift' },
  { value: 'kotlin', label: 'Kotlin' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'scss', label: 'SCSS' },
  { value: 'json', label: 'JSON' },
  { value: 'yaml', label: 'YAML' },
  { value: 'xml', label: 'XML' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'sql', label: 'SQL' },
  { value: 'bash', label: 'Bash' },
  { value: 'shell', label: 'Shell' },
  { value: 'dockerfile', label: 'Dockerfile' },
] as const;

const VALID_LANGUAGE_SET = new Set<string>(LANGUAGES.map((l) => l.value));
const copyTimers = new WeakMap<HTMLButtonElement, ReturnType<typeof setTimeout>>();

export function normalizeCodeLanguage(raw?: string | null): string {
  const key = (raw || '').trim().toLowerCase();
  if (VALID_LANGUAGE_SET.has(key)) return key;
  return 'plaintext';
}

/**
 * Delegated click handler for `.cb-code-wrapper` (copy button + wrapper focus).
 */
export function handleCodeDelegatedClick(e: MouseEvent): boolean {
  const target = e.target as HTMLElement | null;
  if (!target) return false;

  const copyBtn = target.closest('.cb-code-copy') as HTMLButtonElement | null;
  if (copyBtn) {
    const wrapper = copyBtn.closest('.cb-code-wrapper');
    const code = wrapper?.querySelector('code');
    const textEl = copyBtn.querySelector('.cb-copy-text') || copyBtn;
    const prevTimer = copyTimers.get(copyBtn);
    if (prevTimer) clearTimeout(prevTimer);

    const showFeedback = (label: string) => {
      textEl.textContent = label;
      const timer = setTimeout(() => {
        textEl.textContent = 'Copy';
        copyTimers.delete(copyBtn);
      }, 2000);
      copyTimers.set(copyBtn, timer);
    };

    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      showFeedback('Failed');
      return true;
    }

    navigator.clipboard.writeText(code?.textContent || '').then(
      () => showFeedback('Copied!'),
      () => showFeedback('Failed'),
    );
    return true;
  }

  if (target.closest('.cb-code-toolbar') || target.closest('.cb-code')) {
    return false;
  }

  const wrapper = target.closest('.cb-code-wrapper');
  if (wrapper) {
    const code = wrapper.querySelector('code') as HTMLElement | null;
    if (code) {
      code.focus();
      const selection = window.getSelection();
      if (selection) {
        const range = document.createRange();
        if (code.textContent) {
          range.selectNodeContents(code);
          range.collapse(false);
        } else {
          range.setStart(code, 0);
          range.collapse(true);
        }
        selection.removeAllRanges();
        selection.addRange(range);
      }
      return true;
    }
  }
  return false;
}

/**
 * Delegated change handler for `.cb-code-language` dropdowns.
 */
export function handleCodeDelegatedChange(e: Event): boolean {
  const target = e.target as HTMLElement | null;
  if (!(target instanceof HTMLSelectElement) || !target.classList.contains('cb-code-language')) {
    return false;
  }
  const wrapper = target.closest('.cb-code-wrapper') as HTMLElement | null;
  if (!wrapper) return false;

  setLanguage(wrapper, normalizeCodeLanguage(target.value));
  return true;
}

export const codeBlock: BlockDefinition<CodeData> = {
  name: 'code',
  tag: 'pre',
  editable: true,
  allowedChildren: ['text'],
  className: 'cb-code-block',
  icon: 'code',
  label: 'Code Block',
  shortcut: 'Ctrl+Shift+C',

  create(data?: Partial<CodeData>): HTMLElement {
    const lang = normalizeCodeLanguage(data?.language);

    const wrapper = document.createElement('div');
    wrapper.className = 'cb-code-wrapper';
    wrapper.setAttribute('data-block-id', data?.id || generateId());
    wrapper.setAttribute('data-block-type', 'code');
    wrapper.setAttribute('data-language', lang);

    const toolbar = document.createElement('div');
    toolbar.className = 'cb-code-toolbar';

    const leftSection = document.createElement('div');
    leftSection.className = 'cb-code-toolbar-left';

    const dots = document.createElement('div');
    dots.className = 'cb-code-dots';
    dots.setAttribute('aria-hidden', 'true');
    dots.innerHTML =
      '<span class="cb-code-dot cb-code-dot-red"></span>' +
      '<span class="cb-code-dot cb-code-dot-yellow"></span>' +
      '<span class="cb-code-dot cb-code-dot-green"></span>';

    const langSelect = document.createElement('select');
    langSelect.className = 'cb-code-language';
    langSelect.setAttribute('aria-label', 'Code language');
    LANGUAGES.forEach((l) => {
      const option = document.createElement('option');
      option.value = l.value;
      option.textContent = l.label;
      if (lang === l.value) option.selected = true;
      langSelect.appendChild(option);
    });

    leftSection.appendChild(dots);
    leftSection.appendChild(langSelect);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'cb-code-copy';
    copyBtn.setAttribute('aria-label', 'Copy code');
    const copyText = document.createElement('span');
    copyText.className = 'cb-copy-text';
    copyText.textContent = 'Copy';
    copyBtn.appendChild(copyText);

    toolbar.appendChild(leftSection);
    toolbar.appendChild(copyBtn);

    const pre = document.createElement('pre');
    pre.className = 'cb-code-block';

    const code = document.createElement('code');
    code.className = `cb-code language-${lang}`;
    code.setAttribute('contenteditable', 'true');
    code.setAttribute('spellcheck', 'false');
    code.setAttribute('data-placeholder', 'Write your code here...');
    if (data?.content) {
      code.textContent = data.content;
    }

    pre.appendChild(code);
    wrapper.appendChild(toolbar);
    wrapper.appendChild(pre);

    return wrapper;
  },

  getData(element: HTMLElement): CodeData {
    const code = element.querySelector('code');
    const langSelect = element.querySelector('.cb-code-language') as HTMLSelectElement | null;
    const rawLang = langSelect?.value || element.getAttribute('data-language') || 'plaintext';

    return {
      id: element.getAttribute('data-block-id') || generateId(),
      type: 'code',
      content: code?.textContent || '',
      language: normalizeCodeLanguage(rawLang),
    };
  },

  update(element: HTMLElement, data: Partial<CodeData>): void {
    if (data.content !== undefined) {
      const code = element.querySelector('code');
      if (code) code.textContent = data.content;
    }
    if (data.language !== undefined) {
      setLanguage(element, normalizeCodeLanguage(data.language));
    }
  },
};

export function setLanguage(codeWrapper: HTMLElement, language: string): void {
  const safeLang = normalizeCodeLanguage(language);
  const code = codeWrapper.querySelector('code');
  const langSelect = codeWrapper.querySelector('.cb-code-language') as HTMLSelectElement | null;
  if (code) code.className = `cb-code language-${safeLang}`;
  if (langSelect) langSelect.value = safeLang;
  codeWrapper.setAttribute('data-language', safeLang);
}

export function getCode(codeWrapper: HTMLElement): string {
  return codeWrapper.querySelector('code')?.textContent || '';
}
