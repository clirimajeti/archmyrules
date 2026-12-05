#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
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

const [cmd, dir, ...rest] = process.argv.slice(2);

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
    const { sections, cycles } = countSections(scan, findPackages(root), files, { findModules, findLayers });
    console.log(JSON.stringify({ sections, cycles, ...(scan.warnings ? { warnings: scan.warnings } : {}) }));
  }
} else if (cmd === 'drift') {
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) {
    console.error(`archmyrules: directory not found: ${dir ?? '(none)'}`);
    process.exit(2);
  }
  const root = resolve(dir);
  const docPath = join(root, 'docs', 'architecture.md');
  if (!existsSync(docPath)) {
    console.error('archmyrules: no docs/architecture.md to compare with');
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
    console.error('archmyrules: docs/architecture.md has no model block');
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
  const docPath = join(resolve(dir), 'docs', 'architecture.md');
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
      if (!existsSync(docPath)) throw new Error('archmyrules: no --model file and no docs/architecture.md to re-render');
      model = readModel(readFileSync(docPath, 'utf8'));
      if (!model) throw new Error('archmyrules: docs/architecture.md has no model block');
    }
    if (!rest.includes('--force') && existsSync(docPath)) {
      const existing = readFileSync(docPath, 'utf8');
      if (!viewsIntact(existing)) {
        console.error('archmyrules: docs/architecture.md has edits outside the model block; rerun with --force to replace them');
        process.exit(3);
      }
    }
    mkdirSync(join(resolve(dir), 'docs'), { recursive: true });
    writeFileSync(docPath, renderDoc(model));
    console.log(`wrote docs/architecture.md (status: ${model.status})`);
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
} else {
  console.error('usage: archmyrules.mjs scan|count|draft|drift <dir> [--model <file>]');
  process.exit(2);
}
