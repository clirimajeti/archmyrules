import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findPython, scanPython } from '../scan-python.mjs';

const root = fileURLToPath(new URL('./fixtures/python/', import.meta.url));
const py = findPython(root);
const have = spawnSync(py, ['--version']).status === 0;
const opts = have ? {} : { skip: 'no Python interpreter found (.venv, venv, python3, python)' };

test('python scan', opts, () => {
  const { edges, unresolved } = scanPython(root);
  const api = edges.filter((e) => e.from === 'shop/orders/api.py');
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
  assert.equal(unresolved, 1);
});
