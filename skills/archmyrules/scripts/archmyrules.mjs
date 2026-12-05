#!/usr/bin/env node
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { listFiles } from './paths.mjs';
import { scanJvm } from './scan-jvm.mjs';

const [cmd, dir] = process.argv.slice(2);

if (cmd === 'scan') {
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) {
    console.error(`archmyrules: directory not found: ${dir ?? '(none)'}`);
    process.exit(2);
  }
  const root = resolve(dir);
  const stacks = [];
  const edges = [];
  const jvm = listFiles(root, ['.java', '.kt']);
  if (jvm.length) {
    stacks.push('jvm');
    edges.push(...scanJvm(root, jvm));
  }
  const unresolved = edges.filter((e) => e.to === null && !e.external).length;
  console.log(JSON.stringify({ stacks, edges, unresolved }));
} else {
  console.error('usage: archmyrules.mjs scan <dir>');
  process.exit(2);
}
