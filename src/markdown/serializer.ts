import { getBlockPlainText } from '../core/model/metrics';
import type { AuthorlyDocument, BlockNode, InlineNode, Mark } from '../core/model/types';
import { getCodeLanguageSpec } from '../syntax/languages';
import { serializeFrontmatter } from './frontmatter';

function applyMarksMd(text: string, marks?: Mark[]): string {
  if (!marks || marks.length === 0) return text;
  let out = text;
  for (const mark of marks) {
    switch (mark.type) {
      case 'code':
        out = out.includes('`') ? `\`\` ${out} \`\`` : `\`${out}\``;
        break;
      case 'bold':
        out = `**${out}**`;
        break;
      case 'italic':
        out = `*${out}*`;
        break;
      case 'strikethrough':
        out = `~~${out}~~`;
        break;
      case 'underline':
        out = `<u>${out}</u>`;
        break;
      case 'sup':
        out = `<sup>${out}</sup>`;
        break;
      case 'sub':
        out = `<sub>${out}</sub>`;
        break;
      case 'highlight':
        out = `==${out}==`;
        break;
      case 'link': {
        const title = mark.attrs.title ? ` "${mark.attrs.title.replace(/"/g, '\\"')}"` : '';
        out = `[${out}](${mark.attrs.href}${title})`;
        break;
      }
      default:
        break;
    }
  }
  return out;
}

export function serializeInlineToMarkdown(nodes?: InlineNode[]): string {
  if (!nodes || nodes.length === 0) return '';
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return applyMarksMd(node.text, node.marks);
        case 'hardBreak':
          return '  \n';
        case 'inlineMath':
          return `$${node.attrs.latex}$`;
        case 'footnoteRef':
          return `[^${node.attrs.id}]`;
        case 'hashtag':
          return `#${node.attrs.tag}`;
        case 'mention':
          return node.attrs.href ? `[@${node.attrs.label}](${node.attrs.href})` : `@${node.attrs.label}`;
        case 'emoji':
          return node.attrs.char;
        case 'date':
          return `<time data-authorly-date="${node.attrs.iso}" data-authorly-format="${node.attrs.format}">${node.attrs.iso}</time>`;
        case 'time':
          return `<time data-authorly-time="true" data-authorly-hour="${node.attrs.hour}" data-authorly-minute="${node.attrs.minute}" data-authorly-period="${node.attrs.period}" data-authorly-timezone="${node.attrs.timezone}">${node.attrs.hour}:${String(node.attrs.minute).padStart(2, '0')} ${node.attrs.period} ${node.attrs.timezone}</time>`;
      }
    })
    .join('');
}

