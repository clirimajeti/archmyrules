---
name: archmyrules
description: Infer a project's architecture from its imports (layers, module boundaries with public APIs, cycles between modules), confirm it with the user in docs/architecture.md, and enforce it in the project's own tools with baselines for old violations, through Nx enforce-module-boundaries, eslint-plugin-boundaries, import/no-restricted-paths, ESLint no-restricted-imports, dependency-cruiser, import-linter, ArchUnit or Konsist. A codemyrules sub-skill that also runs alone. Use when the user asks for architecture rules or architecture tests, says "enforce our layers" or asks to enforce module boundaries, wants to stop cycles between modules, or asks to document or check their architecture. Not for single code patterns; use eslint-pattern-rules or backend-pattern-rules for those.
version: "0.1.0"
metadata:
  author: clirimajeti <clirimajeti@gmail.com>
  tags: [architecture, layers, module-boundaries, cycles, lint, architecture-tests]
---

# archmyrules

Coding agents break a project's architecture in ways tests do not catch: a controller calls the repository directly, a feature imports another feature's internals, two modules start to depend on each other.
This skill reads the import graph, proposes the layers, module boundaries and cycle rules the code already follows, lets the user confirm them in one file, `docs/architecture.md`, and writes them as rules in the tools the project already runs.
Old violations go into each tool's own baseline, so CI stays green and only new violations fail.
Every rule runs without archmyrules installed.

The scripts count, the agent judges, and the user decides.
Nothing is written to the project without the user's yes, except the draft `docs/architecture.md` (step 5).
Automatic mode is that yes for the confirmed rules, never for doc edits or new dependencies.

The CLI (Node 22 or later, no npm dependencies, every path repo-relative with `/`):

```bash
node <skill-dir>/scripts/archmyrules.mjs scan  <dir>   # { stacks, edges, unresolved, warnings? }
node <skill-dir>/scripts/archmyrules.mjs count <dir> --full   # { sections, cycles, cycleEdges, warnings? }
node <skill-dir>/scripts/archmyrules.mjs draft <dir> [--model <file>] [--doc <file>] [--force]
node <skill-dir>/scripts/archmyrules.mjs drift <dir> [--doc <file>]   # { uncovered, deadPaths, fixed, newCycles, newPackageCycles, missingSections }
```

Write their output, and any model file, to a temporary folder outside the project.
`--doc` names the model doc relative to `<dir>`; the default is `docs/architecture.md`.
In this file, `docs/architecture.md` stands for the model doc: when the team already owns a `docs/architecture.md` (step 1), it is the path the user chose instead, every `draft` and `drift` call gets `--doc <path>`, and rule links and `protect` use that path.

**Never download anything to read the graph.**
No `npx`, `uvx`, `pip install`, `npm install` or any other download for inference: the scripts read TS/JS and JVM imports in Node, and Python imports with the project's own Python (`.venv` first) and the stdlib `ast` module.
Running the project's own installed linters, tests and build tools is fine.
A new dev or test dependency is added only after the user's yes, with the exact change shown first, at most one per stack, pinned in the lock file, and never in a run with nobody to answer.

**Existing architecture rules belong to the team.**
ArchUnit or Konsist tests, Checkstyle `ImportControl` files, import-linter contracts, dependency-cruiser rules, `eslint-plugin-boundaries`, `import/no-restricted-paths` and Nx tags the team wrote are confirmed decisions, recorded in the model with `source: 'existing'`.
Record every one of them, one model rule per zone, contract, test or tag constraint, also those about other things than layers and modules (an adapter zone), so the doc shows all the team's import rules.
Never edit or remove them; new rules go beside them.
An existing rule that looks wrong (the code mostly does what it forbids, or nothing runs it) is only reported.

