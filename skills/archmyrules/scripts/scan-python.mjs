import { existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { listFiles } from './paths.mjs';

const SCRIPT = fileURLToPath(new URL('./py_imports.py', import.meta.url));

export function findPython(root) {
  for (const p of ['.venv/bin/python', 'venv/bin/python', '.venv/Scripts/python.exe']) {
    if (existsSync(join(root, p))) return join(root, p);
  }
  return spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python';
}

const isFile = (p) => existsSync(p) && statSync(p).isFile();

export function scanPython(root) {
  const run = spawnSync(findPython(root), ['-I', SCRIPT, root], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.error || run.status !== 0) {
    throw new Error(`python import scan failed: ${run.error?.message ?? run.stderr.trim()}`);
  }
  const imports = JSON.parse(run.stdout);

  const files = new Set(listFiles(root, ['.py']));
  // Source roots: the repo root, src/, and the folder above every top-level package.
  const roots = new Set(['']);
  if (existsSync(join(root, 'src')) && statSync(join(root, 'src')).isDirectory()) roots.add('src');
  for (const f of files) {
    let dir = dirname(f);
    if (dir === '.') continue;
    while (dir !== '.' && files.has(`${dir}/__init__.py`)) dir = dirname(dir);
    roots.add(dir === '.' ? '' : dir);
  }
  const at = (r, parts) => (r ? [r, ...parts] : parts).join('/');
  // module parts -> repo file, or null
  const fileOf = (base, parts) => {
    const p = at(base, parts);
    if (parts.length || base) {
      if (files.has(`${p}.py`) && parts.length) return `${p}.py`;
      if (files.has(`${p}/__init__.py`)) return `${p}/__init__.py`;
    }
    return null;
  };
  const absolute = (parts) => {
    for (const r of roots) { const hit = fileOf(r, parts); if (hit) return hit; }
    return null;
  };
  const topInRepo = (name) => [...roots].some((r) => files.has(`${at(r, [name])}.py`) || [...files].some((f) => f.startsWith(`${at(r, [name])}/`)));

  const edges = [];
  for (const im of imports) {
    const parts = im.module ? im.module.split('.') : [];
    const spec = '.'.repeat(im.level) + im.module;
    const base = { from: im.from, spec, line: im.line, kind: 'import' };
    let targets = [];
    let inRepo = true;
    if (im.level > 0) {
      let dir = dirname(im.from);
      for (let i = 1; i < im.level; i++) dir = dirname(dir);
      if (dir === '.') dir = '';
      const pkgDir = at(dir, parts);
      for (const n of im.names) {
        const sub = fileOf(pkgDir, [n]);
        if (sub) targets.push(sub);
      }
      // "from .x import name": name lives in x; "from . import name": name lives in __init__.py
      if (!targets.length) {
        const mod = fileOf(dir, parts);
        if (mod) targets.push(mod);
      }
    } else {
      const mod = absolute(parts);
      if (mod) {
        for (const n of im.names) {
          const sub = absolute([...parts, n]);
          if (sub) targets.push(sub);
        }
        if (!targets.length) targets.push(mod);
      } else inRepo = topInRepo(parts[0]);
    }
    if (targets.length && targets.every((t) => t === im.from)) continue; // only imports itself
    targets = [...new Set(targets)].filter((t) => t !== im.from);
    if (targets.length) for (const to of targets) edges.push({ ...base, to, external: false });
    else edges.push({ ...base, to: null, external: im.level === 0 && !inRepo });
  }
  const unresolved = edges.filter((e) => e.to === null && !e.external).length;
  return { edges, unresolved };
}
