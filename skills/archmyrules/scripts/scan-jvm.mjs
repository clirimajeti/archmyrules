import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { toPosix } from './paths.mjs';

const PKG = /^\s*package\s+([\w.]+)/;
const MOD = '(?:(?:@[\\w.]+(?:\\([^)]*\\))?|public|internal|private|protected|abstract|final|sealed|non-sealed|open|data|static|inline|value|fun|enum|annotation|expect|actual|external)\\s+)*';
const TYPE = new RegExp('^' + MOD + '(?:class|interface|object|enum|record|@interface|typealias)\\s+(\\w+)');
const MEMBER = new RegExp('^' + MOD + '(?:(?:const|lateinit|suspend|operator|infix|tailrec|override)\\s+)*(?:fun\\s+(?:<[^>]*>\\s*)?(?:[\\w.<>?, ]+\\.)?(\\w+)\\s*\\(|(?:val|var)\\s+(?:<[^>]*>\\s*)?(?:[\\w.<>?, ]+\\.)?(\\w+))');
const IMPORT = /^\s*import\s+(static\s+)?([\w.]+?)(\.\*)?\s*;?\s*(?:as\s+\w+)?\s*$/;

// Line scan, no parser. Resolution goes by declared package, not by folder.
export function scanJvm(root, files) {
  const info = new Map();
  const byPkg = new Map();
  const byType = new Map();
  const byMember = new Map();
  for (const f of files) {
    const rel = toPosix(f);
    const lines = readFileSync(join(root, rel), 'utf8').split(/\r?\n/);
    let pkg = '';
    const types = [];
    const members = [];
    for (const l of lines) {
      const m = l.match(PKG);
      if (m && !pkg) pkg = m[1];
      const t = l.match(TYPE);
      if (t) types.push(t[1]);
      const mb = l.match(MEMBER);
      if (mb) members.push(mb[1] || mb[2]);
    }
    info.set(rel, { lines });
    if (!byPkg.has(pkg)) byPkg.set(pkg, []);
    byPkg.get(pkg).push(rel);
    for (const t of members) if (!byMember.has(`${pkg}.${t}`)) byMember.set(`${pkg}.${t}`, rel);
    for (const t of types) if (!byType.has(`${pkg}.${t}`)) byType.set(`${pkg}.${t}`, rel);
  }

  const edges = [];
  for (const [from, { lines }] of info) {
    lines.forEach((l, i) => {
      const m = l.replace(/\/\*.*?\*\/|\/\/.*$/g, '').match(IMPORT);
      if (!m) return;
      const [, , name, wild] = m;
      const base = { from, spec: wild ? `${name}.*` : name, line: i + 1, kind: 'import' };
      const targets = [];
      let inRepo = false;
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
        if (!targets.length) {
          // Kotlin top-level fun/val, or a type the scan missed: longest declared repo package
          for (let n = parts.length - 1; n >= 1; n--) {
            const pkg = parts.slice(0, n).join('.');
            if (!byPkg.has(pkg)) continue;
            const hit = byMember.get(`${pkg}.${parts[n]}`);
            if (hit) targets.push(hit);
            else inRepo = true;
            break;
          }
        }
      }
      const uniq = [...new Set(targets)].filter((t) => t !== from);
      if (uniq.length) for (const to of uniq) edges.push({ ...base, to, external: false });
      else if (inRepo || (wild && byPkg.has(name))) edges.push({ ...base, to: null, external: false });
      else edges.push({ ...base, to: null, external: true });
    });
  }
  return edges;
}
