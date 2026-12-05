import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findPython, scanPython } from '../scan-python.mjs';

const root = fileURLToPath(new URL('./fixtures/python/', import.meta.url));
const py = findPython(root);
const have = spawnSync(py, ['--version']).status === 0;
const opts = have ? {} : { skip: 'no Python interpreter found (.venv, venv, python3, python)' };
const result = have ? scanPython(root) : null;
const of = (f) => result.edges.filter((e) => e.from === f);

test('python scan', opts, () => {
  const api = of('shop/orders/api.py');
  const at = (l) => api.filter((e) => e.line === l);
  assert.equal(at(1)[0].external, true);
  assert.equal(at(1)[0].to, null);
  assert.deepEqual(at(2)[0], { from: 'shop/orders/api.py', to: 'shop/billing/internal/ledger.py', spec: 'shop.billing.internal', line: 2, kind: 'import', external: false });
  assert.equal(at(3)[0].to, 'shop/orders/models.py');
  assert.equal(at(4)[0].to, 'shop/billing/__init__.py');
  assert.equal(at(5)[0].to, null);
  assert.equal(at(5)[0].external, false);
  assert.equal(at(7)[0].external, true);
  assert.equal(api.filter((e) => e.line === 6).length, 0);
  assert.equal(result.unresolved, 1);
});

test('a loose script named like a stdlib module does not make the stdlib internal', opts, () => {
  const e = of('scripts/run.py')[0];
  assert.equal(e.spec, 'json');
  assert.equal(e.external, true);
  assert.equal(e.to, null);
});

test('namespace packages (no __init__.py) resolve to files', opts, () => {
  const e = of('ns/user.py');
  assert.equal(e.find((x) => x.line === 1).to, 'ns/pkg/ledger.py');
  assert.equal(e.length, 1); // bare namespace imports are not edges, not unresolved
});

test('files that do not parse are reported', opts, () => {
  assert.ok(result.warnings.some((w) => w.includes('broken.py') && w.includes('did not parse')));
});

test('pyproject.toml src layout is a source root', opts, () => {
  const lay = fileURLToPath(new URL('./fixtures/python-layout/', import.meta.url));
  const r = scanPython(lay);
  const e = r.edges.find((x) => x.from === 'lib/app/main.py');
  const tomllib = spawnSync(findPython(lay), ['-c', 'import tomllib']).status === 0;
  if (!tomllib) {
    assert.ok(r.warnings.some((w) => w.includes('tomllib')));
    return;
  }
  assert.equal(e.to, 'lib/app/util.py');
  assert.equal(r.unresolved, 0);
});
