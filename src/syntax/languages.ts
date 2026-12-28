export interface CodeLanguageSpec {
  id: string;
  label: string;
  prism: string;
  aliases: string[];
}

/**
 * Single canonical language catalog across Editor, Code Block selector, Markdown codec, and Renderer.
 * Fixes the v1 bug where `tsx`, `ts`, `js`, `py`, etc. silently reset to `plaintext`.
 */
export const CODE_LANGUAGES: CodeLanguageSpec[] = [
  { id: 'plaintext', label: 'Plain Text', prism: 'text', aliases: ['text', 'txt', 'plain', 'none'] },
  { id: 'typescript', label: 'TypeScript', prism: 'typescript', aliases: ['ts', 'mts', 'cts'] },
  { id: 'tsx', label: 'TSX', prism: 'tsx', aliases: ['typescriptreact', 'ts-react'] },
  { id: 'javascript', label: 'JavaScript', prism: 'javascript', aliases: ['js', 'mjs', 'cjs', 'node'] },
  { id: 'jsx', label: 'JSX', prism: 'jsx', aliases: ['javascriptreact', 'js-react'] },
  { id: 'html', label: 'HTML', prism: 'markup', aliases: ['htm', 'markup', 'xhtml'] },
  { id: 'xml', label: 'XML', prism: 'markup', aliases: ['svg'] },
  { id: 'css', label: 'CSS', prism: 'css', aliases: ['stylesheet'] },
  { id: 'scss', label: 'SCSS', prism: 'scss', aliases: ['sass'] },
  { id: 'json', label: 'JSON', prism: 'json', aliases: ['jsonc', 'json5'] },
  { id: 'yaml', label: 'YAML', prism: 'yaml', aliases: ['yml'] },
  { id: 'toml', label: 'TOML', prism: 'toml', aliases: [] },
  { id: 'markdown', label: 'Markdown', prism: 'markdown', aliases: ['md', 'mdx'] },
  { id: 'bash', label: 'Bash / Shell', prism: 'bash', aliases: ['sh', 'shell', 'zsh', 'console', 'terminal'] },
  { id: 'powershell', label: 'PowerShell', prism: 'powershell', aliases: ['ps1', 'pwsh', 'ps'] },
  { id: 'python', label: 'Python', prism: 'python', aliases: ['py', 'python3'] },
  { id: 'rust', label: 'Rust', prism: 'rust', aliases: ['rs'] },
  { id: 'go', label: 'Go', prism: 'go', aliases: ['golang'] },
  { id: 'java', label: 'Java', prism: 'java', aliases: [] },
  { id: 'kotlin', label: 'Kotlin', prism: 'kotlin', aliases: ['kt', 'kts'] },
  { id: 'swift', label: 'Swift', prism: 'swift', aliases: [] },
  { id: 'c', label: 'C', prism: 'c', aliases: ['h'] },
  { id: 'cpp', label: 'C++', prism: 'cpp', aliases: ['c++', 'cc', 'cxx', 'hpp'] },
  { id: 'csharp', label: 'C#', prism: 'csharp', aliases: ['cs', 'c#', 'dotnet'] },
  { id: 'php', label: 'PHP', prism: 'php', aliases: [] },
  { id: 'ruby', label: 'Ruby', prism: 'ruby', aliases: ['rb'] },
  { id: 'sql', label: 'SQL', prism: 'sql', aliases: ['postgres', 'postgresql', 'mysql', 'sqlite'] },
  { id: 'graphql', label: 'GraphQL', prism: 'graphql', aliases: ['gql'] },
  { id: 'prisma', label: 'Prisma', prism: 'prisma', aliases: [] },
  { id: 'dockerfile', label: 'Dockerfile', prism: 'docker', aliases: ['docker'] },
  { id: 'diff', label: 'Diff', prism: 'diff', aliases: ['patch'] },
  { id: 'lua', label: 'Lua', prism: 'lua', aliases: [] },
  { id: 'r', label: 'R', prism: 'r', aliases: ['rlang'] },
  { id: 'dart', label: 'Dart', prism: 'dart', aliases: [] },
  { id: 'elixir', label: 'Elixir', prism: 'elixir', aliases: ['ex', 'exs'] },
  { id: 'scala', label: 'Scala', prism: 'scala', aliases: [] },
  { id: 'regex', label: 'Regex', prism: 'regex', aliases: ['regexp'] },
  { id: 'ini', label: 'INI / Env', prism: 'ini', aliases: ['env', 'dotenv', 'cfg'] },
  { id: 'makefile', label: 'Makefile', prism: 'makefile', aliases: ['make', 'mk'] },
  { id: 'http', label: 'HTTP', prism: 'http', aliases: [] },
];

const ALIAS_MAP = new Map<string, CodeLanguageSpec>();
for (const spec of CODE_LANGUAGES) {
  ALIAS_MAP.set(spec.id, spec);
  for (const alias of spec.aliases) {
    ALIAS_MAP.set(alias.toLowerCase(), spec);
  }
}

export function normalizeCodeLanguage(raw?: string | null): string {
  if (!raw) return 'plaintext';
  const cleaned = raw.trim().toLowerCase().replace(/^language-/, '');
  const spec = ALIAS_MAP.get(cleaned);
  return spec ? spec.id : 'plaintext';
}

export function getCodeLanguageSpec(raw?: string | null): CodeLanguageSpec {
  const id = normalizeCodeLanguage(raw);
  return ALIAS_MAP.get(id) ?? CODE_LANGUAGES[0];
}

export function getCodeLanguageLabel(raw?: string | null): string {
  return getCodeLanguageSpec(raw).label;
}
