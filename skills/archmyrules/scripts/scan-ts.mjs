import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { toPosix } from './paths.mjs';

const EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte'];
const JS_TO_TS = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] };

// Blank out comments, keep strings and newlines, so line numbers survive.
// With maskStrings, string contents are blanked too (positions stay equal).
export function stripComments(src, maskStrings = false) {
  let out = '';
  for (let i = 0; i < src.length; ) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      while (i < src.length && src[i] !== '\n') { out += ' '; i++; }
    } else if (c === '/' && n === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? src.length : end + 2;
      out += src.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
    } else if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== c && (c === '`' || src[j] !== '\n')) j += src[j] === '\\' ? 2 : 1;
      const str = src.slice(i, j + 1);
      out += maskStrings ? c + str.slice(1, -1).replace(/[^\n]/g, ' ') + (str.length > 1 ? str.slice(-1) : '') : str;
      i = j + 1;
    } else { out += c; i++; }
  }
  return out;
}

// .vue and .svelte: keep only the <script> blocks.
function scriptOnly(src) {
  let out = src.replace(/[^\n]/g, ' ');
  const chars = out.split('');
  for (const m of src.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    const start = m.index + m[0].indexOf('>') + 1;
    for (let k = 0; k < m[1].length; k++) chars[start + k] = m[1][k];
  }
  return chars.join('');
}

function readJsonc(file) {
  const text = stripComments(readFileSync(file, 'utf8')).replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(text);
}

// baseUrl and paths from tsconfig.json or jsconfig.json, following relative "extends".
function loadConfig(root) {
  const cfg = { baseUrl: null, paths: null, pathsBase: root };
  const seen = new Set();
  const read = (file) => {
    if (seen.has(file) || !existsSync(file)) return;
    seen.add(file);
    let json;
    try { json = readJsonc(file); } catch { return; }
    if (typeof json.extends === 'string' && json.extends.startsWith('.')) {
      read(resolve(dirname(file), json.extends.endsWith('.json') ? json.extends : `${json.extends}.json`));
    }
    const co = json.compilerOptions ?? {};
    if (co.baseUrl !== undefined) cfg.baseUrl = resolve(dirname(file), co.baseUrl);
    if (co.paths) { cfg.paths = co.paths; cfg.pathsBase = dirname(file); }
  };
  for (const name of ['tsconfig.json', 'jsconfig.json']) {
    if (existsSync(join(root, name))) { read(join(root, name)); break; }
  }
  return cfg;
}

const isFile = (p) => existsSync(p) && statSync(p).isFile();

// Try the path as written, with each extension, with .js->.ts swapped, then as a folder index.
function probe(base) {
  if (isFile(base) && /\.\w+$/.test(base)) return base;
  const ext = (base.match(/\.\w+$/) ?? [''])[0];
  for (const t of JS_TO_TS[ext] ?? []) if (isFile(base.slice(0, -ext.length) + t)) return base.slice(0, -ext.length) + t;
  for (const e of EXTS) if (isFile(base + e)) return base + e;
  for (const e of EXTS) if (isFile(join(base, `index${e}`))) return join(base, `index${e}`);
  return null;
}

function loadTypescript(root) {
  try {
    return createRequire(join(root, 'package.json'))('typescript');
  } catch { return null; }
}

