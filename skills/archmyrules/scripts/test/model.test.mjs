import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readModel, renderDoc, ruleAnchor } from '../model.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'archmyrules.mjs');

const mods = (n, prefix = 'src') =>
  Array.from({ length: n }, (_, i) => ({ name: `m${i}`, path: `${prefix}/g${i % 4}/m${i}`, publicApi: [`${prefix}/g${i % 4}/m${i}/index.ts`] }));

const model = (modules = mods(3)) => ({
  archmyrules: 1,
  status: 'draft',
  sections: [{
    root: 'frontend',
    stack: 'ts',
    packages: [{ name: 'app', path: 'frontend' }],
    layers: [{ name: 'api', paths: ['src/api'], mayDependOn: ['service'] }, { name: 'service', paths: ['src/service'], mayDependOn: [] }],
    modules: [...modules, { name: 'multi', path: 'src/a', paths: ['src/a', 'src/b'], publicApi: [] }],
    rules: [{
      id: 'orders-no-billing-internals', kind: 'boundary', text: 'Orders must not import billing internals | ever',
      reason: 'Billing owns its tables.', tool: 'dependency-cruiser', source: 'inferred',
      violations: [{ from: 'src/orders/a.ts', to: 'src/billing/internal/db.ts', line: 3 }],
    }],
    conflicts: [{ doc: 'docs/adr/0007.md', says: 'api is free', code: 'api is imported by service' }],
  }],
});

test('round trip: readModel(renderDoc(m)) deep-equals m', () => {
  const m = model();
  assert.deepEqual(readModel(renderDoc(m)), m);
});

