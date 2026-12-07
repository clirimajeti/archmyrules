import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { directions, layerProposals, boundaryProposals, moduleCycles, layerOrder, skipProposal, isolationProposal } from '../count.mjs';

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

test('full: a pair with 25 against edges lists all 25 in violations; without full, evidence stays at 20 and no violations', () => {
  const dirs = directions([...mk('web', 'app', 100), ...mk('app', 'web', 25)], layerOf);
  const [plain] = layerProposals(dirs, layers);
  assert.equal(plain.evidence.length, 20);
  assert.equal('violations' in plain, false);
  const [full] = layerProposals(dirs, layers, { full: true });
  assert.equal(full.evidence.length, 20);
  assert.equal(full.violations.length, 25);
  assert.deepEqual(full.violations[24], { from: 'app/f24.ts', to: 'web/g24.ts', line: 25 });
});

test('full: boundary proposals list every internal import', () => {
  const modules = [
    { name: 'billing', path: 'src/billing', paths: ['src/billing'], publicApi: ['src/billing/index.ts'] },
    { name: 'orders', path: 'src/orders', paths: ['src/orders'], publicApi: [] },
  ];
  const edges = Array.from({ length: 25 }, (_, i) => ({ from: 'src/orders/a.ts', to: `src/billing/db${i}.ts`, line: i + 1 }));
  assert.equal(boundaryProposals(edges, modules)[0].evidence.length, 20);
  assert.equal('violations' in boundaryProposals(edges, modules)[0], false);
  assert.equal(boundaryProposals(edges, modules, { full: true })[0].violations.length, 25);
});

test('count CLI --full: a 3-module cycle lists its edges; without --full the output has no cycleEdges', () => {
  const root = mkdtempSync(join(tmpdir(), 'amr-full-'));
  const w = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s); };
  w('src/features/a/index.ts', "import '../b/index'\n");
  w('src/features/b/index.ts', "import '../c/index'\n");
  w('src/features/c/index.ts', "export {};\nimport '../a/index'\n");
  w('src/features/d/index.ts', "import '../a/index'\n");
  const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'archmyrules.mjs');
  const plain = JSON.parse(execFileSync('node', [cli, 'count', root], { encoding: 'utf8' }));
  assert.deepEqual(plain.sections[0].cycles, [['src/features/a', 'src/features/b', 'src/features/c']]);
  assert.equal('cycleEdges' in plain.sections[0], false);
  const full = JSON.parse(execFileSync('node', [cli, 'count', root, '--full'], { encoding: 'utf8' }));
  const s = full.sections[0];
  assert.deepEqual(s.cycles, plain.sections[0].cycles);
  assert.deepEqual(s.cycleEdges, [[
    { from: 'src/features/a/index.ts', to: 'src/features/b/index.ts', line: 1 },
    { from: 'src/features/b/index.ts', to: 'src/features/c/index.ts', line: 1 },
    { from: 'src/features/c/index.ts', to: 'src/features/a/index.ts', line: 2 },
  ]]);
  assert.deepEqual(full.cycleEdges, []);
});

test('count CLI --full: package cycles carry their cross-package edges', () => {
  const root = mkdtempSync(join(tmpdir(), 'amr-fullpkg-'));
  const w = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s); };
  w('package.json', '{"workspaces":["packages/*"]}');
  w('packages/a/package.json', '{"name":"a"}');
  w('packages/b/package.json', '{"name":"b"}');
  w('packages/a/src/x.ts', "import '../../b/src/y'\n");
  w('packages/b/src/y.ts', "import '../../a/src/x'\n");
  const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'archmyrules.mjs');
  const out = JSON.parse(execFileSync('node', [cli, 'count', root, '--full'], { encoding: 'utf8' }));
  assert.deepEqual(out.cycles, [['packages/a', 'packages/b']]);
  assert.deepEqual(out.cycleEdges, [[
    { from: 'packages/a/src/x.ts', to: 'packages/b/src/y.ts', line: 1 },
    { from: 'packages/b/src/y.ts', to: 'packages/a/src/x.ts', line: 1 },
  ]]);
});

