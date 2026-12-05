import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { toPosix } from './paths.mjs';

const PKG = /^\s*package\s+([\w.]+)/;
const TYPE = /^(?:(?:public|internal|private|protected|abstract|final|sealed|open|data|static|inline|value|fun|enum|annotation)\s+)*(?:class|interface|object|enum|record|@interface|typealias)\s+(\w+)/;
const IMPORT = /^\s*import\s+(static\s+)?([\w.]+?)(\.\*)?\s*;?\s*(?:as\s+\w+)?\s*$/;

// Line scan, no parser. Resolution goes by declared package, not by folder.
export function scanJvm(root, files) {
  const info = new Map();
  const byPkg = new Map();
  const byType = new Map();
  for (const f of files) {
    const rel = toPosix(f);
    const lines = readFileSync(join(root, rel), 'utf8').split(/\r?\n/);
    let pkg = '';
    const types = [];
    for (const l of lines) {
      const m = l.match(PKG);
      if (m && !pkg) pkg = m[1];
      const t = l.match(TYPE);
      if (t) types.push(t[1]);
    }
    info.set(rel, { lines });
    if (!byPkg.has(pkg)) byPkg.set(pkg, []);
    byPkg.get(pkg).push(rel);
    for (const t of types) if (!byType.has(`${pkg}.${t}`)) byType.set(`${pkg}.${t}`, rel);
  }

  const edges = [];
  for (const [from, { lines }] of info) {
    lines.forEach((l, i) => {
      const m = l.match(IMPORT);
      if (!m) return;
      const [, , name, wild] = m;
      const base = { from, spec: wild ? `${name}.*` : name, line: i + 1, kind: 'import' };
      const targets = [];
      if (wild) {
        // import pkg.* or import pkg.Type.* (members of a type)
        if (byPkg.has(name)) targets.push(...byPkg.get(name));
        else if (byType.has(name)) targets.push(byType.get(name));
      } else {
        // longest matching package.Type prefix
        const parts = name.split('.');
        for (let n = parts.length; n >= 2; n--) {
          const hit = byType.get(parts.slice(0, n).join('.'));
          if (hit) { targets.push(hit); break; }
        }
      }
      const uniq = [...new Set(targets)].filter((t) => t !== from);
      if (uniq.length) for (const to of uniq) edges.push({ ...base, to, external: false });
      else edges.push({ ...base, to: null, external: true });
    });
  }
  return edges;
}
