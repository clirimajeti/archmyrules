import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drift } from '../drift.mjs';

const mod = (name, path, extra = {}) => ({ name, path, publicApi: [], ...extra });
const model = () => ({
  archmyrules: 1, status: 'confirmed',
  sections: [{
    root: '.', stack: 'ts', packages: [{ name: 'app', path: '.' }],
    layers: [{ name: 'api', paths: ['src/api'], mayDependOn: [] }],
    modules: [mod('orders', 'src/orders'), mod('billing', 'src/billing', { paths: ['src/billing', 'src/pay'] })],
    rules: [
      { id: 'no-internals', kind: 'boundary', violations: [{ from: 'src/orders/a.ts', to: 'src/billing/x.ts', line: 3 }] },
      { id: 'cyc', kind: 'cycle', violations: [{ from: 'src/orders/a.ts', to: 'src/billing/x.ts', line: 1 }, { from: 'src/billing/x.ts', to: 'src/orders/a.ts', line: 2 }] },
    ],
  }],
});
const current = () => ({
  sections: [{ root: '.', modules: [mod('orders', 'src/orders'), mod('billing', 'src/pay', { paths: ['src/pay', 'src/billing'] })], cycles: [['src/billing', 'src/orders']] }],
  cycles: [],
});
const scan = () => ({
  files: ['src/api/r.ts', 'src/orders/a.ts', 'src/billing/x.ts', 'src/pay/p.ts'],
  edges: [{ from: 'src/orders/a.ts', to: 'src/billing/x.ts', line: 99 }, { from: 'src/billing/x.ts', to: 'src/orders/a.ts', line: 98 }],
});
const empty = { uncovered: [], deadPaths: [], fixed: [], newCycles: [], newPackageCycles: [], missingSections: [] };

test('no drift gives four empty lists', () => {
  assert.deepEqual(drift(model(), current(), scan()), empty);
});

test('uncovered: current module in no model module', () => {
  const c = current();
  c.sections[0].modules.push(mod('search', 'src/search'));
  assert.deepEqual(drift(model(), c, scan()), { ...empty, uncovered: [{ section: '.', path: 'src/search' }] });
});

test('deadPaths: layer and module paths with no file', () => {
  const s = scan();
  s.files = s.files.filter((f) => !f.startsWith('src/api/') && !f.startsWith('src/pay/'));
  const r = drift(model(), current(), s);
  assert.deepEqual(r.deadPaths, [{ ruleOrLayer: 'api', path: 'src/api' }, { ruleOrLayer: 'billing', path: 'src/pay' }]);
});

test('fixed: violation edge gone, line ignored', () => {
  assert.deepEqual(drift(model(), current(), scan()).fixed, []);
  const s = scan();
  s.edges = [];
  assert.deepEqual(drift(model(), current(), s).fixed, [
    { ruleId: 'no-internals', from: 'src/orders/a.ts', to: 'src/billing/x.ts' },
    { ruleId: 'cyc', from: 'src/orders/a.ts', to: 'src/billing/x.ts' },
    { ruleId: 'cyc', from: 'src/billing/x.ts', to: 'src/orders/a.ts' },
  ]);
});

test('newCycles: cycle not listed in a cycle rule', () => {
  const c = current();
  c.sections[0].cycles.push(['src/orders', 'src/search']);
  assert.deepEqual(drift(model(), c, scan()).newCycles, [['src/orders', 'src/search']]);
});

test('code-only section reports its modules uncovered; model-only section is missing', () => {
  const c = current();
  c.sections.push({ root: 'web', modules: [mod('ui', 'web/src/ui')], cycles: [] });
  assert.deepEqual(drift(model(), c, scan()).uncovered, [{ section: 'web', path: 'web/src/ui' }]);
  const m = model();
  m.sections.push({ root: 'old', stack: 'ts', layers: [{ name: 'l', paths: ['old/src'] }], modules: [mod('o', 'old/o')], rules: [] });
  const r = drift(m, current(), scan());
  assert.deepEqual(r.missingSections, ['old']);
  assert.deepEqual(r.deadPaths, [{ ruleOrLayer: 'l', path: 'old/src' }, { ruleOrLayer: 'o', path: 'old/o' }]);
});

test('cycle listed under another path of the same model module is not new', () => {
  const c = current();
  c.sections[0].cycles = [['src/orders', 'src/pay']];
  assert.deepEqual(drift(model(), c, scan()).newCycles, []);
});

test('package cycles go to newPackageCycles, not newCycles', () => {
  const c = current();
  c.cycles = [['a', 'b']];
  const r = drift(model(), c, scan());
  assert.deepEqual(r.newCycles, []);
  assert.deepEqual(r.newPackageCycles, [['a', 'b']]);
});

test('CLI: exit 2 without doc or block, report with both', () => {
  const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'archmyrules.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'drift-'));
  let r = spawnSync('node', [cli, 'drift', dir], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  mkdirSync(join(dir, 'docs'));
  writeFileSync(join(dir, 'docs', 'architecture.md'), '# nothing\n');
  r = spawnSync('node', [cli, 'drift', dir], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /no model block/);
  mkdirSync(join(dir, 'src', 'a'), { recursive: true });
  writeFileSync(join(dir, 'src', 'a', 'x.ts'), 'export const x = 1;\n');
  const m = { archmyrules: 1, status: 'confirmed', sections: [{ root: '.', stack: 'ts', packages: [], layers: [{ name: 'gone', paths: ['src/gone'] }], modules: [], rules: [] }] };
  writeFileSync(join(dir, 'docs', 'architecture.md'), `<!-- archmyrules:model -->\n\`\`\`json\n${JSON.stringify(m)}\n\`\`\`\n<!-- /archmyrules:model -->\n`);
  const out = JSON.parse(execFileSync('node', [cli, 'drift', dir], { encoding: 'utf8' }));
  assert.deepEqual(out.deadPaths, [{ ruleOrLayer: 'gone', path: 'src/gone' }]);
  assert.equal(out.fixed.length, 0);
});

test('newCycles: an isolation rule covers cycles among the modules without a public API', () => {
  const m = model();
  m.sections[0].rules = [{ id: 'module-isolation', kind: 'isolation', violations: [] }];
  assert.deepEqual(drift(m, current(), scan()).newCycles, []);
  m.sections[0].modules[0].publicApi = ['src/orders/index.ts'];
  assert.deepEqual(drift(m, current(), scan()).newCycles, [['src/billing', 'src/orders']]);
});
