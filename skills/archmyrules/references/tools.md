# Tools

How each architecture rule from [`SKILL.md`](../SKILL.md) step 8 is written, verified, baselined and handed to the codemyrules feedback loop, per tool.
The snippets use one example project; replace the paths, packages and ids with the model's.
Follow the syntax of the tool version the project has installed: when its docs differ from a snippet here, its docs win.
Never install a tool to try a snippet; run only what the project has installed, and add a tool only after the user's yes (SKILL.md step 7).

## Detect

| Tool | Signs it is set up |
|---|---|
| Nx | `nx.json`; `tags` in `project.json` or `"nx": { "tags": [...] }` in `package.json`; `@nx/enforce-module-boundaries` in the ESLint config |
| eslint-plugin-boundaries | `eslint-plugin-boundaries` in `package.json`; `boundaries/elements` settings and `boundaries/*` rules in the ESLint config |
| `import/no-restricted-paths` | `eslint-plugin-import` or `eslint-plugin-import-x` in `package.json`; the rule with `zones` in the ESLint config |
| dependency-cruiser | `dependency-cruiser` in `package.json`; `.dependency-cruiser.{js,cjs,mjs,ts,cts,mts,json}`; `.dependency-cruiser-known-violations.json` |
| import-linter | `import-linter` in the dev dependencies; `.importlinter`, `[importlinter]` in `setup.cfg`, or `[tool.importlinter]` in `pyproject.toml` |
| ArchUnit | `com.tngtech.archunit` in the build file; test classes with `@AnalyzeClasses` or `ArchRule`; `archunit.properties`; a freeze store folder |
| Konsist | `com.lemonappdev:konsist` in the build file; tests that call `Konsist.scopeFrom...` |
| The team's architecture tests | a test folder named `arch`, `architecture` or `archunit` (`tests/arch`, `src/test/.../architecture`) or a `test:arch` script, with tests that read imports or file paths; a home-made suite, not one of the tools above |
| Checkstyle `ImportControl` | `<module name="ImportControl">` in a Checkstyle config (`checkstyle.xml`, `config/checkstyle/`), with its `import-control*.xml` file; the `checkstyle` plugin in the build file |

The team's rules in these files are `source: 'existing'` in the model: read them, never change them.

## Which tool

The tool the project already runs first, then the workspace tool, then the import ban of the linter the project already runs, then the standard tool for the stack:

