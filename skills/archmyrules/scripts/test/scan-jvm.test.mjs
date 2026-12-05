import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { listFiles } from '../paths.mjs';
import { scanJvm } from '../scan-jvm.mjs';

const root = fileURLToPath(new URL('./fixtures/jvm/', import.meta.url));
const edges = scanJvm(root, listFiles(root, ['.java', '.kt']));
const from = (f) => edges.filter((e) => e.from === f);

test('resolves by declared package, not folder', () => {
  const e = from('src/main/kotlin/x/Order.kt').find((x) => x.line === 3);
  assert.deepEqual(e, { from: 'src/main/kotlin/x/Order.kt', to: 'src/main/kotlin/y/Billing.kt', spec: 'com.shop.billing.internal.Ledger', line: 3, kind: 'import', external: false });
});

test('external import has to null', () => {
  const e = from('src/main/kotlin/x/Order.kt').find((x) => x.line === 4);
  assert.equal(e.external, true);
  assert.equal(e.to, null);
});

test('wildcard resolves to every file of the package', () => {
  const tos = from('src/main/kotlin/x/Wild.kt').map((e) => e.to).sort();
  assert.deepEqual(tos, ['src/main/kotlin/y/Billing.kt', 'src/main/kotlin/y/Other.kt']);
});

test('java static import resolves to the type file', () => {
  const e = from('src/main/java/z/Poster.java')[0];
  assert.equal(e.to, 'src/main/kotlin/y/Billing.kt');
  assert.equal(e.external, false);
});

test('CLI scan prints stacks, edges, unresolved; exit 2 on missing dir', async () => {
  const { spawnSync } = await import('node:child_process');
  const cli = fileURLToPath(new URL('../archmyrules.mjs', import.meta.url));
  const ok = spawnSync(process.execPath, [cli, 'scan', root], { encoding: 'utf8' });
  assert.equal(ok.status, 0);
  const out = JSON.parse(ok.stdout);
  assert.deepEqual(out.stacks, ['jvm']);
  assert.equal(out.unresolved, 1);
  const bad = spawnSync(process.execPath, [cli, 'scan', root + 'nope'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /not found/);
});

test('trailing comments do not drop imports', () => {
  const e = from('src/main/kotlin/x/Misc.kt');
  assert.equal(e.find((x) => x.line === 6).to, 'src/main/kotlin/y/Billing.kt');
  assert.equal(e.find((x) => x.line === 7).to, 'src/main/kotlin/y/Other.kt');
});

test('Kotlin top-level function import and annotated class resolve', () => {
  const e = from('src/main/kotlin/x/Misc.kt');
  assert.equal(e.find((x) => x.line === 3).to, 'src/main/kotlin/u/Util.kt');
  assert.equal(e.find((x) => x.line === 4).to, 'src/main/kotlin/u/Util.kt');
});

test('unresolvable import in a repo package is unresolved, not external', () => {
  const e = from('src/main/kotlin/x/Misc.kt').find((x) => x.line === 5);
  assert.equal(e.to, null);
  assert.equal(e.external, false);
});
