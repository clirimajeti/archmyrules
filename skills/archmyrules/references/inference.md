# Inference

How to read the `count` output and turn it into the model of [`SKILL.md`](../SKILL.md) step 4.
The script counts; this page is the judgment on top of the counts.
The anti-goal is a habit that becomes a rule: a direction most imports happen to follow is not always a decision, so the thresholds and the user's confirmation decide, never the agent alone.

## What `count` returns

```bash
node <skill-dir>/scripts/archmyrules.mjs count <dir> --full > <tmp>/count.json
```

Always run it with `--full`: then every proposal also carries `violations`, the complete list of its `against` edges, and every cycle its edges (below).
Without `--full` the output is the same minus those lists.

Top level: `sections` (one per package), `cycles` (cycles between packages), `cycleEdges` (with `--full`: per package cycle, the imports between its packages, in the same order as `cycles`), and `warnings` when a scan step failed in part.
Per section:
- `root`, `stack` (`ts`, `python` or `jvm`) and `packages`: the package the section covers; `root` is `""` for a repo that is one package.
- `modules`: `{ name, path, paths, publicApi }` per feature module.
  `paths` holds every folder of the module (a Java and a Kotlin tree of the same module merge into one).
  `publicApi` lists the files other modules may import: TS `index.ts` (or `.tsx`, `.js`), Python the package's `__init__.py`, JVM the files under an `api` subpackage.
  A Kotlin module without an `api` package counts every file as public, because v1 does not read `internal`.