| Stack | Existing tool found | Only the linter found (no new dependency) | None found (a new dependency, needs the user's yes) |
|---|---|---|---|
| TS/JS monorepo with Nx | Nx `@nx/enforce-module-boundaries` for rules between projects | - | - |
| TS/JS | dependency-cruiser, eslint-plugin-boundaries or `import/no-restricted-paths` | ESLint [`no-restricted-imports`](#eslint-no-restricted-imports); oxlint [`no-restricted-imports`](#oxlint-no-restricted-imports) when the project lints with oxlint and not ESLint | eslint-plugin-boundaries when ESLint 9.24 or later is set up, else dependency-cruiser |
| Python | import-linter | ruff [`banned-api`](#ruff-banned-api) in a `ruff.toml` of the importing folder, when the project runs ruff | import-linter, in the dev group of `pyproject.toml` |
| Kotlin only | Konsist, ArchUnit or Checkstyle [`ImportControl`](#checkstyle-importcontrol) on the Java side | - | Konsist, `testImplementation` |
| Java or mixed JVM | ArchUnit, Konsist or Checkstyle [`ImportControl`](#checkstyle-importcontrol) | - | ArchUnit `archunit-junit5`, `testImplementation` |

- A linter's import ban is no new dependency, so it comes before a new tool.
  It matches the import text, not the file the import resolves to, so it takes a rule only when step 9 (Verify) finds exactly the rule's violations in the model; when it finds more or fewer, the rule goes to the new tool instead.
  Cycles never go to it.
  When the team already sets the same rule for some of those files, the new setting replaces theirs there.
  Where each entry names its own importing files (`import/no-restricted-paths` zones, boundaries policies), add the new entries at the end of the team's own list, after theirs, which stay unchanged: one list, nothing to keep in sync.
  Only where the entries cannot name their files (`no-restricted-imports`, where the object's `files` decide) does a new object carry a copy of the team's options; say so in the report.
  Either way, check it as the section says: every message of the rule that is not yours stays the same.
  The report names the new tool as the alternative, with what it adds (resolved paths, cycles), so the user can still pick it.
- A custom rule is not an import ban: when the team keeps its own rule set (a local ESLint or oxlint plugin, Android Lint checks in a `lintchecks` module, a detekt or Checkstyle custom rule set, or its own architecture tests, "Detect"), a new import rule there needs no new dependency but is code the team maintains.
  Offer it as one option of the tool question whenever the team has such a rule set, also when an existing tool or the linter could take the rule: once per rule, recommended first, **<the tool from the table> (Recommended)**, then **a rule in <their rule set>**, each with what it costs and gives.
  It costs code the team maintains, and a home-made test sees what its helpers resolve, often import lines only; it gives no new dependency, and one test can cover every module, new ones too, where the tool needs one entry per module ("Isolation rules").
  Recommend the team's rule set instead when the tool needs one entry per module and the team's suite already has a test of the same kind (an import direction test), since a new module would otherwise go unchecked.
  Build it only on that answer, in the rule set's own style, next to its tests of the same kind, reusing what the suite exports (its import reader, message helpers).
  It checks every file of the rule's scope, not only the files a branch changed, so it also holds on the main branch and without the suite's git cache; its baseline is a list of known violations in the test, which only shrinks.
  Never move, rename or edit the team's tests and helpers; when a value you need is private to one of their tests, copy it with a comment that names the source, or ask.
  With nobody to answer, build neither and list both in the report.

- Nx tags work between Nx projects only; layers and modules inside one project go to the TS/JS row.
- An ESLint-based rule with open violations needs ESLint 9.24 or later, for bulk suppressions (below).
  With older ESLint, a rule with no violations can still go into ESLint; a rule with violations goes to dependency-cruiser.
- `eslint-plugin-import` or `eslint-plugin-import-x` already installed counts as an existing tool, so `import/no-restricted-paths` needs no new dependency.

## Message form

Every rule's message says the rule, the reason with its link, and the fix, in this order:

> `<rule>`, `<reason>` (docs/architecture.md#rule-`<id>`). `<fix>`.

For example: "application must not import web, web calls application and never the other way (docs/architecture.md#rule-application-no-web). Move the shared code into application or domain."
Where a tool has no message field, the rule's name or the test's name carries the id.
When the model lives in another file because the team owns `docs/architecture.md` (SKILL.md step 1), every link uses that file instead, such as `docs/architecture/model.md#rule-<id>`, and so does `protect`.

## Loop entries and protect

Each section below ends with the `loop.json` linter entry and the `protect` paths that codemyrules installs (SKILL.md step 12).
- `format`: `eslint`, `oxlint`, `ruff`, `dependency-cruiser`, `import-linter` or `junit`.
- `tier`: `fast` after every edit, `full` at the end of the turn.
  A tool goes in the fast tier only as an installed binary whose run on one file takes under about 1 second; time it once.
- `scope: "project"`: for tools that check the whole project and take no file list (import-linter, JVM tests).
  Their `command` has no `{files}`, their tier is `full`, and their findings block only in files edited in that turn.
- `protect` always holds `docs/architecture.md`, the files that hold the rules or tests, and every baseline file.

---

## ESLint bulk suppressions

The baseline for every ESLint-based rule (eslint-plugin-boundaries, `import/no-restricted-paths`, `no-restricted-imports`, Nx).
They need ESLint 9.24 or later; check with `node_modules/.bin/eslint --version`.
CI enforces the rules on new code; the ESLint suggestions layer is not used for architecture rules, because CI does not run it.

- Only rules set to `"error"` are suppressed, so set every architecture rule to `"error"`.
- Before suppressing, run ESLint once and list the open errors of that ESLint rule that come from the team's own settings (their boundaries policies, their zones, their Nx constraints).
  Those are not archmyrules' violations: show them to the user and suppress them only on the user's yes; with nobody to answer, do not run `--suppress-rule` for that ESLint rule, leave the new rules out of the build, and report why.
- Suppress only the architecture rules, not every error in the project:

  ```bash
  node_modules/.bin/eslint . --suppress-rule boundaries/dependencies
  ```

  `--suppress-all` suppresses every error of every rule; use it only when the architecture rules are the project's only open errors.
- The suppressions go to `eslint-suppressions.json` in the project root, counted per file and rule.
  A file that gets a new violation goes over its count, and ESLint reports it.
- When the code drops a suppressed violation, ESLint (9.24 or later) reports the unused suppression and exits with code 2, so CI fails until someone runs `node_modules/.bin/eslint . --prune-suppressions`.
  After you fix a baselined violation, run that command yourself in the same change, so the file shrinks and CI stays green.
- Verify before the file exists (SKILL.md step 9); to count again later, move it aside for one run.
- Count hits from `--format json`: the messages of the rule's ESLint rule id whose text holds `#rule-<id>`, because several model rules share one ESLint rule.

Protect: `eslint-suppressions.json`, the ESLint config files.

## Nx `@nx/enforce-module-boundaries`

Rules between Nx projects (the model's packages), through tags.
- **Tags**: in each `project.json` (`"tags": ["layer:web", "scope:orders"]`) or in `package.json` (`"nx": { "tags": [...] }`).
  Add new tags beside the team's tags; never rename or remove one.
- **Rule**: a new `depConstraints` entry per model rule, in the ESLint config entry that already sets the rule:

  ```js
  '@nx/enforce-module-boundaries': ['error', {
    allow: [],
    depConstraints: [
      // ...the team's constraints stay as they are
      // archmyrules: rule-domain-no-web, docs/architecture.md#rule-domain-no-web
      { sourceTag: 'layer:domain', notDependOnLibsWithTags: ['layer:web'] },
    ],
  }],
  ```

  `onlyDependOnLibsWithTags` lists what a tag may use, `notDependOnLibsWithTags` what it may not.
  The rule also reports circular dependencies between projects (`ignoredCircularDependencies` exempts pairs).
- **Message**: no custom message per constraint; the comment above it carries the id, and the agent-doc pointer line (SKILL.md step 11) leads the agent to the doc.
  So never offer to delete an agent-doc line for an Nx rule.
- **Verify**: Nx messages carry no `#rule-<id>`, so count hits per model rule by the source and target tags (or project names) the message names, matched against the constraint's `sourceTag` and its forbidden tags.
- **Baseline**: ESLint bulk suppressions with `--suppress-rule @nx/enforce-module-boundaries`.
- **Loop**: the project's `eslint` entry; when codemyrules already lints with ESLint, nothing new.

  ```json
  { "name": "eslint", "format": "eslint", "command": ["node_modules/.bin/eslint", "--format", "json", "{files}"], "extensions": [".ts", ".tsx"], "tier": "full" }
  ```

- **Protect**: the ESLint config files, `eslint-suppressions.json`.
  Tags in `project.json` and `package.json` are not guarded, since those files change for other reasons; say so in the report.

Docs: https://nx.dev/features/enforce-module-boundaries, https://nx.dev/docs/kb/enforce-module-boundaries

## eslint-plugin-boundaries

Layers and modules inside one package, from ESLint.
Version 6 and later use the `boundaries/dependencies` rule with `policies`; version 5 and older use `boundaries/element-types` with `rules` and `boundaries/entry-point`, which version 6 deprecates.
Write the form of the installed major version (`node_modules/eslint-plugin-boundaries/package.json`).

- **Where**: a new config object at the end of `eslint.config.*`, or the team's boundaries settings extended with new element types (never changing theirs).

  ```js
  import boundaries from 'eslint-plugin-boundaries';

  export default [
    // ...the team's config stays as it is
    {
      files: ['src/**/*.{ts,tsx}'],
      plugins: { boundaries },
      settings: {
        'boundaries/elements': [
          { type: 'web', pattern: 'src/web' },
          { type: 'application', pattern: 'src/application' },
          { type: 'feature', pattern: 'src/features/*', capture: ['name'] },
        ],
      },
      rules: {
        'boundaries/dependencies': ['error', {
          default: 'allow',
          policies: [
            {
              from: { element: { type: 'application' } },
              disallow: { to: { element: { type: 'web' } } },
              message: 'application must not import web, web calls application and never the other way (docs/architecture.md#rule-application-no-web). Move the shared code into application or domain.',
            },
            {
              from: { element: { type: 'feature' } },
              disallow: { to: { element: {
                type: 'feature',
                captured: { name: '!{{ from.element.captured.name }}' },
                fileInternalPath: '!index.ts',
              } } },
              message: 'Import another feature only through its index.ts, features keep their internals private (docs/architecture.md#rule-features-public-api). Import from the feature folder instead.',
            },
          ],
        }],
      },
    },
  ];
  ```

  `default: 'allow'` keeps every dependency no policy names allowed, so only the model's rules fail.
  Templates that refer to the importing file go in the `to` selector (`{{ from.element.captured.name }}`); every selector value is a micromatch pattern rendered from the template, so a leading `!` negates it: "another feature" and "any file but its `index.ts`".
  Messages use `{{ }}` templates (`{{ from.element.types.[0] }}`, `{{ dependency.source }}`).
  The plugin needs a resolver that knows the project's path aliases (`eslint-import-resolver-typescript` when the project has it).
- **Baseline**: ESLint bulk suppressions with `--suppress-rule boundaries/dependencies`.
- **Verify**: type-only imports count in the model; version 6 checks every dependency kind by default (`boundaries/dependency-nodes`).
- **Loop**: the project's `eslint` entry (as under Nx); fast tier only through `eslint_d` when the project has it.
- **Protect**: the ESLint config files, `eslint-suppressions.json`.

Docs: https://www.jsboundaries.dev/docs/rules/dependencies/, https://www.jsboundaries.dev/docs/selectors/, https://www.jsboundaries.dev/docs/policies/, https://www.jsboundaries.dev/docs/releases/migration-guides/v5-to-v6/

## `import/no-restricted-paths`

From `eslint-plugin-import` or `eslint-plugin-import-x`, when one is installed; no new dependency.
- **Where**: one zone per model rule, each zone naming its own `target`.
  When the team already sets the rule, add the new zones at the end of the team's own `zones` list (in their config object, or the constant it spreads), after their zones, which stay unchanged.
  Never copy their zones into a second object: ESLint keeps only the last setting of a rule for a file, so two copies must then be kept the same by hand.
  When the team's object does not cover the files the new zones target, widen nothing: add a new config object at the end of `eslint.config.*` for those files only.
  Without a team setting, add a new config object at the end of `eslint.config.*`.

  ```js
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'import/no-restricted-paths': ['error', { zones: [
        {
          target: './src/application',
          from: './src/web',
          message: 'application must not import web, web calls application and never the other way (docs/architecture.md#rule-application-no-web). Move the shared code into application or domain.',
        },
        {
          target: './src/features/!(billing)/**/*',
          from: './src/features/billing/**/*',
          except: ['./src/features/billing/index.ts'],
          message: 'Import billing only through its index.ts, billing keeps its data private (docs/architecture.md#rule-billing-public-api). Import from src/features/billing instead.',
        },
      ] }],
    },
  }
  ```

  `target`, `from` and `except` take folders or globs; with a glob in `from`, `except` must be globs too.
  Paths are matched after resolving the import, so the resolver must know the path aliases.
- **Baseline**: ESLint bulk suppressions with `--suppress-rule import/no-restricted-paths` (`import-x/no-restricted-paths`).
- **Loop**, **protect**: as for eslint-plugin-boundaries.
- Cycles: not covered; use a direction rule per cycle (the minority direction forbidden) or dependency-cruiser.

Docs: https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/no-restricted-paths.md

## ESLint `no-restricted-imports`

ESLint's core rule, for a project with ESLint and no architecture tool; no new dependency.
Use `@typescript-eslint/no-restricted-imports` instead when the project's config already sets it, or when typescript-eslint is installed and the doc allows type-only imports (its `allowTypeImports`); turn the core rule off in the same object, as typescript-eslint asks.
- **Where**: a new config object at the end of `eslint.config.*`, one object per source layer or module, its `files` the importing side and one `patterns` entry per rule.
  Write the object inline in `eslint.config.*`, never in a helper module or a function with parameters, also when the user wants to reuse the rule: each project gets its own rule from its own model, so another app reuses it by running archmyrules there; say so in the report.
  ESLint keeps only the last setting of a rule for a file, so when the team already sets the rule for those files, copy their paths and patterns into the new object first and unchanged, and say so in the report.

  ```js
  {
    files: ['src/web/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        {
          regex: '(^|/)infrastructure(/|$)',
          message: 'web must not import infrastructure, web reaches infrastructure through application (docs/architecture.md#rule-web-no-infrastructure). Call an application service instead.',
        },
      ] }],
    },
  }
  ```

  The pattern sees the import text only: `../infrastructure/db`, `@/infrastructure` and `export ... from` all match, a file that is reached through a path alias with another name does not, and dynamic `import()` and `require()` are not checked.
  Write the `regex` from the model's violations (read the import at each `from` and `line`), so it matches each of their import texts and no other import of those files.
  `regex` needs a recent ESLint 9; with an older one, use `group` (gitignore-style patterns) and verify the same way.
- **Verify**: run ESLint on the `files` of each object and count the rule's messages per rule message.
  More hits than violations means the pattern is too wide (a package or folder with the same name); fewer means an alias or a path form it misses.
  Narrow or widen the `regex`; when no pattern gives exactly the violations, the rule goes to the new tool ("Which tool").
  Run the rule on the same files before and after your change: every message of it that is not yours must stay the same, or the new setting dropped the team's options.
- **Baseline**: ESLint bulk suppressions with `--suppress-rule no-restricted-imports` (9.24 or later).
  The suppression is per rule and file, not per pattern, so a team setting of the same rule in the same files has its open errors suppressed too: list them first, as "ESLint bulk suppressions" says.
- **Loop**, **protect**: as for eslint-plugin-boundaries.
- Cycles: not covered.

Docs: https://eslint.org/docs/latest/rules/no-restricted-imports, https://typescript-eslint.io/rules/no-restricted-imports/

## oxlint `no-restricted-imports`

oxlint's port of the ESLint rule, for a project that lints with oxlint and not ESLint; no new dependency.
Checked with oxlint 1.93.0: `overrides` scope it by `files`, and `patterns` take `regex` and `message` as in ESLint.
- **Where**: an `overrides` entry in the oxlint config of the package that holds the files (`.oxlintrc.json`, `.oxlintrc.jsonc` or `oxlint.config.ts`, the nearest one wins), inline, after the team's entries.

  ```json
  { "overrides": [{
    "files": ["lib/**"],
    "rules": { "no-restricted-imports": ["error", {
      "paths": ["...the team's paths for these files, unchanged"],
      "patterns": [{ "regex": "^@/app/", "message": "lib must not import app, app holds the routes and lib is shared (docs/architecture.md#rule-lib-no-app). Move the code into lib." }]
    }] }
  }] }
  ```

  A later entry replaces the rule's options for its files, as in ESLint: copy every `paths` and `patterns` entry the team's config gives those files, from the root config, the shared presets it extends and the package's own overrides.
  Where the team's options differ between the files (an override with `excludeFiles`, for tests), write one entry per group.
  Matching works on the import text, with the same limits as ESLint's rule.
- **Verify**: `node_modules/.bin/oxlint --format json <files>` from the package folder; count the diagnostics whose `code` is `eslint(no-restricted-imports)` and whose message is yours.
  Every other message of the rule must stay the same before and after.
- **Baseline**: oxlint has no bulk suppressions.
  Add one more `overrides` entry after the rule's, its `files` the files that hold violations, giving them back the rule's setting they had before (the team's options, or `"off"` when the team had none).
  It baselines whole files: a new forbidden import in a baselined file passes until the file leaves the list; say so in the report.
  `drift` reports a baselined violation that is gone as `fixed`; drop the file from the list then.
- **Loop**: the project's `oxlint` entry (format `oxlint`); fast tier, as codemyrules says for the installed binary.
- **Protect**: the oxlint config files.
- Cycles: not covered.

Docs: https://oxc.rs/docs/guide/usage/linter/rules/eslint/no-restricted-imports, https://oxc.rs/docs/guide/usage/linter/config

## dependency-cruiser

TS/JS rules outside ESLint, and the choice when ESLint is older than 9.24.
- **Where**: new entries at the end of `forbidden` in the team's `.dependency-cruiser.*`, or a new `.dependency-cruiser.cjs` with only archmyrules' rules.
  `path` and `pathNot` are regular expressions; `$1` in `to` refers to a group captured in `from`.

  ```js
  module.exports = {
    forbidden: [
      // ...the team's rules stay as they are
      {
        name: 'application-no-web',
        comment: 'application must not import web, web calls application and never the other way (docs/architecture.md#rule-application-no-web). Move the shared code into application or domain.',
        severity: 'error',
        from: { path: '^src/application/' },
        to: { path: '^src/web/' },
      },
      {
        name: 'features-public-api',
        comment: 'Import another feature only through its index.ts, features keep their internals private (docs/architecture.md#rule-features-public-api). Import from the feature folder instead.',
        severity: 'error',
        from: { path: '^src/features/([^/]+)/' },
        to: { path: '^src/features/[^/]+/', pathNot: ['^src/features/$1/', '^src/features/[^/]+/index\\.ts$'] },
      },
      {
        name: 'no-module-cycles',
        comment: 'Modules must not depend on each other in a loop (docs/architecture.md#rule-no-module-cycles). Move the shared part into a module both can use.',
        severity: 'error',
        scope: 'folder',
        from: { path: '^src/features/' },
        to: { circular: true },
      },
    ],
    options: {
      doNotFollow: { path: 'node_modules' },
      tsPreCompilationDeps: true,
      tsConfig: { fileName: 'tsconfig.json' },
    },
  };
  ```

  `name` is the id and shows in every reporter.
  `comment` holds the whole message: the rule, the reason with `(docs/architecture.md#rule-<id>)`, and the fix.
  dependency-cruiser itself treats `comment` as documentation, but the codemyrules loop reads it from the run's `summary.ruleSetUsed.forbidden` and shows it as the finding's message, so the agent sees the reason and the fix, and the delete option for a covered agent-doc line stays open.
  `scope: 'folder'` finds cycles between folders even without a cycle between files; it reports folder pairs, not import lines, so compare its hits with the cycle's module pairs, and narrow `path` when sub-folders inside one module add hits.
  `tsPreCompilationDeps: true` makes type-only imports count, as they do in the model; in the team's config, ask before changing a shared option.
- **Verify**: run without `--ignore-known` and count `summary.violations` by `rule.name`:

  ```bash
  node_modules/.bin/depcruise src --config .dependency-cruiser.cjs --output-type json
  ```

- **Baseline**: the known-violations file, which `--ignore-known` reads by default:

  ```bash
  node_modules/.bin/depcruise src --config .dependency-cruiser.cjs --output-type baseline --output-to .dependency-cruiser-known-violations.json
  ```

  When the team already has that file, it also holds their rules' violations: regenerate it, then diff, and keep only added entries for archmyrules' rule names; a new entry for a team rule is a new violation to report, never to baseline.
  CI runs `depcruise src --config .dependency-cruiser.cjs --ignore-known`.
- **Loop**:

  ```json
  { "name": "dependency-cruiser", "format": "dependency-cruiser", "command": ["node_modules/.bin/depcruise", "--config", ".dependency-cruiser.cjs", "--ignore-known", "--output-type", "json", "{files}"], "extensions": [".ts", ".tsx", ".js", ".jsx"], "tier": "full" }
  ```

  Time one run on one file; under about 1 second it goes in the fast tier.
  A run on the edited files follows their imports, so a cycle closed elsewhere may show only in CI.
- **Protect**: `.dependency-cruiser*` (the config and the known-violations file).

Docs: https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md, https://github.com/sverweij/dependency-cruiser/blob/main/doc/cli.md

## ruff `banned-api`

ruff's `flake8-tidy-imports` ban (TID251), for a Python project that runs ruff and not import-linter; no new dependency.
Checked with ruff 0.17.6: it resolves relative imports (`from ..api import x`, `from .. import api`), so it sees the same edges as the scan.
The ban in the main config covers the whole project, so a ban for one folder goes into a config file in that folder, which ruff uses for the files below it.
- **Where**: a `ruff.toml` in the importing folder (the layer's or module's package), inline:

  ```toml
  extend = "../../pyproject.toml"   # the config that held these files' settings before

  [lint.flake8-tidy-imports.extend-banned-api]
  # models-no-api (docs/architecture.md#rule-models-no-api)
  "myapp.api".msg = "models-no-api: models must not import the API, the API is built on the models (docs/architecture.md#rule-models-no-api). Move the shared code into models or a common module."
  ```

  `extend` keeps every other setting of the parent, and `extend-banned-api` adds to the team's ban list instead of replacing it.
  The folder's files must get TID251 from the parent's `select` (or `extend-select` in this file); check that `ruff check --show-settings <a file in the folder>` lists the parent's bans and yours.
  A `ruff.toml` inside a package ships in its wheel unless the build excludes it: say so, and exclude it only in the way the build file already excludes files.
- **Verify**: `ruff check --select TID251 --ignore-noqa <folder>` with the project's ruff (the version CI pins); count the hits whose message starts with the id.
  Run the team's bans on a probe file in the folder, or compare the TID251 hits of their entries before and after: they must stay the same.
- **Baseline**: ruff has no baseline file: add `# noqa: TID251` to each violating import line (the first line of a parenthesized import).
  It keeps new imports in the same file failing; with RUF100 on, a `noqa` whose import is gone is reported, so the baseline only shrinks.
- **Loop**: the project's `ruff` entry (format `ruff`).
- **Protect**: the new `ruff.toml` files.
- Cycles: not covered.

Docs: https://docs.astral.sh/ruff/settings/#lint_flake8-tidy-imports_banned-api, https://docs.astral.sh/ruff/configuration/#config-file-discovery

## import-linter

Python rules.
Run it with the project's environment (`.venv/bin/lint-imports`, or the way CI runs it), never through `uvx` or a fresh install.
- **Where**: new contracts beside the team's, in the file that already holds them (`.importlinter`, `setup.cfg` or `pyproject.toml`), or a new `.importlinter` with `root_package`.
  The contract id is the model's rule id; its `name` starts with the id, because the name is what the output shows.
  One `forbidden` contract per layer or boundary rule, with `allow_indirect_imports = True`, so it reports direct imports only and its hits match the model's edges.

  ```ini
  [importlinter]
  root_package = myapp

  [importlinter:contract:application-no-web]
  name = application-no-web: application must not import web
  type = forbidden
  source_modules =
      myapp.application
  forbidden_modules =
      myapp.web
  allow_indirect_imports = True
  broken_contract_guidance = Web calls application and never the other way (docs/architecture.md#rule-application-no-web). Move the shared code into application or domain.
  ignore_imports =
      myapp.application.report -> myapp.web.format

  [importlinter:contract:billing-public-api]
  name = billing-public-api: other modules import billing only through myapp.billing
  type = forbidden
  source_modules =
      myapp.orders
      myapp.shipping
  forbidden_modules =
      myapp.billing.*
  allow_indirect_imports = True
  broken_contract_guidance = Billing keeps its internals private (docs/architecture.md#rule-billing-public-api). Import what billing exports from myapp.billing.

  [importlinter:contract:no-module-cycles]
  name = no-module-cycles: the modules under myapp do not depend on each other in a loop
  type = acyclic_siblings
  ancestors =
      myapp
  ```

  In `pyproject.toml` the same contract is a `[[tool.importlinter.contracts]]` table with `id`, `name`, `type` and lists.
  `broken_contract_guidance` and `acyclic_siblings` exist only in recent versions: check the docs of the installed version.
  Without the guidance option, the contract name carries the reason; without `acyclic_siblings`, a cycle becomes a `forbidden` contract for its minority direction.
  When the installed version does not take a wildcard in `forbidden_modules`, list the module's submodules.
  A `layers` contract fits a full, strict layer order the team wants as one rule; it also checks indirect imports, so its hits are chains, not edges.
  New contracts that list every module go stale when a module is added; `drift` reports it as `uncovered`.
- **Verify**: run before the `ignore_imports` lines exist, and count the `-> ... (l.N)` lines under each broken contract, one per line number.
- **Baseline**: `ignore_imports`, one line per baselined import, `importer -> imported` in dotted names.
  An `ignore_imports` line that matches no import is an error by default (`unmatched_ignore_imports_alerting`), so a fixed import forces its line out.
- **Loop**:

  ```json
  { "name": "import-linter", "format": "import-linter", "command": [".venv/bin/lint-imports"], "extensions": [".py"], "tier": "full", "scope": "project" }
  ```

  Add `"cwd"` when the Python project lives in a sub-folder.
  On Windows, the loop runs its commands without a shell, so name the executable directly: `[".venv/Scripts/lint-imports.exe"]`.
  The cache goes to `.import_linter_cache`; make sure git ignores it.
- **Protect**: `.importlinter`.
  Contracts inside `pyproject.toml` or `setup.cfg` are guarded only as far as the guard covers lint settings in those files; say so in the report.

Docs: https://import-linter.readthedocs.io/en/stable/contract_types/, https://import-linter.readthedocs.io/en/stable/contract_types/forbidden/, https://import-linter.readthedocs.io/en/stable/contract_types/layers/, https://import-linter.readthedocs.io/en/stable/contract_types/acyclic_siblings/, https://import-linter.readthedocs.io/en/stable/get_started/configure/, https://import-linter.readthedocs.io/en/stable/get_started/run/

## Checkstyle `ImportControl`

Java rules, for a project whose Checkstyle config already runs `ImportControl`; no new dependency.
It is the team's own architecture tool, so its file is where a new Java rule goes, beside their rules.
- **Where**: the `import-control*.xml` file the module's Checkstyle run uses (the build file names it, often per module), in the `subpackage` of the importing side.
  Within a `subpackage` the first matching rule decides, so a new `disallow` goes before the team's `allow` that covers the same package, and a comment names the rule:

  ```xml
  <subpackage name="producer">
    <!-- producer-no-consumer-internals: the producer uses the consumer's public API only (docs/architecture.md#rule-producer-no-consumer-internals). -->
    <disallow pkg="org.apache.kafka.clients.consumer.internals" />
    <allow pkg="org.apache.kafka.clients.consumer" />
    <allow pkg="org.apache.kafka.clients.producer" />
  </subpackage>
  ```

  Never change or reorder the team's rules; only insert.
  Checkstyle prints no custom message for this check, so the comment carries the id, the reason and the link.
- **Verify**: run the module's Checkstyle task (`./gradlew :<module>:checkstyleMain checkstyleTest`, or `mvn checkstyle:check`) and count the `ImportControl` errors that name the forbidden package.
  When the build cannot run (no network for its dependencies), say so; never download Checkstyle to try it.
- **Baseline**: the project's Checkstyle suppressions file (a `SuppressionFilter`), one `<suppress checks="ImportControl" files="..."/>` per violating file, with a comment that names the rule.
  It baselines whole files, as the oxlint override does; say so in the report.
- **Loop**: none; the loop has no Checkstyle format, and CI runs the Checkstyle task. Say so in the report.
- **Protect**: the `import-control*.xml` files and the suppressions file.
- Cycles: not covered.

Docs: https://checkstyle.org/checks/imports/importcontrol.html, https://checkstyle.org/filters/suppressionfilter.html

## ArchUnit

Java and mixed JVM rules, in one test class `ArchitectureTest` under `src/test/java/...` (or `src/test/kotlin/...`).
When the team already has ArchUnit tests, the new class sits beside them and theirs stay as they are.
- **Dependency** (new only with the user's yes): `testImplementation("com.tngtech.archunit:archunit-junit5:<version>")`, or the Maven `test` scope; use the artifact for the project's JUnit major version (`archunit-junit6` for JUnit 6) and the version the user approves.
- **Rule**: one `@ArchTest` field per model rule, named after the id, with `.as(...)` starting with the id and `.because(...)` carrying the reason, the link and the fix.

  ```java
  import static com.tngtech.archunit.base.DescribedPredicate.not;
  import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
  import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
  import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;
  import static com.tngtech.archunit.library.freeze.FreezingArchRule.freeze;

  @AnalyzeClasses(packages = "com.acme", importOptions = ImportOption.DoNotIncludeTests.class)
  class ArchitectureTest {
      @ArchTest
      static final ArchRule application_no_web = freeze(noClasses()
          .that().resideInAPackage("com.acme.application..")
          .should().dependOnClassesThat().resideInAPackage("com.acme.web..")
          .as("application-no-web: application must not depend on web")
          .because("web calls application and never the other way (docs/architecture.md#rule-application-no-web). Move the shared code into application or domain"));

      @ArchTest
      static final ArchRule billing_public_api = freeze(noClasses()
          .that().resideOutsideOfPackage("com.acme.billing..")
          .should().dependOnClassesThat(resideInAPackage("com.acme.billing..").and(not(resideInAPackage("com.acme.billing.api.."))))
          .as("billing-public-api: other modules use billing only through com.acme.billing.api")
          .because("billing keeps its internals private (docs/architecture.md#rule-billing-public-api). Use the types in com.acme.billing.api"));

      @ArchTest
      static final ArchRule no_module_cycles = freeze(slices().matching("com.acme.(*)..")
          .should().beFreeOfCycles()
          .as("no-module-cycles: the modules under com.acme do not depend on each other in a loop")
          .because("a loop ties the modules together (docs/architecture.md#rule-no-module-cycles). Move the shared part into a module both can use"));
  }
  ```

  `layeredArchitecture().consideringAllDependencies().layer("Web").definedBy("..web..")` with `.whereLayer(...).mayOnlyBeAccessedByLayers(...)` fits a full layer order the team wants as one rule.
- **Verify**: run the rules without `freeze(...)` first.
  ArchUnit reports every compiled dependency (calls, fields, signatures), not import lines, so count distinct pairs of source class and target class and compare them with the model's file pairs; explain each difference.
- **Baseline**: `FreezingArchRule` and its violation store, set in `src/test/resources/archunit.properties`:

  ```properties
  freeze.store.default.path=src/test/resources/archunit_store
  freeze.store.default.allowStoreCreation=true
  ```

  Run the tests once to write the store, then set `allowStoreCreation` back to `false` (the default), so CI fails when the store is missing, and commit the store.
  Then add `freeze.store.default.allowStoreUpdate=false` (the default is `true`), so no test run in CI or in the loop rewrites the store silently.
  The property file is read by every test run; a `-Darchunit.freeze.store.default.allowStoreUpdate=false` on the Gradle command line would not reach the test JVM.
  New violations fail; fixed ones stay in the store until a run the user asked for sets `allowStoreUpdate=true` for that one run (with Maven, `-Darchunit.freeze.store.default.allowStoreUpdate=true`) and the shrunk store is committed.
- **Loop**: see [JVM tests in the loop](#jvm-tests-in-the-loop).
- **Protect**: `**/ArchitectureTest.*`, `**/archunit.properties`, the store folder (`src/test/resources/archunit_store/**`).

Docs: https://www.archunit.org/userguide/html/000_Index.html

## Konsist

Kotlin-only rules, in one test class `ArchitectureTest` under `src/test/kotlin/...`.
Konsist reads the Kotlin source files, so it needs no compiled classes of the code under test.
- **Dependency** (new only with the user's yes): `testImplementation("com.lemonappdev:konsist:<version>")`, the version the user approves.
- **Rule**: one test per model rule, named after the id, with `additionalMessage` carrying the rule, the reason, the link and the fix.
- **Baseline**: Konsist has no baseline store and no suppression.
  The known violations are an explicit list in the test class, with a comment that names the rule and says the list only shrinks.
  For layer rules the list holds files, which `assertArchitecture` then skips; for boundary rules it holds `file -> import` pairs, which keeps the rest of each file checked.

  ```kotlin
  class ArchitectureTest {
      // Known violations of rule-application-no-web (docs/architecture.md#rule-application-no-web).
      // These files break the rule today and are skipped until fixed. Remove a line once its file is fixed; never add one.
      private val knownApplicationNoWeb = setOf(
          "src/main/kotlin/com/acme/application/Report.kt",
      )

      @Test
      fun `application-no-web`() {
          Konsist.scopeFromProduction().files
              .filterNot { file -> knownApplicationNoWeb.any { file.path.endsWith(it) } }
              .assertArchitecture(
                  additionalMessage = "application-no-web: application must not import web, web calls application and never the other way (docs/architecture.md#rule-application-no-web). Move the shared code into application or domain.",
              ) {
                  val application = Layer("application", "com.acme.application..")
                  val web = Layer("web", "com.acme.web..")
                  application.doesNotDependOn(web)
                  web.include()
              }
      }

      // Known violations of rule-billing-public-api: "file -> import" pairs, only ever removed.
      private val knownBillingPublicApi = setOf(
          "src/main/kotlin/com/acme/orders/Checkout.kt -> com.acme.billing.internal.Ledger",
      )

      @Test
      fun `billing-public-api`() {
          Konsist.scopeFromProduction().files
              .filterNot { it.packagee?.name?.startsWith("com.acme.billing") == true }
              .assertFalse(
                  additionalMessage = "billing-public-api: other modules use billing only through com.acme.billing.api, billing keeps its internals private (docs/architecture.md#rule-billing-public-api). Use the types in com.acme.billing.api.",
              ) { file ->
                  file.imports.any { import ->
                      import.name.startsWith("com.acme.billing.") &&
                          !import.name.startsWith("com.acme.billing.api.") &&
                          knownBillingPublicApi.none { known -> known.endsWith(" -> ${import.name}") && file.path.endsWith(known.substringBefore(" -> ")) }
                  }
              }
      }
  }
  ```

  Konsist has no cycle check: a cycle becomes a `doesNotDependOn` rule for its minority direction.
- **Verify**: run the tests with empty known lists first; the failure lists each file, so count files for layer rules and imports for boundary rules, and compare with the model.
- **Loop**: see [JVM tests in the loop](#jvm-tests-in-the-loop).
- **Protect**: `**/ArchitectureTest.*` (it holds the rules and the known lists).

Docs: https://docs.konsist.lemonappdev.com/writing-tests/architecture-assert

## Isolation rules

An `isolation` rule (inference.md) says the modules under one root do not import each other, for modules without a public API.
The best form is one entry for all modules, so a new module is covered without a re-run:

| Tool | One entry for all modules |
|---|---|
| eslint-plugin-boundaries | an element type with a `capture` of the module name, and one policy that forbids a module importing a module with another captured name |
| dependency-cruiser | `from: { path: '^src/module/([^/]+)/' }`, `to: { path: '^src/module/', pathNot: '^src/module/$1/' }` |
| ArchUnit | `slices().matching("..module.(*)..").should().notDependOnEachOther()` |
| The team's architecture tests | one test that maps each import to its module folder and fails on another module's folder |

These need one entry per module, and a new module is not checked until `drift` reports it as `uncovered` and the rule gets its entry: `import/no-restricted-paths` (a zone per module: `target` the module, `from` the root, `except` the module itself), `no-restricted-imports` (an object per module), import-linter (an `independence` contract listing the modules), Konsist.
Say this cost in the tool question when the tool you would pick is one of them, and name the one-entry options the project has.
Verify and baseline as for any rule of that tool: the hits equal the rule's `violations`.

## Strict and relaxed layers

An accepted skip proposal (inference.md) means strict layering: each layer depends only on the next one down.
A rejected one means relaxed layering: each layer may depend on every layer below it.
Down-to-up edges are the layer proposals' concern and stay forbidden in both forms.
In the model, strict gives `mayDependOn` the next layer only; relaxed gives it every layer below.
The model holds one rule per pair of layers two or more apart, with id `<from>-no-skip-<to>` (for example `web-no-skip-infrastructure`), and the `violations` of that pair from the proposal's `pairs` as its baseline.
Each tool below shows the strict form for the order web, application, infrastructure; a relaxed order needs no extra rule.
- **ArchUnit**: `layeredArchitecture()` with one `mayOnlyBeAccessedByLayers` per layer naming only the layer directly above, so a call over a layer fails.
  Relaxed names every layer above.
  When the team's order has a name per layer, this is one rule; `freeze(...)` takes the skip edges as its baseline, as for any rule.

  ```java
  @ArchTest
  static final ArchRule layers_strict = freeze(layeredArchitecture().consideringAllDependencies()
      .layer("Web").definedBy("com.acme.web..")
      .layer("Application").definedBy("com.acme.application..")
      .layer("Infrastructure").definedBy("com.acme.infrastructure..")
      .whereLayer("Web").mayNotBeAccessedByAnyLayer()
      .whereLayer("Application").mayOnlyBeAccessedByLayers("Web")
      .whereLayer("Infrastructure").mayOnlyBeAccessedByLayers("Application")
      .as("web-no-skip-infrastructure: each layer uses only the layer below")
      .because("web goes through application (docs/architecture.md#rule-web-no-skip-infrastructure). Call an application service instead"));
  ```

  The model still has one rule per pair; a layered test that covers several pairs lists their ids in `.as(...)`, or use one `noClasses()` rule per pair, which keeps each id and baseline apart.
  This also forbids every upward edge, so it replaces the single `noClasses()` layer rules of the same order; keep one form per pair.
- **Konsist**: `assertArchitecture` allows what a layer lists in `dependsOn` and nothing else, so strict lists one layer and relaxed lists all below.

  ```kotlin
  Konsist.scopeFromProject().assertArchitecture {
      val web = Layer("web", "com.acme.web..")
      val application = Layer("application", "com.acme.application..")
      val infrastructure = Layer("infrastructure", "com.acme.infrastructure..")
      web.dependsOn(application)
      application.dependsOn(infrastructure)
      infrastructure.dependsOnNothing()
  }
  ```

  Relaxed: `web.dependsOn(application, infrastructure)`.
  Known violations stay a file list in the test, as under Konsist above.
- **import-linter**: a `layers` contract is relaxed by default: a higher layer may import every lower one, directly or through others, and it also checks indirect imports.
  It has no strict mode.
  For strict layering keep the `layers` contract for the upward direction and add one `forbidden` contract per skip pair (`source_modules` the upper layer, `forbidden_modules` the layer two or more below, `allow_indirect_imports = True`), so only direct skips show.
  Skip edges go in `ignore_imports`.
- **dependency-cruiser**: one `forbidden` rule per skip pair, named `<from>-no-skip-<to>`, with `from` the upper layer and `to` the layer two or more below (the same form as `application-no-web` above).
  Relaxed needs no rule for these pairs.
- **eslint-plugin-boundaries**: with `default: 'allow'`, one `disallow` policy per skip pair, as for `application-no-web` above.
  The other way is `default: 'disallow'` with one `allow` policy per layer listing the one layer below; then every new element type needs its own allow policy, so prefer the per-pair form.
  `import/no-restricted-paths` is the same: one `zones` entry per skip pair, with `target` the upper layer and `from` the lower one.
- Nx: a skip is a tag constraint, `depConstraints` with `sourceTag: 'layer:web'` and `onlyDependOnLibsWithTags: ['layer:web', 'layer:application']` for strict (the layer's own tag stays in the list, or imports inside the layer fail), or its own tag and the tags of every layer below for relaxed.
  This works between Nx projects only.

Docs: https://www.archunit.org/userguide/html/000_Index.html, https://docs.konsist.lemonappdev.com/writing-tests/architecture-assert, https://import-linter.readthedocs.io/en/stable/contract_types/layers/

## JVM tests in the loop

ArchUnit and Konsist rules run as tests, so they reach the feedback loop as JUnit XML (format `junit`), with `scope: "project"`, because the test run takes no file list.
Time one filtered run the way the loop will see it: after an edit to production code, not an up-to-date run (an unchanged second Gradle run is UP-TO-DATE and takes about a second).
Run the tests once so the daemon is warm, touch one main source file, then time the filtered run:

```bash
touch src/main/kotlin/com/acme/orders/Order.kt
time ./gradlew test --tests '*ArchitectureTest*' --rerun
time mvn -q test -Dtest='*ArchitectureTest*' -Dsurefire.failIfNoSpecifiedTests=false
```

`--rerun` needs Gradle 7.6 or later; with older Gradle, run `./gradlew cleanTest test --tests '*ArchitectureTest*'` instead.
Maven runs the tests every time, so its plain run is the time to compare.

- **Under 30 seconds**: the full tier, with `scope: "project"` and format `junit`.
  The end-of-turn check shares one 60-second budget with every other linter, which is why the limit is 30 seconds.
- **30 seconds or more**: CI only; no loop entry, and the report says so with the time measured.

The command is the plain test command, with no shell around it.
The entry's `"report"` names the JUnit XML files as a glob relative to the entry's `cwd`; after the command exits, the loop reads and parses the files matching it that this run wrote, and ignores older ones:

```json
{ "name": "architecture-tests", "format": "junit", "command": ["./gradlew", "-q", "test", "--tests", "*ArchitectureTest*"], "report": "build/test-results/test/TEST-*.xml", "extensions": [".kt", ".java"], "tier": "full", "scope": "project" }
```

- Maven: `"command": ["mvn", "-q", "test", "-Dtest=*ArchitectureTest*", "-Dsurefire.failIfNoSpecifiedTests=false"]`, `"report": "target/surefire-reports/TEST-*.xml"`.
- In a Gradle multi-project build, keep the entry's `cwd` at the root, where `gradlew` is, and name the subproject that holds `ArchitectureTest` in the task: `"command": ["./gradlew", "-q", ":orders:test", "--tests", "*ArchitectureTest*"]`, `"report": "orders/build/test-results/test/TEST-*.xml"`.
  Never point `cwd` at the subproject with `../gradlew` as the command.
- In a Maven multi-module build, keep the entry's `cwd` at the root too and select the module: `"command": ["mvn", "-q", "test", "-pl", "orders", "-am", "-Dtest=*ArchitectureTest*", "-Dsurefire.failIfNoSpecifiedTests=false"]`, `"report": "orders/target/surefire-reports/TEST-*.xml"`.
- On Windows, the loop runs its commands without a shell, and a `.bat` or `.cmd` file (`gradlew.bat`, `mvn.cmd`) does not run without one.
  There, the JVM tier runs in CI only: write no loop entry for it, and say so in the report.

Protect, in addition to each tool's files: nothing in the build files; say in the report that a test dependency or test filter in `build.gradle(.kts)` or `pom.xml` is not guarded.
