#!/usr/bin/env node
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { listFiles } from './paths.mjs';
import { scanJvm } from './scan-jvm.mjs';
import { scanTs } from './scan-ts.mjs';
import { scanPython } from './scan-python.mjs';
import { findLayers, findModules, findPackages } from './modules.mjs';
import { countSections } from './count.mjs';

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

const [cmd, dir] = process.argv.slice(2);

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
} else {
  console.error('usage: archmyrules.mjs scan|count <dir>');
  process.exit(2);
}
