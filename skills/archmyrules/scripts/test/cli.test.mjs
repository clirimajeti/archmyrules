import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'archmyrules.mjs');
const run = (...args) => spawnSync('node', [CLI, ...args], { encoding: 'utf8' });

const repo = () => {
  const root = mkdtempSync(join(tmpdir(), 'amr-cli-'));
  const w = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s); };
  w('src/features/a/index.ts', "import '../b/index'\n");
  w('src/features/b/index.ts', "import '../a/index'\n");
  return root;
};

const model = { archmyrules: 1, status: 'draft', sections: [{ root: '.', stack: 'ts', packages: [], layers: [{ name: 'gone', paths: ['src/gone'] }], modules: [], rules: [] }] };

test('count: --full works before and after the directory', () => {
  const root = repo();
  for (const args of [['count', '--full', root], ['count', root, '--full']]) {
    const r = run(...args);
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    assert.ok('cycleEdges' in JSON.parse(r.stdout).sections[0], args.join(' '));
  }
});

test('draft: --model, --doc and --force work before and after the directory', () => {
  const root = repo();
  const f = join(root, 'm.json');
  writeFileSync(f, JSON.stringify(model));
  for (const args of [['draft', '--model', f, '--doc', 'docs/a.md', '--force', root], ['draft', root, '--model', f, '--doc', 'docs/a.md', '--force'], ['draft', '--doc', 'docs/a.md', root, '--model', f]]) {
    const r = run(...args);
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    assert.match(r.stdout, /wrote docs\/a\.md \(status: draft\)/);
    assert.match(readFileSync(join(root, 'docs', 'a.md'), 'utf8'), /<!-- archmyrules:model -->/);
  }
});

test('drift: --doc works before and after the directory', () => {
  const root = repo();
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'docs', 'b.md'), `<!-- archmyrules:model -->\n\`\`\`json\n${JSON.stringify({ ...model, status: 'confirmed' })}\n\`\`\`\n<!-- /archmyrules:model -->\n`);
  for (const args of [['drift', '--doc', 'docs/b.md', root], ['drift', root, '--doc', 'docs/b.md']]) {
    const r = run(...args);
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    assert.deepEqual(JSON.parse(r.stdout).deadPaths, [{ ruleOrLayer: 'gone', path: 'src/gone' }]);
  }
});

test('an unknown flag or a flag without its value gives the usage and exit 2', () => {
  const root = repo();
  for (const args of [['count', root, '--fulll'], ['draft', root, '--model'], ['drift', root, '--doc']]) {
    const r = run(...args);
    assert.equal(r.status, 2, args.join(' '));
  }
});
