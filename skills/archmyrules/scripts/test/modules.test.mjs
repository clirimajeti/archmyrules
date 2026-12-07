import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listFiles } from '../paths.mjs';
import { findPackages, findModules, publicApi, isInternalImport, findLayers } from '../modules.mjs';

const fx = (name) => fileURLToPath(new URL(`./fixtures/${name}/`, import.meta.url));
const EXTS = ['.ts', '.tsx', '.js', '.kt', '.java', '.py'];
const tmp = (files) => {
  const root = mkdtempSync(join(tmpdir(), 'arch-mod-'));
  for (const [f, c] of Object.entries(files)) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), c);
  }
  return root;
};

test('monorepo: pnpm packages and gradle subprojects with stacks', () => {
  const pkgs = findPackages(fx('monorepo'));
  assert.deepEqual(pkgs, [
    { name: 'billing', path: 'billing', stack: 'jvm' },
    { name: '@m/shared', path: 'packages/shared', stack: 'ts' },
    { name: '@m/web', path: 'packages/web', stack: 'ts' },
    { name: 'services:orders', path: 'services/orders', stack: 'jvm' },
  ]);
});

test('root given with a trailing separator or relative form is normalised', () => {
  assert.equal(findPackages(fx('monorepo') + '/../monorepo/').length, 4);
});

test('package.json workspaces, nx project.json, maven modules, gradle groovy include', () => {
  const root = tmp({
    'package.json': '{"workspaces":["apps/*"]}', 'apps/x/package.json': '{}',
    'nx.json': '{}', 'libs/l/project.json': '{"name":"lib-l"}',
    'pom.xml': '<project><modules><module>core</module><module>web</module></modules></project>', 'core/pom.xml': '<project/>',
    'settings.gradle': "include 'g1', ':g2:sub'\n", 'g1/build.gradle': '', 'g2/sub/build.gradle': '',
  });
  const got = Object.fromEntries(findPackages(root).map((p) => [p.path, `${p.name}|${p.stack}`]));
  assert.equal(got['apps/x'], 'x|ts');
  assert.equal(got['libs/l'], 'lib-l|ts');
  assert.equal(got.core, 'core|jvm');
  assert.equal(got.web, 'web|jvm');
  assert.equal(got.g1, 'g1|jvm');
  assert.equal(got['g2/sub'], 'g2:sub|jvm');
});

test('no workspace gives one package at the root named after the directory', () => {
  const root = tmp({ 'src/a.ts': '' });
  const pkgs = findPackages(root);
  assert.equal(pkgs.length, 1);
  assert.equal(pkgs[0].path, '');
  assert.equal(pkgs[0].name, root.split(/[\\/]/).pop());
});

test('src/features gives two modules, not guessed', () => {
  const root = fx('modules-ts');
  const r = findModules({ name: 'p', path: '', stack: 'ts' }, listFiles(root, EXTS));
  assert.equal(r.root, 'src/features');
  assert.equal(r.guessed, false);
  assert.deepEqual(r.modules.map((m) => [m.name, m.path, m.publicApi]), [
    ['billing', 'src/features/billing', ['src/features/billing/index.ts']],
    ['orders', 'src/features/orders', ['src/features/orders/index.ts']],
  ]);
});

test('flat src gives one module per folder, guessed', () => {
  const root = fx('flat');
  const r = findModules({ name: 'p', path: '', stack: 'ts' }, listFiles(root, EXTS));
  assert.deepEqual(r.modules.map((m) => m.name), ['a', 'b', 'c']);
  assert.equal(r.guessed, true);
  assert.equal(r.root, 'src');
});

test('package path scopes the files and module paths stay repo-relative', () => {
  const files = ['pk/src/modules/a/index.ts', 'pk/src/modules/b/x.ts', 'other/src/modules/z/x.ts'];
  const r = findModules({ name: 'pk', path: 'pk', stack: 'ts' }, files);
  assert.equal(r.root, 'pk/src/modules');
  assert.deepEqual(r.modules.map((m) => m.path), ['pk/src/modules/a', 'pk/src/modules/b']);
});

test('jvm modules are the children of the base package', () => {
  const files = [
    'src/main/kotlin/com/acme/orders/api/OrderApi.kt', 'src/main/kotlin/com/acme/orders/Impl.kt',
    'src/main/kotlin/com/acme/billing/Billing.kt', 'src/main/kotlin/com/acme/billing/Other.kt',
  ];
  const r = findModules({ name: 'p', path: '', stack: 'jvm' }, files);
  assert.equal(r.root, 'src/main/kotlin/com/acme');
  assert.equal(r.guessed, false);
  const by = Object.fromEntries(r.modules.map((m) => [m.name, m.publicApi]));
  assert.deepEqual(by.orders, ['src/main/kotlin/com/acme/orders/api/OrderApi.kt']);
  assert.deepEqual(by.billing, ['src/main/kotlin/com/acme/billing/Billing.kt', 'src/main/kotlin/com/acme/billing/Other.kt']);
});

test('publicApi: java without api package has none, python uses __init__.py', () => {
  assert.deepEqual(publicApi({ path: 'a/m' }, 'jvm', ['a/m/X.java']), []);
  assert.deepEqual(publicApi({ path: 'a/m' }, 'python', ['a/m/__init__.py', 'a/m/x.py']), ['a/m/__init__.py']);
  assert.deepEqual(publicApi({ path: 'a/m' }, 'ts', ['a/m/index.tsx', 'a/m/sub/index.ts']), ['a/m/index.tsx']);
});