test('frontmatter carries the status; no em dash; modules table lists all paths as dir/**', () => {
  const md = renderDoc(model());
  assert.match(md, /^---\nstatus: draft\n---\n/);
  assert.ok(!md.includes('—'));
  assert.match(md, /src\/a\/\*\*/);
  assert.match(md, /src\/b\/\*\*/);
  assert.match(md, /## frontend \(ts\)/);
  assert.match(md, /### Conflicts/);
});

test('rule id renders its anchor', () => {
  assert.equal(ruleAnchor('orders-no-billing-internals'), 'rule-orders-no-billing-internals');
  assert.match(renderDoc(model()), /<a id="rule-orders-no-billing-internals"><\/a>/);
});

test('31 modules fold into subgraphs, 30 render 30 nodes', () => {
  const nodes = (md) => (md.match(/^\s*m\d+\["/gm) ?? []).length;
  const m30 = renderDoc(model(mods(29)));
  assert.ok(!m30.includes('subgraph'));
  assert.equal(nodes(m30), 30);
  const m31 = renderDoc(model(mods(30, 'frontend')));
  assert.match(m31, /subgraph/);
  assert.ok((m31.match(/subgraph/g) ?? []).length >= 4);
});

test('two diagrams: Layers has one edge per mayDependOn entry, Modules has no edges', () => {
  const md = renderDoc(model([{ name: 'x-y.z', path: 'src/api/x', publicApi: [] }]));
  const blocks = [...md.matchAll(/```mermaid\n([\s\S]*?)```/g)].map((m) => m[1]);
  assert.equal(blocks.length, 2);
  const [layers, modules] = blocks;
  assert.equal((layers.match(/-->/g) ?? []).length, 1);
  assert.match(layers, /l0 --> l1/);
  assert.ok(!modules.includes('-->'));
  assert.match(modules, /m0\["x-y\.z"\]/);
  assert.match(md, /An arrow means: may depend on\./);
});

test('marker text inside the model survives the round trip and never shows raw in a table', () => {
  const m = model();
  m.sections[0].rules[0].reason = 'see <!-- /archmyrules:model --> and <!-- archmyrules:model --> & more';
  const md = renderDoc(m);
  assert.deepEqual(readModel(md), m);
  assert.equal(md.split('<!-- archmyrules:model -->').length, 2);
  assert.equal(md.split('<!-- /archmyrules:model -->').length, 2);
  assert.ok(!md.split('\n').some((l) => l.startsWith('| ') && l.includes('<!--')));
});

test('bad JSON gives the error; no block gives null', () => {
  const bad = '<!-- archmyrules:model -->\n```json\n{nope\n```\n<!-- /archmyrules:model -->\n';
  assert.throws(() => readModel(bad), /^Error: archmyrules: the model block is not valid JSON: .+/);
  assert.equal(readModel('# nothing'), null);
});

test('draft CLI: --model writes the doc, no --model re-renders from the block, errors exit 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'am-draft-'));
  const none = spawnSync('node', [CLI, 'draft', dir], { encoding: 'utf8' });
  assert.equal(none.status, 2);
  assert.match(none.stderr, /^archmyrules: /);
  const f = join(dir, 'm.json');
  writeFileSync(f, JSON.stringify(model()));
  const out = execFileSync('node', [CLI, 'draft', dir, '--model', f], { encoding: 'utf8' });
  assert.match(out, /^wrote docs\/architecture\.md \(status: draft\)\n/);
  const doc = join(dir, 'docs', 'architecture.md');
  const first = readFileSync(doc, 'utf8');
  writeFileSync(doc, first.replace('status": "draft"', 'status": "confirmed"'));
  execFileSync('node', [CLI, 'draft', dir]);
  assert.match(readFileSync(doc, 'utf8'), /^---\nstatus: confirmed\n---\n/);
  writeFileSync(f, '{bad');
  const bad = spawnSync('node', [CLI, 'draft', dir, '--model', f], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /not valid JSON/);
});

test('draft CLI: edits outside the block refuse with exit 3 unless --force', () => {
  const dir = mkdtempSync(join(tmpdir(), 'am-draft-'));
  const f = join(dir, 'm.json');
  writeFileSync(f, JSON.stringify(model()));
  execFileSync('node', [CLI, 'draft', dir, '--model', f]);
  const doc = join(dir, 'docs', 'architecture.md');
  const edited = readFileSync(doc, 'utf8') + '\nMy own notes.\n';
  writeFileSync(doc, edited);
  const r = spawnSync('node', [CLI, 'draft', dir, '--model', f], { encoding: 'utf8' });
  assert.equal(r.status, 3);
  assert.match(r.stderr, /edits outside the model block; rerun with --force/);
  assert.equal(readFileSync(doc, 'utf8'), edited);
  execFileSync('node', [CLI, 'draft', dir, '--model', f, '--force']);
  assert.ok(!readFileSync(doc, 'utf8').includes('My own notes.'));
  execFileSync('node', [CLI, 'draft', dir, '--model', f]);
});

test('draft CLI guard protects only text outside the block', () => {
  const dir = mkdtempSync(join(tmpdir(), 'am-draft-'));
  const f = join(dir, 'm.json');
  writeFileSync(f, JSON.stringify(model()));
  execFileSync('node', [CLI, 'draft', dir, '--model', f]);
  const doc = join(dir, 'docs', 'architecture.md');
  const run = () => spawnSync('node', [CLI, 'draft', dir], { encoding: 'utf8' });
  // block-only edit: new reason shows up in the table, no --force needed
  writeFileSync(doc, readFileSync(doc, 'utf8').replace('"reason": "Billing owns its tables."', '"reason": "Changed reason."'));
  assert.equal(run().status, 0);
  assert.match(readFileSync(doc, 'utf8'), /\| Changed reason\. \|/);
  // status-only change in the block: frontmatter follows
  writeFileSync(doc, readFileSync(doc, 'utf8').replace('"status": "draft"', '"status": "confirmed"'));
  assert.equal(run().status, 0);
  assert.match(readFileSync(doc, 'utf8'), /^---\nstatus: confirmed\n---\n/);
  // table edit refuses and leaves the file alone
  const edited = readFileSync(doc, 'utf8').replace('Changed reason.', 'Hand edit.');
  writeFileSync(doc, edited);
  const r = run();
  assert.equal(r.status, 3);
  assert.equal(readFileSync(doc, 'utf8'), edited);
  // a doc without the hash line counts as edited
  writeFileSync(doc, edited.replace(/<!-- archmyrules:views[^\n]*\n/, ''));
  assert.equal(run().status, 3);
});

test('hash line is ignored by readModel; round trip stays exact', () => {
  const m = model();
  const md = renderDoc(m);
  assert.match(md, /<!-- archmyrules:views sha256=[0-9a-f]{64} -->\n<!-- archmyrules:model -->/);
  assert.deepEqual(readModel(md), m);
});

test('draft and drift CLI --doc: write and read the model at another path, leave a team docs/architecture.md alone', () => {
  const dir = mkdtempSync(join(tmpdir(), 'am-doc-'));
  mkdirSync(join(dir, 'docs'), { recursive: true });
  const team = join(dir, 'docs', 'architecture.md');
  writeFileSync(team, '# Our architecture\n\nWritten by the team.\n');
  const f = join(dir, 'm.json');
  writeFileSync(f, JSON.stringify(model()));
  const out = execFileSync('node', [CLI, 'draft', dir, '--model', f, '--doc', 'docs/architecture/model.md'], { encoding: 'utf8' });
  assert.match(out, /^wrote docs\/architecture\/model\.md \(status: draft\)\n/);
  assert.equal(readFileSync(team, 'utf8'), '# Our architecture\n\nWritten by the team.\n');
  const doc = join(dir, 'docs', 'architecture', 'model.md');
  assert.deepEqual(readModel(readFileSync(doc, 'utf8')), model());
  // re-render from the block at --doc; the guard applies to that file
  writeFileSync(doc, readFileSync(doc, 'utf8').replace('"status": "draft"', '"status": "confirmed"'));
  execFileSync('node', [CLI, 'draft', dir, '--doc', 'docs/architecture/model.md']);
  assert.match(readFileSync(doc, 'utf8'), /^---\nstatus: confirmed\n---\n/);
  writeFileSync(doc, readFileSync(doc, 'utf8') + '\nHand edit.\n');
  assert.equal(spawnSync('node', [CLI, 'draft', dir, '--doc', 'docs/architecture/model.md'], { encoding: 'utf8' }).status, 3);
  // drift reads the same path; the team doc has no block
  assert.equal(spawnSync('node', [CLI, 'drift', dir], { encoding: 'utf8' }).status, 2);
  const d = spawnSync('node', [CLI, 'drift', dir, '--doc', 'docs/architecture/model.md'], { encoding: 'utf8' });
  assert.equal(d.status, 0, d.stderr);
  assert.ok(Array.isArray(JSON.parse(d.stdout).uncovered));
  // a path outside the project is refused
  const bad = spawnSync('node', [CLI, 'draft', dir, '--model', f, '--doc', '../x.md'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /inside the project/);
});
