import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { listFiles, toPosix } from './paths.mjs';

const FEATURE_ROOTS = ['src/features', 'src/feature', 'src/modules', 'src/module', 'src/domains', 'src/domain', 'app', 'src/app'];
// Top-level layer folders of a frontend `src/` (app > features or modules > shared, as in Feature-Sliced Design), top first.
const TOP_LAYERS = ['app', 'pages', 'widgets', 'features', 'feature', 'modules', 'module', 'domains', 'domain', 'entities', 'shared'];
const NOT_MODULES = new Set(['test', 'tests', '__tests__', 'node_modules', '__pycache__']);
const LAYER_OF = {
  controller: 'web', api: 'web', web: 'web', rest: 'web', routes: 'web',
  service: 'application', application: 'application', usecase: 'application',
  domain: 'domain', model: 'domain', core: 'domain',
  repository: 'infrastructure', persistence: 'infrastructure', infra: 'infrastructure', infrastructure: 'infrastructure', db: 'infrastructure', data: 'infrastructure',
};
const LAYER_ORDER = ['web', 'application', 'domain', 'infrastructure'];

const isDir = (p) => existsSync(p) && statSync(p).isDirectory();
const isFile = (p) => existsSync(p) && statSync(p).isFile();
const readText = (p) => (isFile(p) ? readFileSync(p, 'utf8') : null);
const join_ = (...parts) => parts.filter(Boolean).join('/');
const under = (path, file) => (path === '' ? true : file.startsWith(`${path}/`));
const stripQuotes = (s) => s.trim().replace(/^(['"])(.*)\1$/, '$2');

// ---- packages ----

// Expand "packages/*", "apps/**", "libs/a" against the directory tree. "!x" entries are dropped.
function expandGlob(root, pattern) {
  const segs = toPosix(pattern).replace(/^\.\//, '').replace(/\/$/, '').split('/').filter(Boolean);
  const out = [];
  const visit = (rel, i) => {
    if (i === segs.length) { if (rel !== '') out.push(rel); return; }
    const seg = segs[i];
    const kids = () => readdirSync(join(root, rel), { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name !== 'node_modules' && !d.name.startsWith('.')).map((d) => d.name).sort();
    if (seg === '**') {
      visit(rel, i + 1);
      for (const k of kids()) visit(join_(rel, k), i);
    } else if (seg.includes('*')) {
      const re = new RegExp(`^${seg.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`);
      for (const k of kids()) if (re.test(k)) visit(join_(rel, k), i + 1);
    } else if (isDir(join(root, rel, seg))) visit(join_(rel, seg), i + 1);
  };
  if (isDir(root)) visit('', 0);
  return [...new Set(out)];
}

const MANIFESTS = ['package.json', 'build.gradle', 'build.gradle.kts', 'pom.xml', 'pyproject.toml'];

// Workspace matches must be real packages (have a manifest) and must not sit inside another match.
function expandAll(root, patterns) {
  const neg = patterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1));
  const hidden = new Set(neg.flatMap((p) => expandGlob(root, p)));
  const hits = [...new Set(patterns.filter((p) => !p.startsWith('!')).flatMap((p) => expandGlob(root, p)))]
    .filter((d) => !hidden.has(d) && MANIFESTS.some((m) => isFile(join(root, d, m))));
  return hits.filter((d) => !hits.some((o) => o !== d && d.startsWith(`${o}/`)));
}

// pnpm-workspace.yaml without a YAML library: the simple "packages:" list of strings.
function pnpmPackages(text) {
  const out = [];
  let inList = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, '').replace(/^#.*$/, '');
    if (!line.trim()) continue;
    const inline = line.match(/^packages:\s*\[(.*)\]\s*$/);
    if (inline) { out.push(...inline[1].split(',').map(stripQuotes).filter(Boolean)); continue; }
    if (/^packages:\s*$/.test(line)) { inList = true; continue; }
    if (inList) {
      const item = line.match(/^\s*-\s*(.+)$/);
      if (item) out.push(stripQuotes(item[1]));
      else if (/^\S/.test(line)) inList = false;
    }
  }
  return out;
}

// settings.gradle(.kts): include("a", "b:c") and include 'a', ':b:c'.
function gradleIncludes(text) {
  const out = [];
  const body = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const m of body.matchAll(/(?<![\w.])include(?![\w])\s*(?:\(([\s\S]*?)\)|([^\n]*))/g)) {
    for (const s of (m[1] ?? m[2]).matchAll(/(['"])(.*?)\1/g)) out.push(s[2]);
  }
  return out;
}

function mavenModules(text) {
  const block = text.replace(/<!--[\s\S]*?-->/g, '').match(/<modules>([\s\S]*?)<\/modules>/);
  return block ? [...block[1].matchAll(/<module>\s*([^<]+?)\s*<\/module>/g)].map((m) => m[1]) : [];
}

function detectStack(root, rel) {
  const has = (...names) => names.some((n) => isFile(join(root, rel, n)));
  if (has('pom.xml', 'build.gradle', 'build.gradle.kts')) return 'jvm';
  if (has('pyproject.toml', 'setup.py', 'setup.cfg', 'requirements.txt')) return 'python';
  return 'ts';
}

export function findPackages(root) {
  root = resolve(root);
  const found = new Map();
  const add = (path, name, stack) => { if (!found.has(path)) found.set(path, { name, path, stack }); };
  const npmName = (rel) => {
    try { const n = JSON.parse(readText(join(root, rel, 'package.json')) ?? '{}').name; if (typeof n === 'string') return n; } catch { /* no name */ }
    return basename(rel);
  };

  const patterns = [];
  try {
    const ws = JSON.parse(readText(join(root, 'package.json')) ?? '{}').workspaces;
    patterns.push(...(Array.isArray(ws) ? ws : (ws?.packages ?? [])).filter((x) => typeof x === 'string'));
  } catch { /* unreadable package.json */ }
  const pnpm = readText(join(root, 'pnpm-workspace.yaml'));
  if (pnpm) patterns.push(...pnpmPackages(pnpm));
  for (const rel of expandAll(root, patterns)) {
    const stack = detectStack(root, rel);
    add(rel, stack === 'ts' ? npmName(rel) : basename(rel), stack);
  }

  if (isFile(join(root, 'nx.json'))) {
    for (const f of listFiles(root, ['project.json'])) {
      if (!f.endsWith('project.json') || (f !== 'project.json' && !f.endsWith('/project.json'))) continue;
      const rel = f === 'project.json' ? '' : f.slice(0, -'/project.json'.length);
      if (rel === '') continue;
      let name = basename(rel);
      try { const n = JSON.parse(readText(join(root, f))).name; if (typeof n === 'string') name = n; } catch { /* use dir name */ }
      add(rel, name, detectStack(root, rel));
    }
  }

  const gradle = readText(join(root, 'settings.gradle.kts')) ?? readText(join(root, 'settings.gradle'));
  if (gradle) {
    for (const inc of gradleIncludes(gradle)) {
      const name = inc.replace(/^:/, '');
      const path = name.split(':').join('/');
      if (name && isDir(join(root, path))) add(path, name, 'jvm');
    }
  }

  const mavenWalk = (rel) => {
    for (const m of mavenModules(readText(join(root, rel, 'pom.xml')) ?? '')) {
      const sub = toPosix(join_(rel, m.replace(/\/$/, ''))).replace(/(^|\/)\.\//g, '$1');
      if (sub.includes('..')) continue;
      add(sub, basename(sub), 'jvm');
      mavenWalk(sub);
    }
  };
  mavenWalk('');

  if (found.size === 0) return [{ name: basename(root), path: '', stack: detectStack(root, '') }];
  return [...found.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

// ---- modules ----

const childDirs = (files, base) => {
  const names = new Set();
  for (const f of files) {
    if (!under(base, f)) continue;
    const rest = base === '' ? f : f.slice(base.length + 1);
    const i = rest.indexOf('/');
    if (i > 0 && !NOT_MODULES.has(rest.slice(0, i))) names.add(rest.slice(0, i));
  }
  return [...names].sort();
};

// Per JVM source root (java, kotlin, ...): the longest directory that holds all its files, the base package.
function jvmBases(files) {
  const roots = new Map();
  for (const f of files) {
    const m = f.match(/^(.*?\/)?src\/(?!test)[^/]+\/(?:java|kotlin)\//) ?? f.match(/^(.*?\/)?src\/(?:java|kotlin)\//);
    if (m) {
      const key = m[0].slice(0, -1);
      roots.set(key, [...(roots.get(key) ?? []), f]);
    }
  }
  const out = [];
  for (const [srcRoot, list] of [...roots.entries()].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))) {
    let base = srcRoot;
    for (;;) {
      const kids = childDirs(list, base);
      const direct = list.some((f) => f.slice(base.length + 1).indexOf('/') < 0);
      if (kids.length === 1 && !direct) base = `${base}/${kids[0]}`;
      else break;
    }
    out.push(base);
  }
  return out;
}

export function publicApi(module, stack, files) {
  const mine = files.filter((f) => under(module.path, f)).sort();
  const direct = (name) => mine.filter((f) => f.slice(module.path.length + 1) === name);
  if (stack === 'python') return direct('__init__.py');
  if (stack === 'jvm') {
    const api = mine.filter((f) => f.slice(module.path.length + 1).startsWith('api/'));
    if (api.length) return api;
    return mine.filter((f) => f.endsWith('.kt'));
  }
  return ['index.ts', 'index.tsx', 'index.js'].flatMap(direct);
}

export function findModules(pkg, files) {
  const own = files.map(toPosix).filter((f) => under(pkg.path, f)).sort();
  // Modules with the same name across several roots (java and kotlin trees) merge into one.
  const make = (roots) => {
    const byName = new Map();
    for (const r of roots) for (const name of childDirs(own, r)) byName.set(name, [...(byName.get(name) ?? []), join_(r, name)]);
    return [...byName.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([name, paths]) => ({
      name, path: paths[0], paths, publicApi: paths.flatMap((path) => publicApi({ path }, pkg.stack, own)),
    }));
  };
  const candidates = FEATURE_ROOTS.map((r) => [join_(pkg.path, r)]);
  if (pkg.stack === 'jvm') candidates.push(jvmBases(own));
  for (const roots of candidates) {
    const modules = make(roots);
    if (modules.length) return { modules, root: roots.find((r) => childDirs(own, r).length), guessed: false };
  }
  const src = join_(pkg.path, 'src');
  for (let r of own.some((f) => under(src, f)) ? [src, pkg.path] : [pkg.path]) {
    // A lone folder (src/mypkg/...) is a wrapper: look inside it.
    for (;;) {
      const kids = childDirs(own, r);
      const direct = own.some((f) => under(r, f) && f.slice(r === '' ? 0 : r.length + 1).indexOf('/') < 0);
      if (kids.length === 1 && !direct && childDirs(own, join_(r, kids[0])).length) r = join_(r, kids[0]);
      else break;
    }
    const modules = make([r]);
    if (modules.length) return { modules, root: r, guessed: true };
  }
  return { modules: [], root: null, guessed: true };
}

// The module whose folder holds the file; the longest matching folder wins.
export function moduleOf(file, modules) {
  const len = (m) => Math.max(0, ...(m.paths ?? [m.path]).filter((p) => under(p, file)).map((p) => p.length + 1));
  return modules.filter((m) => len(m)).sort((a, b) => len(b) - len(a))[0];
}

export function isInternalImport(edge, modules) {
  if (!edge.to) return false;
  const target = moduleOf(edge.to, modules);
  if (!target || target === moduleOf(edge.from, modules)) return false;
  return !target.publicApi.includes(edge.to);
}

// ---- layers ----

// A TS package whose `src/` holds two or more top-level layer folders, `shared` or a feature folder among them, is
// layered by those folders; folder names deeper inside (a module's own `api` or `model`) are then not layers.
function topLayers(pkg, files) {
  const src = join_(pkg.path, 'src');
  const kids = new Set(childDirs(files, src));
  const found = TOP_LAYERS.filter((n) => kids.has(n));
  if (found.length < 2 || !found.some((n) => n !== 'app' && n !== 'pages')) return null;
  return found.map((name) => ({ name, paths: [join_(src, name)] }));
}

export function findLayers(pkg, files) {
  if (pkg.stack === 'ts') {
    const top = topLayers(pkg, files.map(toPosix).filter((f) => under(pkg.path, f)));
    if (top) return top;
  }
  const byLayer = new Map();
  for (const f of files.map(toPosix).sort()) {
    if (!under(pkg.path, f)) continue;
    const segs = f.split('/').slice(0, -1);
    const start = pkg.path === '' ? 0 : pkg.path.split('/').length;
    for (let i = segs.length - 1; i >= start; i--) {
      const layer = LAYER_OF[segs[i].toLowerCase()];
      if (!layer) continue;
      byLayer.set(layer, (byLayer.get(layer) ?? new Set()).add(segs.slice(0, i + 1).join('/')));
      break;
    }
  }
  return LAYER_ORDER.filter((n) => byLayer.has(n)).map((name) => ({ name, paths: [...byLayer.get(name)].sort() }));
}
