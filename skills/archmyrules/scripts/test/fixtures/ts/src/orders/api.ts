import { x } from '@/billing/internal/db';
import type { T } from './t';
import React from 'react';
// import { gone } from './commented-out';
import { y } from './a'; // trailing comment keeps the import
/* import { gone2 } from './block-commented'; */
export * from './a';
export { b } from './b';
import { s } from '@stub/only';
const note = "import { nope } from './in-a-string-is-not-parsed-by-a-comment-rule'"; // http://example.com
export async function f() {
  const m = await import('./lazy');
  const c = require('./cjs');
  return [x, m, c, React, y, s, note];
}