function serializeBlockMd(block: BlockNode, indent = ''): string {
  const renderChildren = (children?: BlockNode[], prefix = '') =>
    (children ?? []).map((c) => serializeBlockMd(c, prefix)).filter(Boolean).join('\n\n');

  switch (block.type) {
    case 'paragraph':
      return `${indent}${serializeInlineToMarkdown(block.content)}`;

    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(block.attrs.level) || 2));
      return `${indent}${'#'.repeat(level)} ${serializeInlineToMarkdown(block.content)}`;
    }

    case 'toggleHeading': {
      const level = Math.min(6, Math.max(1, Number(block.attrs.level) || 2));
      const title = String(block.attrs.title ?? '');
      const open = block.attrs.open ? ' open' : '';
      return `${indent}<details data-authorly-block="toggleHeading" data-authorly-level="${level}"${open}>\n${indent}<summary>${title}</summary>\n\n${renderChildren(block.children, indent)}\n\n${indent}</details>`;
    }

    case 'quote': {
      const body = renderChildren(block.children, '');
      const quoted = body
        .split('\n')
        .map((line) => `${indent}> ${line}`)
        .join('\n');
      const cite = typeof block.attrs.citation === 'string' && block.attrs.citation.trim()
        ? `\n${indent}> — ${block.attrs.citation.trim()}`
        : '';
      return `${quoted}${cite}`;
    }

    case 'list': {
      const listType = block.attrs.listType === 'ordered' ? 'ordered' : block.attrs.listType === 'check' ? 'check' : 'bullet';
      const start = listType === 'ordered' && typeof block.attrs.start === 'number' ? block.attrs.start : 1;
      return (block.children ?? [])
        .map((item, idx) => {
          const marker =
            listType === 'ordered'
              ? `${start + idx}. `
              : listType === 'check'
                ? `- [${item.attrs.checked ? 'x' : ' '}] `
                : '- ';
          const subIndent = `${indent}${' '.repeat(listType === 'ordered' ? 3 : 2)}`;
          const childBlocks = item.children ?? [];
          if (childBlocks.length === 0) return `${indent}${marker}`;
          const first = serializeBlockMd(childBlocks[0], '');
          const rest = childBlocks
            .slice(1)
            .map((c) => serializeBlockMd(c, subIndent))
            .join('\n');
          return rest ? `${indent}${marker}${first}\n${rest}` : `${indent}${marker}${first}`;
        })
        .join('\n');
    }

    case 'code': {
      const spec = getCodeLanguageSpec(typeof block.attrs.language === 'string' ? block.attrs.language : 'plaintext');
      const code = typeof block.attrs.code === 'string' ? block.attrs.code : '';
      const metaParts: string[] = [];
      if (typeof block.attrs.filename === 'string' && block.attrs.filename.trim()) {
        metaParts.push(`title="${block.attrs.filename.trim()}"`);
      }
      if (typeof block.attrs.highlightLines === 'string' && block.attrs.highlightLines.trim()) {
        metaParts.push(`{${block.attrs.highlightLines.trim().replace(/[{}]/g, '')}}`);
      }
      if (block.attrs.lineNumbers) metaParts.push('lineNumbers');
      if (block.attrs.wrapLines) metaParts.push('wrap');
      if (block.attrs.diff) metaParts.push('diff');
      const fence = code.includes('```') ? '````' : '```';
      const header = `${spec.id === 'plaintext' ? '' : spec.id}${metaParts.length > 0 ? ` ${metaParts.join(' ')}` : ''}`;
      return `${indent}${fence}${header}\n${code}\n${indent}${fence}`;
    }

    case 'callout': {
      const type = String(block.attrs.calloutType ?? 'info').toUpperCase();
      const title = typeof block.attrs.title === 'string' && block.attrs.title.trim() ? ` ${block.attrs.title.trim()}` : '';
      const body = renderChildren(block.children, '');
      return [`${indent}> [!${type}]${title}`, ...body.split('\n').map((l) => `${indent}> ${l}`)].join('\n');
    }

    case 'accordion': {
      const title = String(block.attrs.title ?? 'Accordion');
      const open = block.attrs.open ? ' open' : '';
      return `${indent}<details data-authorly-block="accordion"${open}>\n${indent}<summary>${title}</summary>\n\n${renderChildren(block.children, indent)}\n\n${indent}</details>`;
    }

    case 'table': {
      const rows = block.children ?? [];
      if (rows.length === 0) return '';
      const toRow = (r: BlockNode) =>
        `| ${(r.children ?? []).map((c) => getBlockPlainText(c).replace(/\n+/g, ' ').replace(/\|/g, '\\|')).join(' | ')} |`;
      const header = toRow(rows[0]);
      const sep = `| ${(rows[0].children ?? []).map((c) => {
        const align = c.attrs.align;
        if (align === 'center') return ':---:';
        if (align === 'right') return '---:';
        if (align === 'left') return ':---';
        return '---';
      }).join(' | ')} |`;
      const body = rows.slice(1).map(toRow).join('\n');
      return body ? `${header}\n${sep}\n${body}` : `${header}\n${sep}`;
    }

    case 'columns': {
      const count = Number(block.attrs.count) || 2;
      const inner = (block.children ?? [])
        .map((col) => `<div data-authorly-block="column">\n\n${renderChildren(col.children, '')}\n\n</div>`)
        .join('\n\n');
      return `<div data-authorly-block="columns" data-authorly-columns="${count}">\n\n${inner}\n\n</div>`;
    }

    case 'divider':
      return `${indent}---`;

    case 'image': {
      const src = String(block.attrs.src ?? '');
      if (!src) return '';
      const alt = String(block.attrs.alt ?? '');
      const title = typeof block.attrs.caption === 'string' && block.attrs.caption.trim()
        ? ` "${block.attrs.caption.trim().replace(/"/g, '\\"')}"`
        : '';
      return `${indent}![${alt}](${src}${title})`;
    }

    case 'video': {
      const src = String(block.attrs.src ?? '');
      if (!src) return '';
      return `${indent}<figure data-authorly-block="video" data-authorly-url="${src}"></figure>`;
    }

    case 'linkPreview': {
      const url = String(block.attrs.url ?? '');
      if (!url) return '';
      return `${indent}[${String(block.attrs.title ?? url)}](${url})`;
    }

    case 'excalidraw': {
      const src = String(block.attrs.imageUrl ?? block.attrs.imageDataUrl ?? '');
      const scene = String(block.attrs.sceneUrl ?? '');
      return `${indent}<figure data-authorly-block="excalidraw"${scene ? ` data-authorly-excalidraw-scene-url="${scene}"` : ''}>${src ? `<img src="${src}" alt="Excalidraw diagram">` : ''}</figure>`;
    }

    case 'math':
      return `${indent}$$\n${String(block.attrs.latex ?? '')}\n${indent}$$`;

    case 'mermaid':
      return `${indent}\`\`\`mermaid\n${String(block.attrs.code ?? '')}\n${indent}\`\`\``;

    default:
      return `${indent}${serializeInlineToMarkdown(block.content)}`;
  }
}

export function serializeDocumentToMarkdown(
  doc: AuthorlyDocument,
  options?: { includeFrontmatter?: boolean }
): string {
  const fm = options?.includeFrontmatter !== false ? serializeFrontmatter(doc.meta) : '';
  const body = doc.blocks.map((b) => serializeBlockMd(b)).filter(Boolean).join('\n\n');
  const footnotes = doc.footnotes
    ? '\n\n' +
      Object.entries(doc.footnotes)
        .map(([k, blocks]) => `[^${k}]: ${blocks.map((b) => serializeBlockMd(b)).join(' ')}`)
        .join('\n')
    : '';
  return `${fm}${body}${footnotes}`.trimEnd();
}
