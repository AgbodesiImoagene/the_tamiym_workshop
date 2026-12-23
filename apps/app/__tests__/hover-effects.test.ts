import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

// TTW-382: every hand-styled link or button must react on hover.
const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.next', '__tests__']);
// Elements that are not controls of their own (justified here, not skipped silently).
const ALLOWLIST: string[] = [
  // Wrapper only: the label inside carries the hover style (customer-dashboard-shell.tsx).
  'components/customer-dashboard-shell.tsx <button> w-full text-left',
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP_DIRS.has(name)) return [];
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return full.endsWith('.tsx') ? [full] : [];
  });
}

function withoutHover(): string[] {
  const found: string[] = [];
  const tag = /<(Link|a|button)\b([^<>]*?(?:\{[^{}]*\}[^<>]*?)*)>/gs;
  for (const file of sourceFiles(ROOT)) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(tag)) {
      const attrs = match[2];
      if (!attrs.includes('className') && !attrs.includes('asChild')) continue;
      if (/hover:|group-hover|\[a\]:hover/.test(attrs)) continue;
      const line = source.slice(0, match.index).split('\n').length;
      const label =
        `${path.relative(ROOT, file)} <${match[1]}> ${attrs.match(/className="([^"]*)"/)?.[1] ?? ''}`.trim();
      found.push(ALLOWLIST.includes(label) ? '' : `${label} (line ${line})`);
    }
  }
  return found.filter(Boolean);
}

describe('hover effects on links and buttons', () => {
  it('leaves no hand-styled link or button without a hover style', () => {
    expect(withoutHover()).toEqual([]);
  });

  // Text links (no background, no border) also show a line under them on hover.
  it('underlines plain text links on hover', () => {
    const missing: string[] = [];
    const tag = /<(Link|a)\b([^<>]*?(?:\{[^{}]*\}[^<>]*?)*)>/gs;
    for (const file of sourceFiles(ROOT)) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(tag)) {
        const attrs = match[2];
        const cls = attrs.match(/className="([^"]*)"/)?.[1];
        if (!cls) continue;
        if (
          /\bunderline\b|hover:underline|\bbg-|\bborder\b|border-\[|\bshrink-0\b|\bblock\b|after:absolute/.test(
            cls
          )
        )
          continue;
        if (!/\btext-/.test(cls)) continue;
        const line = source.slice(0, match.index).split('\n').length;
        missing.push(`${path.relative(ROOT, file)}:${line} ${cls}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