**Driven by codemyrules**, run steps 1 to 6 and stop before step 7 with the [hand-back](#hand-back-to-codemyrules) below: codemyrules selects once for every sub-skill, approves new dependencies in that one selection, and hands the picks back for steps 8 to 13.
It also hands over the mode, the agent docs and the decision records it already found; reuse them instead of detecting them again.
Run alone, run every step.

**Nobody to answer** means no one can reply: a headless or CI run, or a user who says they are away ("I'm not around, go with your recommendations").
"Go ahead with your recommendations" from a user who is present is automatic mode, not this case: step 6 still asks its questions, because both modes confirm the doc.
With nobody to answer, keep `status: draft`, build only `status: 'rule'` proposals that need no new dependency and are not boundaries of guessed modules, and list everything else in the report: the 80-95% questions, guessed modules, cycles, doc conflicts, new dependencies and agent-doc edits.
When the tool a rule needs is a new dependency, the rule waits for it: never write a home-made checker instead (a plain test or script that reads import lines), because it misses what the tool resolves and is one more thing to maintain.
A rule in the team's own custom rule set (their lint plugin, detectors or architecture tests, [`references/tools.md`](references/tools.md) "Detect") is always an option in the tool question, and is built only when the user picks it ([`references/tools.md`](references/tools.md) "Which tool"); with nobody to answer, it is an option in the report.
A stack whose tool would be a new dependency gets no rules in that run.

## 1. Detect

Look these up rather than asking.
The project is the current working directory, unless the user names another folder.

- **Stacks and source roots**: TS/JS (`package.json`, `tsconfig.json`), Python (`pyproject.toml`, `setup.py`, `requirements.txt`), Java and Kotlin (`build.gradle(.kts)`, `pom.xml`).
  Go, C#, PHP, Rust and Ruby are not supported yet: say so and build nothing for them.
- **Workspace**: npm, pnpm or yarn workspaces, Nx (`nx.json`, `project.json` tags), Gradle `settings.gradle(.kts)` includes, Maven `<modules>`.
- **Architecture tools and the rules the team wrote**, per stack, as [`references/tools.md`](references/tools.md) "Detect" lists them.
  Note each rule with its file, what it allows or forbids, its baseline, and whether CI runs it.
- **The tools the project runs**: the ESLint version (`node_modules/.bin/eslint --version`) or the oxlint version (`node_modules/.bin/oxlint --version`), the Python environment that holds the dev tools, the Gradle or Maven wrapper.
- **Decision records and docs**: `docs/adr/`, `docs/decisions/`, `notes/decisions/`, `ADR-*.md`, `docs/`, the README.
- **Agent docs**: every `CLAUDE.md`, `AGENTS.md` and `GEMINI.md`, `.github/copilot-instructions.md`, `.github/instructions/*.md`, `.cursor/rules/`.
- **A previous run**: a doc with an `<!-- archmyrules:model -->` block, at `docs/architecture.md` or at a path a `--doc` run used before (search for the marker).
  With `status: confirmed` in its model block, go to [Re-runs and drift](#re-runs-and-drift) instead of steps 2 to 6.
  With `status: draft`, its model block is the starting point for step 4: keep every edit the user made to it.
- **A team-written `docs/architecture.md`**, one without the model block, is not a previous run: it is a doc for step 3, and archmyrules never replaces or edits it.
  Ask where the model doc goes, recommending `docs/architecture/model.md`, and pass that path as `--doc`; with nobody to answer, use the recommended path and say so in the report.

Done when every source root has its stack, its tool (or "none") and its existing rules, one line each.

## 2. Count

Run `count <dir> --full` once for the whole repo.
It scans the imports, finds the packages, the modules with their public API and the layers, and counts every direction per import edge.
It returns one section per package with `modules`, `guessed`, `layers`, `layerOrder`, `proposals`, module `cycles`, `noPublicApi`, `packageDirections` and `unresolved`, plus package-level `cycles` and `warnings`.
`--full` adds the complete lists: `violations` on every proposal (all its `against` edges) and `cycleEdges` beside `cycles` (the import edges inside each cycle).
Each proposal carries `status: 'rule' | 'ask' | 'none'` from the 95% and 80% thresholds, oriented along the majority direction.

Read it as [`references/inference.md`](references/inference.md) describes: what each field means, which proposal becomes a rule and which a question, and what `guessed`, `noPublicApi`, `unresolved` and `warnings` change.
A proposal's `evidence` holds at most 20 edges for showing; the model always takes `violations` and `cycleEdges`.

Done when you can state, per section, its modules, its layers and each proposal with its share and status.

## 3. Read the docs

Read the decision records, docs and agent docs from step 1 for statements about layers, modules, public APIs and allowed dependencies: "the domain never imports infrastructure", "features talk to each other only through their index", "orders may use billing".
Keep each statement's file and line.
Compare each with the counts, as [`references/inference.md`](references/inference.md) "Docs against code" describes: a statement the code follows backs a rule (`source: 'doc'`), one the code breaks is a conflict.
Mark each agent-doc line a rule would cover, for step 11.

A statement the count does not measure (nested sub-modules, a `common` folder, a rule about one file kind) is never dropped: it goes into the report's "not built" part with the reason, or into a step 6 question when a rule could follow from it.
An exception a doc grants ("siblings may share a `common` folder") goes into a rule only after the user's yes in step 6; say whether the folder exists today.

Done when every architecture statement backs a rule, is a conflict, or is listed as not measured.

## 4. Build the model

Turn the count into the model, section by section:

```json
{ "archmyrules": 1, "status": "draft",
  "sections": [{ "root": "", "stack": "ts",
    "packages": [{ "name": "web", "path": "" }],
    "layers": [{ "name": "web", "paths": ["src/web"], "mayDependOn": ["application"] }],
    "modules": [{ "name": "billing", "path": "src/features/billing", "publicApi": ["src/features/billing/index.ts"] }],
    "rules": [{ "id": "application-no-web", "kind": "layer", "text": "application must not import web",
      "reason": "web calls application, never the other way: 341 of 343 imports (99%)", "tool": "eslint-plugin-boundaries",
      "source": "inferred", "violations": [{ "from": "src/application/report.ts", "to": "src/web/format.ts", "line": 4 }] }],
    "conflicts": [{ "doc": "docs/adr/0007-layers.md:12", "says": "domain may import infrastructure", "code": "0 of 212 imports go from domain to infrastructure" }] }] }
```

- Paths are plain repo-relative directories (`src/web`), never globs; the doc shows them as `src/web/**`.
  A module spread over several roots (a Java and a Kotlin tree) keeps all of them in `paths[]`.
- `layers`: the count's layers, with `mayDependOn` from the layer proposals you keep: the next layer down only when the skip proposal is kept (strict layering), every layer below otherwise (relaxed layering).
- `rules`: one per kept proposal, plus each existing rule from step 1 with `source: 'existing'` and its own tool, plus each doc statement that becomes a rule.
  Proposals with `status: 'rule'` go in; `ask` proposals, boundaries of guessed modules and cycles are questions in step 6 and go in once the user says yes.
  The skip proposal follows the same statuses: `rule` goes in as strict layering with one `<from>-no-skip-<to>` rule per pair from its `pairs`, `ask` is a question and stays relaxed until the user says yes, `none` means relaxed layering with no rule (inference.md).
- `id`: kebab-case, stable, unique in the file (`application-no-web`, `billing-public-api`, `no-module-cycles`); prefix the section when two sections would clash.
  Rule messages link to it as `docs/architecture.md#rule-<id>` (or the `--doc` path).
- `text` says the rule; `reason` says why (the doc statement, or the share it was inferred from).
- `tool`: from [`references/tools.md`](references/tools.md) "Which tool", the tool the project already runs first.
- `violations`: every import edge that breaks the rule today, `{ from, to, line }`: the proposal's `violations` from `count --full`, unchanged.
  A cycle rule takes the `cycleEdges` entry of each cycle it lists.
  A doc rule with no proposal behind it has no violations, or the user's conflict answer decides them.
- `conflicts`: one entry per doc statement the code breaks, until the user decides it.

Done when every section has its layers, modules, rules with full violation lists, and conflicts.

## 5. Draft the doc

Write the model to a temporary file and render it:

```bash
node <skill-dir>/scripts/archmyrules.mjs draft <dir> --model <tmp>/model.json
```

`docs/architecture.md` gets, per section, a Layers and a Modules Mermaid diagram and tables of layers, modules, rules and open conflicts, all rendered from the JSON block between `<!-- archmyrules:model -->` and `<!-- /archmyrules:model -->`.
The block is the source of truth; the tables and diagrams are views.
To change anything, change the block (in the doc or in your model file) and run `draft` again; without `--model` it re-renders from the doc's own block.

A hash line guards the views.
When someone edited text outside the block, `draft` exits with code 3 and writes nothing.
Then show the user what changed outside the block and ask: carry those edits into the block and re-render, or replace them.
Pass `--force` only after that answer; with nobody to answer, never pass it, and say so in the report.

`status` (`draft` or `confirmed`) changes only in the block; the frontmatter follows it on the next render, and an edit to the frontmatter alone changes nothing.

Done when `docs/architecture.md` renders without errors.

## 6. Stop for confirmation

Show the user a short summary in chat: per section the layers, modules and rules with their violation counts, and the path to `docs/architecture.md`.
Then ask in one `AskUserQuestion` call, up to 4 questions per round, recommended answer first and labelled "(Recommended)":
- each **doc conflict**, single-select: "Enforce the doc" (today's code goes into the baseline) or "Update the doc to match the code" (the doc line changes in step 11, with its own yes).
- **guessed modules**: "I took each folder under `src/` as a module: a, b, c. Is that right?", with the other likely root as an option.
- the **`ask` proposals** (80-95%, the skip proposal included), multi-select: "Mostly followed, which should I enforce?", each with its share and violation count.
- **cycles**: their count and edges first, then "Enforce no cycles (the N edges go into the baseline)" or "Not now".
- **the tool**, for each rule with more than one fit: read [`references/tools.md`](references/tools.md) "Which tool" and "Isolation rules" before you ask, and give its options with what each costs and gives; when the team has its own rule set ("Detect": a lint plugin, detectors, architecture tests), it is always one of the options.
- **the doc and the mode**, always the last question: "Confirm and build every confirmed rule" (automatic, recommended), "Confirm and let me pick the rules" (manual), or "Not yet".
- the modules in `noPublicApi`: they get the `isolation` proposal (modules do not import each other) instead of a boundary rule; ask for a public API only when a doc names one, "billing has no `index.ts`: name its public API, or keep it isolated?"

The user answers in chat or edits the block in the doc.
Apply the answers to the block, set `status` to `confirmed` only when the user confirms, and re-render with `draft <dir>`.
Without `AskUserQuestion`, ask the same questions as a numbered list in chat.

With nobody to answer, ask nothing: leave the doc at `status: draft` and put every open question in the report.
Driven by codemyrules, stop here with the [hand-back](#hand-back-to-codemyrules).

Done when the doc is confirmed, or is a draft with every open question listed.

## 7. Select

The mode is the answer to the last question of step 6; ask it here (header `Mode`) only when step 6 did not, and the user or codemyrules did not give it:
- **Automatic (Recommended)**: build every confirmed rule; ask only about new dependencies and doc edits.
- **Manual**: one multi-select `AskUserQuestion` with every confirmed rule (the `<from>-no-skip-<to>` rules of a `rule` skip proposal among them), its tool and its violation count, up to 4 options per question and 4 questions per call.

A rule whose tool is a new dependency is built only after the user approves that dependency, with the exact change shown: the manifest line and the install command of the project's package manager, pinned.
With nobody to answer, use manual and build nothing that needs a pick, with one exception: build only the `status: 'rule'` proposals that need no new dependency and are not boundaries of guessed modules, keep the model doc at `status: draft`, and list the rest in the report.

Done when every rule is picked, not picked, or waiting for a dependency answer.

## 8. Build

Write each picked rule in its tool, as [`references/tools.md`](references/tools.md) shows: where the rule goes, its message, and its test where the tool allows one.
Every message the tool lets you set says the rule, the reason with its link, and the fix:

> `orders` must not import `billing` internals, billing keeps its data private (docs/architecture.md#rule-billing-public-api). Import from `billing` (its `index.ts`) instead.

Where a tool allows no custom message, the rule's name carries the id, so the agent can look it up in the doc.
New rules go beside the team's rules, in a new config entry, contract or test class; never change a team-written rule.
Write them inline in the tool's own config or test file, never in a helper module or a function with parameters, also when the user wants to reuse the rule elsewhere: each project's rules come from its own model, so another project reuses them by running archmyrules there; say so in the report.
JVM rules go into one test class, `ArchitectureTest`, in the project's test language.

Done when every picked rule is written and its tool runs.

## 9. Verify

Run each rule with the project's own installed tool, without the baseline, over the real code.
The hit count must equal the rule's violation count in the model.
[`references/tools.md`](references/tools.md) says per tool how to run without the baseline and how to count hits (some tools report each dependency, not each import line).
Never ignore a difference: find the edge, then fix the rule (a wrong path or glob, type-only or dynamic imports the tool does not see, an alias it does not resolve) or fix the model and re-render.

Done when every rule's hits equal its violations, or the difference is explained in the report.

## 10. Baseline

Put each rule's existing violations into the tool's native baseline, as [`references/tools.md`](references/tools.md) shows: ESLint bulk suppressions, an oxlint baseline override, ruff `# noqa: TID251` lines, dependency-cruiser known violations, import-linter `ignore_imports`, ArchUnit `FreezingArchRule`, a Konsist known-violation list.
Then run the tool again with the baseline: it must report nothing.
A rule with no violations gets no baseline.
A baselined import the code drops later shows up in `drift` as `fixed`, to be removed.

Done when every tool passes on today's code with its baseline.

## 11. Agent docs

Ask in one `AskUserQuestion` call after the builds, in both modes, because it changes docs:
- **The pointer line** "Architecture: see docs/architecture.md; enforced by <tool>." in the root `CLAUDE.md` or `AGENTS.md`, whichever the project has (recommended).
- For each agent-doc line from step 3 that a built and verified rule now covers, quoted with its file and line: **delete it** (recommended when the rule's message carries what the line said), **shorten it** to a pointer, or **keep it**.
  A rule whose tool has no custom message never gets the delete option.
- For each conflict the user resolved as "update the doc to match the code": the exact new wording of the doc line.

Edit only as answered, and never touch a line no verified rule covers.
With nobody to answer, change no agent doc and list the lines in the report.

Done when every line is answered or listed.

## 12. Hand over to codemyrules

For each tool, prepare the `loop.json` linter entry and the `protect` paths from [`references/tools.md`](references/tools.md): format `eslint`, `oxlint`, `ruff`, `dependency-cruiser`, `import-linter` or `junit`; tier `fast` or `full`; and `scope: "project"` for import-linter and JVM tests, whose command has no `{files}`.
JVM tests: time one filtered run as the reference describes; under 30 seconds they go in the full tier, otherwise they stay CI only and the report says so.
`protect` always gets `docs/architecture.md`, every file that holds a rule or test, and every baseline file.

Driven by codemyrules, hand these over for its feedback-loop step.
Run alone, put them in the report and recommend the codemyrules feedback loop, so agents meet the rules while they code, not only in CI.

Done when every built rule has its loop entry or a reason it has none.

## 13. Report

Keep it short, one part per source root:
- each rule: id, tool, file, violations in the baseline, and the verify result
- the baselines with their entry counts, and how they shrink (fix the import, then prune the entry)
- dependencies added, with the exact change, and those proposed but not added, each with its manifest file and the exact line it would add, pinned or with a placeholder for the version the user approves
- `docs/architecture.md`: its status, and the doc and agent-doc lines changed, shortened or kept
- the loop entries and protect paths, or why a tool has none (a JVM run over 30 seconds)
- existing rules that look wrong, reported only
- not built: open questions, `ask` proposals, guessed modules, cycles, doc conflicts, doc statements the count does not measure, rules waiting for a dependency, unsupported stacks
- the count's warnings and unresolved imports, when they could change a proposal

With nobody to answer, the report's last section is `## Open questions`, so the next run with a person present can confirm the draft.
It is a numbered list with one item per question, each as the question, then `Recommended:` with your answer and its reason.
A doc conflict is one of them, and its answer names the side you recommend, not only the options.
Put every one of them in this section, also when a decisions file holds them too, and nothing after it but one line: `docs/architecture.md` stays a draft until someone confirms it.
Use this exact heading, also when the user asked to write down your decisions in other words, and end the report like this:

```markdown
## Open questions

1. <the question>? Recommended: <your answer>, because <the reason>.
2. ...

`docs/architecture.md` stays a draft until someone confirms it.
```

## Re-runs and drift

On a repo whose `docs/architecture.md` has `status: confirmed`, do not draft a new architecture.
When the codemyrules feedback loop is installed (`.claude/codemyrules/loop.json`), a re-run changes protected files: `draft` re-renders the model doc, the baselines are rewritten, and an ArchUnit store update rewrites the store; ask the user before such a re-run, and expect the guard to ask for each protected file.
Run `drift <dir>` first.
It compares the confirmed model with the code:
- `uncovered`: modules no model module covers, such as a new feature folder.
- `deadPaths`: layer or module paths that match no file any more.
- `fixed`: baselined violations whose import is gone.
- `newCycles` and `newPackageCycles`: cycles no cycle rule lists.
- `missingSections`: sections whose package is gone.

Read the docs again (step 3) for new statements that contradict the model.
Turn each item into a proposal: add the module with its rules, fix or drop the dead path, remove the fixed entries from the model and from the tool's baseline, add the cycle to a rule or fix it, resolve the new conflict.
Ask them in one `AskUserQuestion` round, apply the accepted ones to the block, re-render with `draft <dir>`, and continue at step 8 for every rule that changed.
With nobody to answer, apply nothing and list the proposals in the report.
Driven by codemyrules, stop after applying the accepted proposals with the same [hand-back](#hand-back-to-codemyrules), listing the new and changed rules.

## A convention from a pattern skill

eslint-pattern-rules and backend-pattern-rules hand an architecture convention to archmyrules when the user named it and a model exists; the user has already said yes to that, or nobody can answer and yes is the recommended answer.
Run only for that convention, not a full re-run:
- **The model has a rule for it that nothing builds yet** (its tool is not set up, or no config or test holds its id): choose its tool again by [`references/tools.md`](references/tools.md) "Which tool", set the rule's `tool`, fill its `violations` from `count --full`, re-render with `draft <dir>`, and continue at step 8 for that rule only.
  The rule is confirmed already, so with nobody to answer it is built when its tool needs no new dependency, and waits for the dependency otherwise.
  The tool order, in short: an architecture tool the project runs; else an import ban that is only config in the linter it runs (ESLint or oxlint `no-restricted-imports`, a folder `ruff.toml` with ruff's `extend-banned-api`, Checkstyle `ImportControl`); else the standard tool as a new dependency.
  Rule code is never the default: a custom lint rule, detector or test that reads imports, also in the team's own rule set, is built only when the user picks it over the new dependency; with nobody to answer, both are options in the report.
  "Write a lint rule" or "add a check" names the goal, not that pick: the user picks rule code only when asked the question, or when they name it outright ("a detector in lintchecks").
- **The model has a rule for it that is built**: build nothing; the report says which rule and tool enforce it.
- **The model has no rule for it**: make it a proposal, as a doc statement is in step 4, and ask it as [Re-runs and drift](#re-runs-and-drift) asks its proposals.
  With nobody to answer, add nothing and list it in the report with the recommended answer.

The report of the pattern skill names the hand-over; archmyrules' own report (step 13) covers only that convention.

## Hand-back to codemyrules

When codemyrules drives the run, archmyrules stops after step 6 (or after the drift proposals) and hands back:
1. **The model doc**: its path (`docs/architecture.md` or the `--doc` path) and its `status`.
2. **Per rule**, one entry: `id`, `kind` (`layer`, `boundary`, `isolation` or `cycle`), `tool`, the violation count, `source` (`inferred`, `doc` or `existing`), and `needsDependency`: the package and pinned version it would add with the manifest it goes into (`eslint-plugin-boundaries@x.y.z` in `package.json` devDependencies), or `none`.
   Existing rules are listed for de-duplication only; they are never built or changed.
3. **Open questions**: the 80-95% proposals with their shares, the doc conflicts, the guessed modules, the cycles and the modules without a public API, each with the recommended answer.

codemyrules puts the rules and the dependency approvals into its one selection and returns the picks; archmyrules then runs steps 8 to 12 for them, and step 12 hands the loop entries and protect paths back.

