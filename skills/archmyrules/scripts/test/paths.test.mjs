import test from 'node:test';
import assert from 'node:assert/strict';
import { toPosix } from '../paths.mjs';

test('toPosix converts backslashes', () => {
  assert.equal(toPosix('src\\a\\b.ts'), 'src/a/b.ts');
});
