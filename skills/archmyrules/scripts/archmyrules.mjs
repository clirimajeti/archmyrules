#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { listFiles } from './paths.mjs';
import { scanJvm } from './scan-jvm.mjs';
import { scanTs } from './scan-ts.mjs';
import { scanPython } from './scan-python.mjs';
import { findLayers, findModules, findPackages } from './modules.mjs';
import { countSections } from './count.mjs';
import { readModel, renderDoc, viewsIntact } from './model.mjs';
import { drift } from './drift.mjs';

const TS_EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte'];

function scanRepo(root) {
  const stacks = [];
  const edges = [];
  const jvm = listFiles(root, ['.java', '.kt']);
  if (jvm.length) {
    stacks.push('jvm');
    edges.push(...scanJvm(root, jvm));
  }
  const ts = listFiles(root, TS_EXT);
  if (ts.length) {
    stacks.push('ts');
    edges.push(...scanTs(root, ts).edges);
  }
  const warnings = [];
  if (listFiles(root, ['.py']).length) {
    stacks.push('python');
    try {
      const py = scanPython(root);
      edges.push(...py.edges);
      warnings.push(...py.warnings);
    } catch (e) {
      warnings.push(e.message);
    }
  }
  const unresolved = edges.filter((e) => e.to === null && !e.external).length;
  return { stacks, edges, unresolved, ...(warnings.length ? { warnings } : {}) };
}

const USAGE = 'usage: archmyrules.mjs scan <dir> | count <dir> [--full] | draft <dir> [--model <file>] [--doc <file>] [--force] | drift <dir> [--doc <file>]';

// Flags may stand before or after <dir>: `count --full <dir>` and `count <dir> --full` are the same.
// rest keeps the flags (with their values) in order; anything else is a positional argument.
const VALUE_FLAGS = new Set(['--doc', '--model']);
const BOOLEAN_FLAGS = new Set(['--full', '--force']);
function parseArgs(args) {
  const positional = [];
  const flags = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (VALUE_FLAGS.has(a)) {
      if (i + 1 >= args.length) return null;
      flags.push(a, args[++i]);
    } else if (BOOLEAN_FLAGS.has(a)) flags.push(a);
    else if (a.startsWith('--')) return null;
    else positional.push(a);
  }
  return { positional, flags };
}

const parsed = parseArgs(process.argv.slice(2));
if (!parsed) {
  console.error(USAGE);
  process.exit(2);
}
const [cmd, dir] = parsed.positional;
const rest = parsed.flags;

// --doc <file>: where the model doc lives, relative to <dir>; docs/architecture.md by default.
// Used when the team already has a docs/architecture.md of its own. Exits 2 for a path outside <dir>.
function docOf(root) {
  const i = rest.indexOf('--doc');
  if (i < 0) return { path: join(root, 'docs', 'architecture.md'), rel: 'docs/architecture.md' };
  const arg = rest[i + 1];
  const path = arg ? resolve(root, arg) : null;
  const rel = path ? relative(root, path) : '';
  if (!path || !rel || rel.startsWith('..') || isAbsolute(rel)) {
    console.error(`archmyrules: --doc must name a file inside the project: ${arg ?? '(none)'}`);
    process.exit(2);
  }
  return { path, rel: rel.split('\\').join('/') };
}

if (cmd === 'scan' || cmd === 'count') {
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) {
    console.error(`archmyrules: directory not found: ${dir ?? '(none)'}`);
    process.exit(2);
  }
  const root = resolve(dir);
  const scan = scanRepo(root);
  if (cmd === 'scan') {
    console.log(JSON.stringify(scan));
  } else {
    const files = listFiles(root, ['.java', '.kt', '.py', ...TS_EXT]);
    const counted = countSections(scan, findPackages(root), files, { findModules, findLayers }, { full: rest.includes('--full') });
    console.log(JSON.stringify({ ...counted, ...(scan.warnings ? { warnings: scan.warnings } : {}) }));
  }
} else if (cmd === 'drift') {
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) {
    console.error(`archmyrules: directory not found: ${dir ?? '(none)'}`);
    process.exit(2);
  }
  const root = resolve(dir);
  const { path: docPath, rel: docRel } = docOf(root);
  if (!existsSync(docPath)) {
    console.error(`archmyrules: no ${docRel} to compare with`);
    process.exit(2);
  }
  let model;
  try {
    model = readModel(readFileSync(docPath, 'utf8'));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  if (!model) {
    console.error(`archmyrules: ${docRel} has no model block`);
    process.exit(2);
  }
  const scan = scanRepo(root);
  const files = listFiles(root, ['.java', '.kt', '.py', ...TS_EXT]);
  const current = countSections(scan, findPackages(root), files, { findModules, findLayers });
  console.log(JSON.stringify(drift(model, current, { files, edges: scan.edges })));
} else if (cmd === 'draft') {
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) {
    console.error(`archmyrules: directory not found: ${dir ?? '(none)'}`);
    process.exit(2);
  }
  const { path: docPath, rel: docRel } = docOf(resolve(dir));
  const mi = rest.indexOf('--model');
  try {
    let model;
    if (mi >= 0) {
      const file = rest[mi + 1];
      if (!file || !existsSync(file)) throw new Error(`archmyrules: model file not found: ${file ?? '(none)'}`);
      try {
        model = JSON.parse(readFileSync(file, 'utf8'));
      } catch (e) {
        throw new Error(`archmyrules: the model block is not valid JSON: ${e.message}`);
      }
    } else {
      if (!existsSync(docPath)) throw new Error(`archmyrules: no --model file and no ${docRel} to re-render`);
      model = readModel(readFileSync(docPath, 'utf8'));
      if (!model) throw new Error(`archmyrules: ${docRel} has no model block`);
    }
    if (!rest.includes('--force') && existsSync(docPath)) {
      const existing = readFileSync(docPath, 'utf8');
      if (!viewsIntact(existing)) {
        console.error(`archmyrules: ${docRel} has edits outside the model block; rerun with --force to replace them`);
        process.exit(3);
      }
    }
    mkdirSync(dirname(docPath), { recursive: true });
    writeFileSync(docPath, renderDoc(model));
    console.log(`wrote ${docRel} (status: ${model.status})`);
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
} else {
  console.error(USAGE);
  process.exit(2);
}
