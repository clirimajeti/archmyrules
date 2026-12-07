import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { builtinModules, createRequire } from 'node:module';
import { dirname, join, relative, resolve, isAbsolute, sep } from 'node:path';
import { listFiles, toPosix } from './paths.mjs';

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

// Config files: tsconfig.json or jsconfig.json, following "extends" (relative, array, package).
function readConfig(file, seen = new Set()) {
  const cfg = { baseUrl: null, paths: null, pathsBase: dirname(file), references: [], solution: false, include: null };
  if (seen.has(file) || !isFile(file)) return cfg;
  seen.add(file);
  let json;
  try { json = readJsonc(file); } catch { return cfg; }
  for (const ext of [].concat(json.extends ?? [])) {
    if (typeof ext !== 'string') continue;
    let target = null;
    if (ext.startsWith('.') || isAbsolute(ext)) target = resolve(dirname(file), ext.endsWith('.json') ? ext : `${ext}.json`);
    else {
      const req = createRequire(file);
      for (const c of [ext, `${ext}.json`, `${ext}/tsconfig.json`]) {
        try { target = req.resolve(c); break; } catch { /* next */ }
      }
    }
    if (!target) continue;
    const base = readConfig(target, seen);
    if (base.baseUrl !== null) cfg.baseUrl = base.baseUrl;
    if (base.paths) { cfg.paths = base.paths; cfg.pathsBase = base.pathsBase; }
  }
  const co = json.compilerOptions ?? {};
  if (co.baseUrl !== undefined) cfg.baseUrl = resolve(dirname(file), co.baseUrl);
  if (co.paths) { cfg.paths = co.paths; cfg.pathsBase = dirname(file); }
  if (Array.isArray(json.include)) cfg.include = json.include.map((g) => resolve(dirname(file), g.split(/[*?[{]/)[0]));
  if (Array.isArray(json.files) && json.files.length === 0 && Array.isArray(json.references) && json.references.length) {
    cfg.solution = true;
    cfg.references = json.references.filter((r) => typeof r?.path === 'string').map((r) => {
      const p = resolve(dirname(file), r.path);
      return p.endsWith('.json') ? p : join(p, 'tsconfig.json');
    });
  }
  return cfg;
}

const inside = (dir, file) => file === dir || file.startsWith(dir.endsWith(sep) ? dir : dir + sep);

function loadTypescript(root) {
  try {
    return createRequire(join(root, 'package.json'))('typescript');
  } catch { return null; }
}

function packageName(spec) {
  const parts = spec.split('/');
  if (spec.startsWith('@')) return parts.length >= 2 && parts[0].length > 1 && parts[1] ? `${parts[0]}/${parts[1]}` : null;
  return parts[0] && !spec.startsWith('#') ? parts[0] : null;
}

// Returns (spec, fromRel) => { target: abs path | null, external: bool }.
function makeResolver(root) {
  const ts = loadTypescript(root);
  const rootReal = realpathSync(root);
  const cfgByFile = new Map();
  const cfgOf = (file) => {
    if (!cfgByFile.has(file)) cfgByFile.set(file, readConfig(file));
    return cfgByFile.get(file);
  };
  const dirCfg = new Map();
  // Nearest tsconfig/jsconfig above a file; a solution-style config hands over to a referenced one.
  const configFor = (fromAbs) => {
    let dir = dirname(fromAbs);
    for (;;) {
      if (!dirCfg.has(dir)) {
        const file = ['tsconfig.json', 'jsconfig.json'].map((n) => join(dir, n)).find(isFile);
        dirCfg.set(dir, file ?? null);
      }
      const file = dirCfg.get(dir);
      if (file) {
        const cfg = cfgOf(file);
        if (!cfg.solution) return { file, cfg };
        const refs = cfg.references.filter(isFile).map((f) => ({ file: f, cfg: cfgOf(f) }));
        const hit = refs.find((r) => r.cfg.include?.some((d) => inside(d, fromAbs))) ?? refs.find((r) => !r.cfg.include && inside(dirname(r.file), fromAbs));
        return hit ?? { file, cfg };
      }
      if (dir === root || dirname(dir) === dir) return { file: null, cfg: cfgOf('/\0none') };
      dir = dirname(dir);
    }
  };
  const optsCache = new Map();
  const tsOptionsOf = ({ file, cfg }) => {
    if (!optsCache.has(file)) {
      optsCache.set(file, {
        allowJs: true,
        ...(cfg.baseUrl ? { baseUrl: cfg.baseUrl } : {}),
        ...(cfg.paths ? { paths: cfg.paths, pathsBasePath: cfg.pathsBase } : {}),
        moduleResolution: ts?.ModuleResolutionKind?.Bundler ?? ts?.ModuleResolutionKind?.NodeJs,
      });
    }
    return optsCache.get(file);
  };

  const byPaths = (cfg, spec) => {
    if (!cfg.paths) return { matched: false, target: null };
    let best = null;
    for (const [k, v] of Object.entries(cfg.paths)) {
      const star = k.indexOf('*');
      const prefix = star < 0 ? k : k.slice(0, star);
      const suffix = star < 0 ? '' : k.slice(star + 1);
      const hit = star >= 0 ? spec.startsWith(prefix) && spec.endsWith(suffix) && spec.length >= prefix.length + suffix.length : spec === k;
      if (hit && (!best || prefix.length > best.prefix.length)) best = { v, prefix, suffix, star: star >= 0 };
    }
    if (!best) return { matched: false, target: null };
    const mid = best.star ? spec.slice(best.prefix.length, spec.length - best.suffix.length) : '';
    for (const t of best.v) {
      const hit = probe(resolve(cfg.baseUrl ?? cfg.pathsBase, t.replace('*', mid)));
      if (hit) return { matched: true, target: hit };
    }
    return { matched: true, target: null };
  };

  // Workspace packages: every package.json in the repo with a name, except the root one.
  let workspaces = null;
  const workspaceOf = (name) => {
    if (!workspaces) {
      workspaces = new Map();
      for (const f of listFiles(root, ['package.json'])) {
        if (f === 'package.json' || !f.endsWith('/package.json')) continue;
        try {
          const j = JSON.parse(readFileSync(join(root, f), 'utf8'));
          if (typeof j.name === 'string') workspaces.set(j.name, { dir: join(root, dirname(f)), json: j });
        } catch { /* ignore */ }
      }
    }
    return workspaces.get(name);
  };
  const entryOf = ({ dir, json }, sub) => {
    if (sub) return probe(join(dir, sub)) ?? probe(join(dir, 'src', sub));
    const exp = typeof json.exports === 'string' ? json.exports : (typeof json.exports?.['.'] === 'string' ? json.exports['.'] : null);
    for (const e of [exp, json.source, json.module, json.main, json.types].filter((x) => typeof x === 'string')) {
      const hit = probe(join(dir, e));
      if (hit) return hit;
    }
    return probe(join(dir, 'src', 'index')) ?? probe(join(dir, 'index'));
  };

  // Is a bare specifier a known package: builtin, listed dependency, or in node_modules?
  const pkgJsonCache = new Map();
  const depsOf = (dir) => {
    if (!pkgJsonCache.has(dir)) {
      let names = new Set();
      try {
        const j = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
        for (const k of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) for (const n of Object.keys(j[k] ?? {})) names.add(n);
      } catch { names = null; }
      pkgJsonCache.set(dir, names);
    }
    return pkgJsonCache.get(dir);
  };
  const knownPackage = (spec, fromAbs) => {
    if (spec.startsWith('node:')) return true;
    const name = packageName(spec);
    if (!name) return false;
    if (builtinModules.includes(spec) || builtinModules.includes(name)) return true;
    const types = name.startsWith('@') ? `@types/${name.slice(1).replace('/', '__')}` : `@types/${name}`;
    for (let dir = dirname(fromAbs); ; dir = dirname(dir)) {
      const deps = depsOf(dir);
      if (deps && (deps.has(name) || deps.has(types))) return true;
      if (existsSync(join(dir, 'node_modules', name))) return true;
      if (dir === root || dirname(dir) === dir) return false;
    }
  };

  return (spec, fromRel) => {
    const fromAbs = join(root, fromRel);
    const conf = configFor(fromAbs);
    const relative_ = spec.startsWith('./') || spec.startsWith('../') || spec === '.' || spec === '..';
    if (ts) {
      try {
        const r = ts.resolveModuleName(spec, fromAbs, tsOptionsOf(conf), ts.sys)?.resolvedModule;
        if (r) {
          const real = existsSync(r.resolvedFileName) ? realpathSync(r.resolvedFileName) : r.resolvedFileName;
          const inRepo = inside(rootReal, real) && !/[\\/]node_modules[\\/]/.test(real);
          if (inRepo) return { target: real.startsWith(rootReal) ? join(root, real.slice(rootReal.length)) : real, external: false };
          if (r.isExternalLibraryImport || /[\\/]node_modules[\\/]/.test(r.resolvedFileName)) return { target: null, external: true };
          return { target: r.resolvedFileName, external: false };
        }
      } catch { /* fall back to hand resolution */ }
    }
    if (relative_) return { target: probe(resolve(dirname(fromAbs), spec)), external: false };
    if (isAbsolute(spec)) return { target: probe(spec), external: false };
    const viaPaths = byPaths(conf.cfg, spec);
    if (viaPaths.matched) return { target: viaPaths.target, external: false };
    if (conf.cfg.baseUrl) {
      const hit = probe(resolve(conf.cfg.baseUrl, spec));
      if (hit) return { target: hit, external: false };
    }
    const name = packageName(spec);
    const ws = name && workspaceOf(name);
    if (ws) {
      const hit = entryOf(ws, spec.slice(name.length + 1));
      if (hit) return { target: hit, external: false };
    }
    return { target: null, external: knownPackage(spec, fromAbs) };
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