test('internal import: public entry is fine, deep file is internal', () => {
  const files = ['src/orders/x.ts', 'src/billing/index.ts', 'src/billing/db/q.ts'];
  const { modules } = findModules({ name: 'p', path: '', stack: 'ts' }, files);
  const e = (from, to) => ({ from, to, spec: '', line: 1, kind: 'import', external: false });
  assert.equal(isInternalImport(e('src/orders/x.ts', 'src/billing/index.ts'), modules), false);
  assert.equal(isInternalImport(e('src/orders/x.ts', 'src/billing/db/q.ts'), modules), true);
  assert.equal(isInternalImport(e('src/billing/index.ts', 'src/billing/db/q.ts'), modules), false);
  assert.equal(isInternalImport(e('src/orders/x.ts', null), modules), false);
});

test('layers from folder names', () => {
  const files = ['src/orders/web/OrderController.kt', 'src/orders/repository/OrderRepo.kt', 'src/orders/Misc.kt'];
  assert.deepEqual(findLayers({ name: 'p', path: '', stack: 'jvm' }, files), [
    { name: 'web', paths: ['src/orders/web'] },
    { name: 'infrastructure', paths: ['src/orders/repository'] },
  ]);
});

test('gradle includeBuild and includeFlat are not subprojects; missing dirs are dropped', () => {
  const root = tmp({
    'settings.gradle.kts': 'pluginManagement { includeBuild("build-logic") }\nincludeFlat("flat")\ninclude("app", "ghost")\n',
    'build-logic/x.kts': '', 'app/A.kt': '',
  });
  assert.deepEqual(findPackages(root).map((p) => p.path), ['app']);
});

test('packages/** only yields dirs with a manifest and drops nested ones', () => {
  const root = tmp({
    'pnpm-workspace.yaml': 'packages:\n  - "packages/**"\n',
    'packages/a/package.json': '{}', 'packages/a/src/x.ts': '', 'packages/a/nested/package.json': '{}', 'packages/b/package.json': '{}',
  });
  assert.deepEqual(findPackages(root).map((p) => p.path), ['packages/a', 'packages/b']);
});

test('mixed java and kotlin trees merge into one module with both paths', () => {
  const files = [
    'src/main/java/com/a/orders/O.java', 'src/main/java/com/a/orders/api/OApi.java', 'src/main/java/com/a/billing/B.java',
    'src/main/kotlin/com/a/orders/K.kt', 'src/main/kotlin/com/a/shipping/S.kt',
  ];
  const r = findModules({ name: 'p', path: '', stack: 'jvm' }, files);
  assert.deepEqual(r.modules.map((m) => m.name), ['billing', 'orders', 'shipping']);
  const o = r.modules.find((m) => m.name === 'orders');
  assert.deepEqual(o.paths, ['src/main/java/com/a/orders', 'src/main/kotlin/com/a/orders']);
  assert.equal(o.path, o.paths[0]);
  assert.deepEqual(o.publicApi, ['src/main/java/com/a/orders/api/OApi.java', 'src/main/kotlin/com/a/orders/K.kt']);
  const e = (from, to) => ({ from, to, spec: '', line: 1, kind: 'import', external: false });
  assert.equal(isInternalImport(e('src/main/kotlin/com/a/shipping/S.kt', 'src/main/java/com/a/orders/O.java'), r.modules), true);
  assert.equal(isInternalImport(e('src/main/java/com/a/billing/B.java', 'src/main/kotlin/com/a/orders/K.kt'), r.modules), false);
});

test('guessed fallback descends a lone wrapper folder (src/mypkg/...)', () => {
  const files = ['src/mypkg/orders/__init__.py', 'src/mypkg/billing/__init__.py'];
  const r = findModules({ name: 'p', path: '', stack: 'python' }, files);
  assert.equal(r.root, 'src/mypkg');
  assert.equal(r.guessed, true);
  assert.deepEqual(r.modules.map((m) => m.name), ['billing', 'orders']);
});

test('src/module (singular) is a feature root; app, module and shared under src are the layers, a module\'s own api and model are not', () => {
  const files = [
    'src/app/plugin/x.ts', 'src/shared/util.ts',
    'src/module/billing/api/a.ts', 'src/module/billing/model/b.ts', 'src/module/deal/c.ts',
  ];
  const pkg = { name: 'f', path: '', stack: 'ts' };
  const found = findModules(pkg, files);
  assert.deepEqual(found.modules.map((m) => m.path), ['src/module/billing', 'src/module/deal']);
  assert.equal(found.guessed, false);
  assert.deepEqual(findLayers(pkg, files), [
    { name: 'app', paths: ['src/app'] }, { name: 'module', paths: ['src/module'] }, { name: 'shared', paths: ['src/shared'] },
  ]);
});

test('top-level layers need shared or a feature folder: src/app alone keeps the folder-name layers', () => {
  const files = ['src/app/x.ts', 'src/api/a.ts', 'src/service/s.ts'];
  assert.deepEqual(findLayers({ name: 'f', path: '', stack: 'ts' }, files).map((l) => l.name), ['web', 'application']);
});