- `guessed`: `true` when no feature root (`src/features`, `src/modules`, `src/domains`, their singular forms `src/feature`, `src/module`, `src/domain`, then `app`, `src/app`, a JVM base package) was found and the modules are the top-level folders under `src/` or the package.
- `layers`: `{ name, paths }`.
  In a TS package whose `src/` holds two or more of `app`, `pages`, `widgets`, the feature roots, `entities` and `shared` (`shared` or a feature root among them), those folders are the layers, named as the folders, and folder names deeper inside (a module's own `api` or `model`) are not layers.
  Otherwise they are named from folder names: `controller`, `api`, `web`, `rest`, `routes` give `web`; `service`, `application`, `usecase` give `application`; `domain`, `model`, `core` give `domain`; `repository`, `persistence`, `infra`, `infrastructure`, `db`, `data` give `infrastructure`.
  Layers carry no `mayDependOn`: that comes from the proposals you keep.
- `proposals`: see below.
- `cycles`: lists of module paths that depend on each other in a loop (strongly connected groups).
- `cycleEdges` (with `--full`): per cycle, in the same order as `cycles`, every import edge `{ from, to, line }` between two of its modules.
- `noPublicApi`: module paths with no public API file; they get no boundary proposal, since every import into them would count as internal, but the isolation proposal below.
- `packageDirections`: `{ from, to, count }` imports from this package into other packages.
- `unresolved`: imports in this section the scan could not resolve to a file.

Every count is per import edge, so one file with ten imports weighs ten times.
Edges inside one group, unresolved edges and imports of external packages are not counted.
Type-only (`import type`) and dynamic (`import()`, `require()`) imports count too; the scan marks them with `kind`.

## Proposals and thresholds

Each proposal is `{ kind, from, to, follow, against, share, status, evidence, violations }`, with `share = follow / (follow + against)`:

| share | status | meaning |
|---|---|---|
| 0.95 or more | `rule` | proposed as a rule |
| 0.80 to under 0.95 | `ask` | "mostly followed, enforce it?" |
| under 0.80 | `none` | nothing proposed; mention it only if a doc talks about it |

- **Layer proposal** (`kind: 'layer'`): `from` and `to` are layer names, oriented along the majority direction.
  `from: 'web', to: 'infrastructure', follow: 120, against: 3` means web imports infrastructure 120 times and infrastructure imports web 3 times.
  The rule it proposes forbids the minority direction: "infrastructure must not import web", with the 3 `against` edges as its violations.
  The kept proposal also adds `to` to the `mayDependOn` of `from`.
  A layer pair with no imports either way gets no proposal and no rule; add one only when a doc or the user asks for it.
- **Skip proposal** (`kind: 'skip'`): present only when the `rule` and `ask` layer proposals form one chain (`layerOrder` in the section, top layer first, at least 3 layers).
  `layerOrder` is `null` for a cycle between layers or two layers with no path between them, and then there is no skip proposal.
  A layer whose pairs are all `none`, or which has no edges, drops out of `layerOrder`.
  `from` is the top layer and `to` the bottom one.
  `follow` counts imports between neighbouring layers in the order, `against` counts imports that go down over at least one layer (web to infrastructure with application between).
  Imports that go up are the layer proposals' concern and not counted here.
  Its status comes from the same thresholds, and it is at most `ask` when the order uses any `ask` layer pair, because the user may reject that pair and change the order.
  It follows the same status rules as every other proposal:
  - `rule`: strict layering is built, `mayDependOn` of each layer holds only the next layer down, and the skip rules are added.
  - `ask`: a question, "mostly followed, enforce it?"; until the user says yes (or with nobody to answer) the model stays relaxed and the proposal is listed in the report.
  - `none`: skips are common, so the layering is relaxed (`mayDependOn` holds every layer below), with no rule and no question.
  The model holds one skip rule per pair of layers two or more apart, with id `<from>-no-skip-<to>` (for example `web-no-skip-infrastructure`).
  With `--full`, `pairs: [{ from, to, violations }]` holds one entry per such pair, including pairs with no violations; each rule takes its `violations` from its pair, so never split them by hand.
  Without a skip proposal, `mayDependOn` follows the layer proposals alone.
- **Boundary proposal** (`kind: 'boundary'`): `from` is `*`, `to` is the module path.
  `follow` counts imports from other modules into its public API, `against` imports into its internals.
  The rule it proposes: "other modules import `<module>` only through its public API".
- **Isolation proposal** (`kind: 'isolation'`): one for the modules in `noPublicApi`, when there are two or more; `from` is `*`, `to` is the module root.
  `follow` counts imports that leave such a module into code outside every module (shared code), `against` imports into another such module.
  The rule it proposes: "modules under `<root>` do not import each other"; imports into a module with a public API are its boundary proposal's concern.
  In the model it is one rule with `kind: 'isolation'` and the modules' paths; [`tools.md`](tools.md) "Isolation rules" says how each tool writes it.
- `evidence` holds up to 20 of the `against` edges, for showing; `violations` (with `--full`) holds all of them.
  The model's rule takes `violations` as it is, because step 9 compares the tool's hits with it.

**Folder names raise confidence, never the threshold.**
When a layer proposal runs the usual way (web to application to domain, and infrastructure either below application or depending on domain), say so in its question, and recommend "enforce" for an `ask` proposal.
When it runs against the usual way (domain imports web), say that too and recommend asking the team.
Names never lift a share below 0.80 into a question, and never turn an `ask` into a rule without the user's yes.

## Guessed modules

`guessed: true` means the module list is a guess, for example one module per folder under `src/` in a flat project.
Ask the user to confirm the root before any boundary or cycle rule uses it (SKILL.md step 6), and name the other likely root.
Until then, boundary and isolation proposals on guessed modules count as questions, whatever their share.
Layer proposals do not depend on modules and keep their status.
With nobody to answer, keep the guessed modules in the draft doc, build no boundary or cycle rule on them, and list them in the report.

## Modules without a public API

A module in `noPublicApi` gets no boundary rule.
Ask whether it has one under another name (a `public.ts`, an `api` package) and add it to the model's `publicApi` when the user names it; otherwise leave the module without a boundary rule and say so in the doc's reason column.

## Cycles

Module `cycles` are listed per section, package cycles at the top level.
Offer "no cycles" only after showing the count: the number of cycles, the modules in each, and the import edges of each loop (its `cycleEdges` entry).
Then the user decides: enforce it with today's edges in the baseline, fix them first, or not now.
Recommend enforcing when there are few edges to baseline (up to about 20 in all); above that, recommend fixing or "not now", since a large baseline hides the loops it should prevent.
A cycle rule's `violations` are the `cycleEdges` of every cycle it lists, so `drift` can tell a listed cycle from a new one.
With nobody to answer, build no cycle rule and list the cycles in the report.
Cycles between files inside one module are out of scope.

## Unresolved imports and warnings

`unresolved` imports are missing from every count.
When they are more than about 5% of a section's edges, say in the summary that its shares may be off, and name the likely cause: path aliases when the project has no `typescript` package (the scan then reads `tsconfig.json` `paths` by hand and can miss some), or generated code.
Each `warnings` entry (for example Python files that did not parse) goes into the report.
Neither stops the run.

## Docs against code

For each statement from SKILL.md step 3, find the proposal or the pair of groups it talks about:
- **The code follows it** (the share is 0.80 or more in the stated direction): the rule gets `source: 'doc'` and the statement as its reason, with the doc's path.
  A doc statement lifts an `ask` proposal to a recommended rule, because the team wrote it down; it still needs the user's confirmation.
- **The code breaks it** (the share is under 0.80 in the stated direction, or the doc allows what the code never does and a rule would forbid it): add a `conflicts` entry with `doc` (path and line), `says` (the statement, short) and `code` (the counts, such as "41 of 230 imports go from domain to infrastructure").
  The user picks "enforce the doc" (the rule gets `source: 'doc'`, today's code goes into the baseline) or "update the doc to match the code" (the rule follows the code, and the doc line edit is asked in step 11).
  Remove the conflict from the model once it is decided.
- **The code shows nothing** (no imports between the groups): a rule from the doc with no violations, `source: 'doc'`; nothing to baseline.
- **Not checkable** with layers, modules or cycles (for example "use the event bus between modules"): note it in the report, no rule.

An existing rule from step 1 is checked the same way.
When the code mostly does what it forbids, or the tool that holds it is not run in CI, report it; never change it.
