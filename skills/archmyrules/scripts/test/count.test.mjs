import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { directions, layerProposals, boundaryProposals, moduleCycles } from '../count.mjs';

const layers = [{ name: 'web', paths: ['web'] }, { name: 'application', paths: ['app'] }];
const mk = (from, to, n) => Array.from({ length: n }, (_, i) => ({ from: `${from}/f${i}.ts`, to: `${to}/g${i}.ts`, line: i + 1 }));
const layerOf = (f) => (f.startsWith('web/') ? 'web' : f.startsWith('app/') ? 'application' : null);
const propose = (fwd, back) => layerProposals(directions([...mk('web', 'app', fwd), ...mk('app', 'web', back)], layerOf), layers);

test('96/4 is a rule with 4 evidence edges', () => {
  const [p] = propose(96, 4);
  assert.equal(p.share, 0.96);
  assert.equal(p.status, 'rule');
  assert.equal(p.evidence.length, 4);
  assert.deepEqual([p.from, p.to, p.follow, p.against], ['web', 'application', 96, 4]);
});

test('thresholds: 90/10 ask, 70/30 none, 95/5 rule, 80/20 ask', () => {
  assert.equal(propose(90, 10)[0].status, 'ask');
  assert.equal(propose(70, 30)[0].status, 'none');
  assert.equal(propose(95, 5)[0].status, 'rule');
  assert.equal(propose(80, 20)[0].status, 'ask');
});

test('mostly reverse direction is oriented along the majority; no edges is skipped', () => {
  const [p] = propose(4, 96);
  assert.deepEqual([p.from, p.to, p.status], ['application', 'web', 'rule']);
  assert.deepEqual(propose(0, 0), []);
});

test('evidence is capped at 20', () => {
  assert.equal(propose(10, 30)[0].evidence.length, 10);
  assert.equal(layerProposals(directions([...mk('web', 'app', 100), ...mk('app', 'web', 30)], layerOf), layers)[0].evidence.length, 20);
});

test('moduleCycles finds a->b->c->a and ignores d->a and file cycles inside a module', () => {
  const e = (from, to) => ({ from: `${from}/x.ts`, to: `${to}/y.ts`, line: 1 });
  const g = (f) => f.split('/')[0];
  assert.deepEqual(moduleCycles(directions([e('a', 'b'), e('b', 'c'), e('c', 'a'), e('d', 'a')], g)), [['a', 'b', 'c']]);
  assert.deepEqual(moduleCycles(directions([e('a', 'a'), { from: 'a/y.ts', to: 'a/x.ts', line: 2 }], g)), []);
});

test('directions skips unresolved and external edges', () => {
  const edges = [{ from: 'a/x.ts', to: null, line: 1 }, { from: 'a/x.ts', to: null, external: true, line: 2 }, { from: 'a/x.ts', to: 'b/y.ts', line: 3 }];
  assert.deepEqual(directions(edges, (f) => f[0]).map((d) => [d.from, d.to, d.count]), [['a', 'b', 1]]);
});

test('boundaryProposals counts public vs internal and skips modules without a public API', () => {
  const modules = [
    { name: 'billing', path: 'src/billing', paths: ['src/billing'], publicApi: ['src/billing/index.ts'] },
    { name: 'orders', path: 'src/orders', paths: ['src/orders'], publicApi: [] },
  ];
  const edges = [
    { from: 'src/orders/a.ts', to: 'src/billing/index.ts', line: 1 },
    { from: 'src/orders/a.ts', to: 'src/billing/db.ts', line: 2 },
    { from: 'src/billing/index.ts', to: 'src/orders/a.ts', line: 3 },
  ];
  const ps = boundaryProposals(edges, modules);
  assert.equal(ps.length, 1);
  assert.deepEqual([ps[0].kind, ps[0].to, ps[0].follow, ps[0].against, ps[0].status], ['boundary', 'src/billing', 1, 1, 'none']);
  assert.deepEqual(ps[0].evidence, [{ from: 'src/orders/a.ts', to: 'src/billing/db.ts', line: 2 }]);
});

test('count CLI: sections, noPublicApi, package cycles', () => {
  const root = mkdtempSync(join(tmpdir(), 'amr-count-'));
  const w = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s); };
  w('package.json', '{"workspaces":["packages/*"]}');
  w('packages/a/package.json', '{"name":"a"}');
  w('packages/b/package.json', '{"name":"b"}');
  w('packages/a/src/features/x/index.ts', "import '../../../../b/src/features/y/index'\n");
  w('packages/a/src/features/z/q.ts', "import '../x/index'\n");
  w('packages/b/src/features/y/index.ts', "import '../../../../a/src/features/x/index'\n");
  const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'archmyrules.mjs');
  const out = JSON.parse(execFileSync('node', [cli, 'count', root], { encoding: 'utf8' }));
  assert.deepEqual(out.sections.map((s) => s.root), ['packages/a', 'packages/b']);
  assert.deepEqual(out.sections[0].noPublicApi, ['packages/a/src/features/z']);
  assert.deepEqual(out.cycles, [['packages/a', 'packages/b']]);
  assert.equal(out.sections[0].unresolved, 0);
});

test('a layer pair with edges only in the reverse direction is oriented the other way', () => {
  const [p] = propose(0, 5);
  assert.deepEqual([p.from, p.to, p.follow, p.against, p.share, p.status, p.evidence.length], ['application', 'web', 5, 0, 1, 'rule', 0]);
});

test('count CLI end to end: layers, modules, proposals, noPublicApi', () => {
  const root = mkdtempSync(join(tmpdir(), 'amr-e2e-'));
  const w = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s); };
  w('src/features/orders/index.ts', 'export {};\n');
  w('src/features/orders/web/a.ts', "import '../repository/r'\n");
  w('src/features/orders/repository/r.ts', 'export {};\n');
  w('src/features/billing/web/b.ts', "import '../repository/r'\nimport '../../orders/repository/r'\n");
  w('src/features/billing/repository/r.ts', 'export {};\n');
  const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'archmyrules.mjs');
  const out = JSON.parse(execFileSync('node', [cli, 'count', root], { encoding: 'utf8' }));
  assert.equal(out.sections.length, 1);
  const s = out.sections[0];
  assert.equal(s.stack, 'ts');
  assert.deepEqual(s.modules.map((m) => m.name), ['billing', 'orders']);
  assert.deepEqual(s.layers.map((l) => l.name), ['web', 'infrastructure']);
  const layer = s.proposals.find((p) => p.kind === 'layer');
  assert.deepEqual([layer.from, layer.to, layer.follow, layer.against, layer.status], ['web', 'infrastructure', 3, 0, 'rule']);
  const boundary = s.proposals.filter((p) => p.kind === 'boundary');
  assert.equal(boundary.length, 1);
  assert.deepEqual([boundary[0].to, boundary[0].follow, boundary[0].against], ['src/features/orders', 0, 1]);
  assert.deepEqual(s.noPublicApi, ['src/features/billing']);
  assert.deepEqual(s.packageDirections, []);
  assert.deepEqual(out.cycles, []);
});