// Returns { target: abs path | null, external: bool }.
function makeResolver(root) {
  const cfg = loadConfig(root);
  const ts = loadTypescript(root);
  const tsOptions = {
    allowJs: true,
    ...(cfg.baseUrl ? { baseUrl: cfg.baseUrl } : {}),
    ...(cfg.paths ? { paths: cfg.paths, pathsBasePath: cfg.pathsBase } : {}),
    moduleResolution: ts?.ModuleResolutionKind?.Bundler ?? ts?.ModuleResolutionKind?.NodeJs,
  };

  const patterns = cfg.paths
    ? Object.entries(cfg.paths).map(([k, v]) => {
        const star = k.indexOf('*');
        return { k, v, prefix: star < 0 ? k : k.slice(0, star), suffix: star < 0 ? '' : k.slice(star + 1), star: star >= 0 };
      })
    : [];

  const byPaths = (spec) => {
    let best = null;
    for (const p of patterns) {
      const hit = p.star ? spec.startsWith(p.prefix) && spec.endsWith(p.suffix) && spec.length >= p.prefix.length + p.suffix.length : spec === p.k;
      if (hit && (!best || p.prefix.length > best.prefix.length)) best = p;
    }
    if (!best) return { matched: false, target: null };
    const mid = best.star ? spec.slice(best.prefix.length, spec.length - best.suffix.length) : '';
    for (const t of best.v) {
      const hit = probe(resolve(cfg.baseUrl ?? cfg.pathsBase, t.replace('*', mid)));
      if (hit) return { matched: true, target: hit };
    }
    return { matched: true, target: null };
  };

  return (spec, fromRel) => {
    const fromAbs = join(root, fromRel);
    const relative_ = spec.startsWith('./') || spec.startsWith('../') || spec === '.' || spec === '..';
    if (ts) {
      try {
        const r = ts.resolveModuleName(spec, fromAbs, tsOptions, ts.sys)?.resolvedModule;
        if (r) {
          if (r.isExternalLibraryImport || /[\\/]node_modules[\\/]/.test(r.resolvedFileName)) return { target: null, external: true };
          return { target: r.resolvedFileName, external: false };
        }
      } catch { /* fall back to hand resolution */ }
    }
    if (relative_) return { target: probe(resolve(dirname(fromAbs), spec)), external: false };
    if (isAbsolute(spec)) return { target: probe(spec), external: false };
    const viaPaths = byPaths(spec);
    if (viaPaths.matched) return { target: viaPaths.target, external: false };
    if (cfg.baseUrl) {
      const hit = probe(resolve(cfg.baseUrl, spec));
      if (hit) return { target: hit, external: false };
    }
    return { target: null, external: true };
  };
}

const LEAD = '(?:^|[^\\w$.])';
const RES = [
  // import x from 'a' | import type { x } from 'a' | export * from 'a' | export type { x } from 'a'
  { re: new RegExp(`${LEAD}(import|export)\\s+(type\\s+)?(?:[\\w$*{}\\s,]+?)\\s*from\\s*(['"])([ ]+)\\3`, 'gd'), spec: 4, kind: (m) => (m[2] ? 'type' : 'import') },
  // import 'a'
  { re: new RegExp(`${LEAD}(import)\\s*(['"])([ ]+)\\2`, 'gd'), spec: 3, kind: () => 'import' },
  // import('a')
  { re: new RegExp(`${LEAD}(import)\\s*\\(\\s*(['"\`])([ ]+)\\2\\s*\\)`, 'gd'), spec: 3, kind: () => 'dynamic' },
  // require('a')
  { re: new RegExp(`${LEAD}(require)\\s*\\(\\s*(['"])([ ]+)\\2\\s*\\)`, 'gd'), spec: 3, kind: () => 'dynamic' },
];

export function scanTs(root, files) {
  const resolver = makeResolver(root);
  const edges = [];
  for (const f of files) {
    const from = toPosix(f);
    let src = readFileSync(join(root, from), 'utf8');
    if (/\.(vue|svelte)$/.test(from)) src = scriptOnly(src);
    const text = stripComments(src, true);
    const orig = stripComments(src);
    const lineOf = (i) => text.slice(0, i).split('\n').length;
    const found = [];
    for (const { re, spec, kind } of RES) {
      for (const m of text.matchAll(re)) {
        const kwAt = m.index + m[0].search(/import|export|require/);
        found.push({ spec: orig.slice(...m.indices[spec]), line: lineOf(kwAt), kind: kind(m), at: kwAt });
      }
    }
    found.sort((a, b) => a.at - b.at);
    const done = new Set();
    for (const { spec, line, kind, at } of found) {
      if (done.has(at)) continue;
      done.add(at);
      const base = { from, spec, line, kind };
      const r = resolver(spec, from);
      let to = null;
      if (r.target) {
        const rel = toPosix(relative(root, r.target));
        if (!rel.startsWith('../') && !isAbsolute(rel) && !rel.startsWith('node_modules/')) to = rel;
      }
      if (to === from) continue;
      edges.push({ ...base, to, external: to === null && r.external });
    }
  }
  const unresolved = edges.filter((e) => e.to === null && !e.external).length;
  return { edges, unresolved };
}