const L3 = [{ name: 'web', paths: ['web'] }, { name: 'application', paths: ['app'] }, { name: 'infrastructure', paths: ['infra'] }];
const layerOf3 = (f) => (f.startsWith('web/') ? 'web' : f.startsWith('app/') ? 'application' : f.startsWith('infra/') ? 'infrastructure' : null);
const order3 = ['web', 'application', 'infrastructure'];
const adjacent = (n) => [...mk('web', 'app', n / 2), ...mk('app', 'infra', n / 2)];
const skips = (n) => Array.from({ length: n }, (_, i) => ({ from: `web/s${i}.ts`, to: `infra/t${i}.ts`, line: i + 1 }));
const proposals3 = (edges) => layerProposals(directions(edges, layerOf3), L3);

test('skipProposal: 40 adjacent and 1 skip edge is a rule with 1 evidence edge', () => {
  const p = skipProposal([...adjacent(40), ...skips(1)], layerOf3, order3);
  assert.deepEqual([p.kind, p.from, p.to, p.follow, p.against, p.status], ['skip', 'web', 'infrastructure', 40, 1, 'rule']);
  assert.equal(p.evidence.length, 1);
  assert.deepEqual(p.evidence[0], { from: 'web/s0.ts', to: 'infra/t0.ts', line: 1 });
  assert.equal('violations' in p, false);
});

test('skipProposal: 40 adjacent and 6 skip edges (0.87) is a question', () => {
  assert.equal(skipProposal([...adjacent(40), ...skips(6)], layerOf3, order3).status, 'ask');
});

test('skipProposal: fewer than 3 layers gives null', () => {
  assert.equal(skipProposal(mk('web', 'app', 5), layerOf3, ['web', 'application']), null);
});

test('skipProposal ignores upward, unresolved and external edges; --full lists every skip edge', () => {
  const noise = [...mk('app', 'web', 3), { from: 'web/x.ts', to: null, line: 1 }, { from: 'web/x.ts', to: 'infra/z.ts', external: true, line: 2 }];
  const edges = [...adjacent(40), ...noise, ...skips(25)];
  const plain = skipProposal(edges, layerOf3, order3);
  assert.deepEqual([plain.follow, plain.against, plain.evidence.length, 'violations' in plain], [40, 25, 20, false]);
  const full = skipProposal(edges, layerOf3, order3, { full: true });
  assert.equal(full.violations.length, 25);
  assert.equal(full.evidence.length, 20);
});

test('layerOrder: a chain gives the order, a cycle or a gap gives null', () => {
  assert.deepEqual(layerOrder(proposals3(adjacent(40))), order3);
  assert.deepEqual(layerOrder(proposals3([...adjacent(40), ...skips(1)])), order3);
  const cycle = proposals3([...mk('web', 'app', 10), ...mk('app', 'infra', 10), ...mk('infra', 'web', 10)]);
  assert.equal(layerOrder(cycle), null);
  assert.equal(layerOrder(proposals3([...mk('web', 'app', 10), ...mk('web', 'infra', 10)])), null);
  assert.equal(layerOrder([]), null);
});

test('count CLI: layerOrder and a skip proposal; none when the layer directions form a cycle', () => {
  const run = (files) => {
    const root = mkdtempSync(join(tmpdir(), 'amr-skip-'));
    for (const [p, s] of Object.entries(files)) { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s); }
    const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'archmyrules.mjs');
    return JSON.parse(execFileSync('node', [cli, 'count', root, '--full'], { encoding: 'utf8' })).sections[0];
  };
  const chain = {};
  for (let i = 0; i < 10; i++) {
    chain[`src/web/w${i}.ts`] = "import '../application/a0'\n";
    chain[`src/application/a${i}.ts`] = "import '../infrastructure/i0'\n";
    chain[`src/infrastructure/i${i}.ts`] = 'export {};\n';
  }
  chain['src/web/skip.ts'] = "import '../infrastructure/i1'\n";
  const s = run(chain);
  assert.deepEqual(s.layerOrder, ['web', 'application', 'infrastructure']);
  const skip = s.proposals.find((p) => p.kind === 'skip');
  assert.deepEqual([skip.from, skip.to, skip.follow, skip.against, skip.status], ['web', 'infrastructure', 20, 1, 'rule']);
  assert.equal(skip.violations.length, 1);
  const cyc = run({ 'src/web/a.ts': "import '../application/a'\n", 'src/application/a.ts': "import '../infrastructure/a'\n", 'src/infrastructure/a.ts': "import '../web/a'\n" });
  assert.equal(cyc.layerOrder, null);
  assert.equal(cyc.proposals.some((p) => p.kind === 'skip'), false);
});

