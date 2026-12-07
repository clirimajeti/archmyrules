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
  const out = JSON.parse(run.stdout);
  const imports = out.imports;
  const stdlib = new Set(out.stdlib);
  const warnings = [...out.warnings];
  if (out.failed.length) {
    const shown = out.failed.slice(0, 20).join(', ');
    warnings.push(`${out.failed.length} Python file(s) did not parse, their imports are missing: ${shown}${out.failed.length > 20 ? ', ...' : ''}`);
  }

  const files = new Set(listFiles(root, ['.py']));
  const dirs = new Set();
  for (const f of files) for (let d = dirname(f); d !== '.' && !dirs.has(d); d = dirname(d)) dirs.add(d);
  const isDir = (p) => existsSync(join(root, p)) && statSync(join(root, p)).isDirectory();
  // Source roots: the repo root, the pyproject src-layout dirs (src/ as fallback), and the folder
  // above every package that has __init__.py. A folder with only loose scripts is not a root.
  const roots = new Set(['']);
  const srcDirs = out.srcDirs.filter(isDir);
  for (const d of srcDirs.length ? srcDirs : ['src']) if (isDir(d)) roots.add(d);
  for (const f of files) {
    let dir = dirname(f);
    if (dir === '.' || !files.has(`${dir}/__init__.py`)) continue;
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
  // folder without __init__.py (namespace package) in some root
  const namespaceDir = (parts) => [...roots].some((r) => dirs.has(at(r, parts)));
  const topNames = new Set();
  for (const r of roots) {
    for (const f of files) {
      if (r && !f.startsWith(`${r}/`)) continue;
      topNames.add((r ? f.slice(r.length + 1) : f).split('/')[0].replace(/\.py$/, ''));
    }
  }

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
      if (stdlib.has(parts[0])) inRepo = false;
      else if (mod || namespaceDir(parts)) {
        for (const n of im.names) {
          const sub = absolute([...parts, n]);
          if (sub) targets.push(sub);
        }
        if (!targets.length && mod) targets.push(mod);
        if (!targets.length && !mod && !im.names.length) continue; // bare namespace package, no file
        if (!targets.length && !mod && im.names.every((n) => namespaceDir([...parts, n]))) continue;
      } else inRepo = topNames.has(parts[0]);
    }
    if (targets.length && targets.every((t) => t === im.from)) continue; // only imports itself
    targets = [...new Set(targets)].filter((t) => t !== im.from);
    if (targets.length) for (const to of targets) edges.push({ ...base, to, external: false });
    else edges.push({ ...base, to: null, external: im.level === 0 && !inRepo });
  }
  const unresolved = edges.filter((e) => e.to === null && !e.external).length;
  return { edges, unresolved, warnings };
}
