import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { listFiles } from '../paths.mjs';
import { scanTs } from '../scan-ts.mjs';

const TS_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte'];
const run = (name) => {
  const root = fileURLToPath(new URL(`./fixtures/${name}/`, import.meta.url));
  return scanTs(root, listFiles(root, TS_EXTS));
};

const { edges, unresolved } = run('ts');
const api = edges.filter((e) => e.from === 'src/orders/api.ts');
const bySpec = (s) => api.filter((e) => e.spec === s);

test('uses typescript resolveModuleName from the project', () => {
  assert.ok(globalThis.__archStubCalls.includes('@/billing/internal/db'));
  assert.equal(bySpec('@stub/only')[0].to, 'src/stubbed.ts');
});

test('alias resolves through paths', () => {
  assert.deepEqual(bySpec('@/billing/internal/db')[0], { from: 'src/orders/api.ts', to: 'src/billing/internal/db.ts', spec: '@/billing/internal/db', line: 1, kind: 'import', external: false });
});

test('import type gives kind type', () => {
  assert.equal(bySpec('./t')[0].kind, 'type');
  assert.equal(bySpec('./t')[0].to, 'src/orders/t.ts');
});

test('dynamic import and require give kind dynamic', () => {
  assert.equal(bySpec('./lazy')[0].kind, 'dynamic');
  assert.equal(bySpec('./lazy')[0].to, 'src/orders/lazy.ts');
  assert.equal(bySpec('./cjs')[0].kind, 'dynamic');
  assert.equal(bySpec('./cjs')[0].to, 'src/orders/cjs.js');
});

test('package import is external', () => {
  const e = bySpec('react')[0];
  assert.equal(e.external, true);
  assert.equal(e.to, null);
});

test('re-exports are edges', () => {
  assert.equal(api.filter((e) => e.spec === './a').length, 2);
  assert.equal(bySpec('./b')[0].to, 'src/orders/b.ts');
});

test('comments do not drop or add imports', () => {
  assert.equal(bySpec('./a')[0].to, 'src/orders/a.ts');
  assert.equal(bySpec('./commented-out').length, 0);
  assert.equal(bySpec('./block-commented').length, 0);
  assert.equal(bySpec('./in-a-string-is-not-parsed-by-a-comment-rule').length, 0);
});

test('fixture has nothing unresolved', () => {
  assert.equal(unresolved, 0);
});

test('without typescript: paths read by hand, unresolved counted', () => {
  const r = run('ts-no-typescript');
  const m = r.edges.filter((e) => e.from === 'src/main.ts');
  assert.equal(m.find((e) => e.spec === '@/a/x').to, 'src/a/x.ts');
  assert.equal(m.find((e) => e.spec === '@/a').to, 'src/a/index.ts');
  const missing = m.find((e) => e.spec === '@/missing');
  assert.equal(missing.to, null);
  assert.equal(missing.external, false);
  assert.equal(m.find((e) => e.spec === './nope').external, false);
  assert.equal(m.find((e) => e.spec === 'lodash').external, true);
  assert.equal(r.unresolved, 2);
});

test('monorepo: per-package tsconfig, extends, solution config, workspace packages', () => {
  const r = run('ts-monorepo');
  const m = r.edges.filter((e) => e.from === 'packages/app/src/main.ts');
  const to = (s) => m.find((e) => e.spec === s);
  assert.equal(to('./util').to, 'packages/app/src/util.ts');
  assert.equal(to('@org/lib').to, 'packages/lib/src/index.ts');
  assert.equal(to('@org/lib').external, false);
  assert.equal(to('@org/lib/extra').to, 'packages/lib/src/extra.ts');
  assert.equal(to('@base/thing').to, 'packages/shared/src/thing.ts');
  assert.equal(r.edges.find((e) => e.spec === '@/extra').to, 'packages/lib/src/extra.ts');
  assert.equal(r.edges.find((e) => e.spec === '@t/b').to, 'packages/tools/src/b.ts');
  for (const s of ['node:fs', 'fs/promises', 'left-pad']) assert.equal(to(s).external, true, s);
  for (const s of ['#unknown', '@/nothing', 'not-declared']) {
    assert.equal(to(s).to, null, s);
    assert.equal(to(s).external, false, s);
  }
  assert.equal(r.unresolved, 3);
});