test('skipProposal --full: pairs split the skip edges on a 4-layer chain, zero-violation pairs included', () => {
  const order = ['a', 'b', 'c', 'd'];
  const lo = (f) => f[0];
  const e = (from, to, n) => Array.from({ length: n }, (_, i) => ({ from: `${from}/f${i}.ts`, to: `${to}/g${i}.ts`, line: i + 1 }));
  const edges = [...e('a', 'b', 30), ...e('b', 'c', 30), ...e('c', 'd', 30), ...e('a', 'c', 2), ...e('a', 'd', 1)];
  assert.equal('pairs' in skipProposal(edges, lo, order), false);
  const p = skipProposal(edges, lo, order, { full: true });
  assert.deepEqual([p.follow, p.against, p.violations.length], [90, 3, 3]);
  assert.deepEqual(p.pairs.map((x) => [x.from, x.to, x.violations.length]), [['a', 'c', 2], ['a', 'd', 1], ['b', 'd', 0]]);
  assert.deepEqual(p.pairs[1].violations, [{ from: 'a/f0.ts', to: 'd/g0.ts', line: 1 }]);
});

test('skipProposal is capped at ask when the order uses an ask pair', () => {
  const edges = [...adjacent(40), ...skips(1)];
  assert.equal(skipProposal(edges, layerOf3, order3).status, 'rule');
  assert.equal(skipProposal(edges, layerOf3, order3, { capAsk: true }).status, 'ask');
  assert.equal(skipProposal([...adjacent(40), ...skips(20)], layerOf3, order3, { capAsk: true }).status, 'none');
});

test('count CLI: an ask layer pair caps the skip proposal at ask', () => {
  const root = mkdtempSync(join(tmpdir(), 'amr-cap-'));
  const files = {};
  for (let i = 0; i < 30; i++) {
    files[`src/web/w${i}.ts`] = "import '../application/a0'\n";
    files[`src/application/a${i}.ts`] = "import '../infrastructure/i0'\n";
    files[`src/infrastructure/i${i}.ts`] = 'export {};\n';
  }
  for (let i = 0; i < 4; i++) files[`src/application/back${i}.ts`] = "import '../web/w0'\n";
  files['src/web/skip.ts'] = "import '../infrastructure/i1'\n";
  for (const [p, s] of Object.entries(files)) { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s); }
  const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'archmyrules.mjs');
  const sec = JSON.parse(execFileSync('node', [cli, 'count', root], { encoding: 'utf8' })).sections[0];
  assert.equal(sec.proposals.find((p) => p.from === 'web' && p.to === 'application').status, 'ask');
  assert.equal(sec.proposals.find((p) => p.kind === 'skip').status, 'ask');
});

test('isolationProposal: modules without a public API; imports into shared follow, into another such module are against', () => {
  const modules = [
    { name: 'a', path: 'src/module/a', publicApi: [] },
    { name: 'b', path: 'src/module/b', publicApi: [] },
    { name: 'c', path: 'src/module/c', publicApi: ['src/module/c/index.ts'] },
  ];
  const e = (from, to) => ({ from, to, line: 1 });
  const edges = [
    ...Array.from({ length: 19 }, () => e('src/module/a/x.ts', 'src/shared/u.ts')),
    e('src/module/a/x.ts', 'src/module/b/y.ts'),
    e('src/module/a/x.ts', 'src/module/a/z.ts'),
    e('src/module/a/x.ts', 'src/module/c/index.ts'),
    e('src/app/m.ts', 'src/module/a/x.ts'),
    { from: 'src/module/b/y.ts', to: null, line: 2 },
  ];
  const p = isolationProposal(edges, modules, 'src/module', { full: true });
  assert.equal(p.kind, 'isolation');
  assert.equal(p.to, 'src/module');
  assert.equal(p.follow, 19);
  assert.equal(p.against, 1);
  assert.equal(p.status, 'rule');
  assert.deepEqual(p.violations, [{ from: 'src/module/a/x.ts', to: 'src/module/b/y.ts', line: 1 }]);
  assert.equal(isolationProposal(edges, modules.slice(1), 'src/module'), null);
});
