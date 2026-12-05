import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const SKIP = new Set(['node_modules', 'build', 'target', 'dist', '.git', '.gradle', 'venv', '.venv']);

export function toPosix(p) {
  return p.replace(/\\/g, '/');
}

// Repo-relative, "/"-separated, sorted file list filtered by extension.
export function listFiles(root, exts) {
  const out = [];
  const walk = (rel) => {
    for (const d of readdirSync(join(root, rel), { withFileTypes: true })) {
      if (d.isDirectory()) {
        if (!SKIP.has(d.name)) walk(rel ? `${rel}/${d.name}` : d.name);
      } else if (exts.some((e) => d.name.endsWith(e))) {
        out.push(rel ? `${rel}/${d.name}` : d.name);
      }
    }
  };
  walk('');
  return out.sort();
}
