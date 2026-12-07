# archmyrules

An agent skill that infers your project's architecture from its imports and enforces it in the tools you already run.

Coding agents break an architecture in ways tests do not catch.
A controller calls the repository directly, a feature imports another feature's internals, two modules start to depend on each other.
archmyrules finds the layers, module boundaries and cycles your code already follows, shows them to you in one file, `docs/architecture.md`, and after you confirm, writes them as rules in your own tools.
Old violations go into each tool's own baseline, so CI stays green and only new violations fail.

It is a sub-skill of [codemyrules](https://github.com/clirimajeti/codemyrules), which runs it when you pick the architecture scope.
When you name an architecture rule to eslint-pattern-rules or backend-pattern-rules, they ask you if they can hand it to archmyrules.
You can also use it alone.

## What it checks

- **Layers**: for example web, application, domain and infrastructure, with the direction each may depend on.
- **Module boundaries**: other modules import a module only through its public API (`index.ts`, a Python package's `__init__.py`, a JVM `api` package).
- **Cycles between modules**: shown with their count; you decide whether to enforce "no cycles".

A direction becomes a proposed rule when at least 95% of the imports follow it.
From 80% to 95% it is a question to you.
Below 80% nothing is proposed.
Nothing is enforced until you confirm it.

## Supported tools

The skill uses the first option that exists in your project:

1. **An architecture tool your project already runs.**
2. **The import ban of a linter your project already runs.** This adds no new dependency.
3. **The standard tool for the stack.** This is a new dependency, so the skill adds it only after your yes.

| Stack | 1. Architecture tool | 2. Linter import ban | 3. Standard tool |
|---|---|---|---|
| TypeScript and JavaScript | Nx `@nx/enforce-module-boundaries`, `eslint-plugin-boundaries`, `import/no-restricted-paths`, dependency-cruiser | ESLint or oxlint `no-restricted-imports` | eslint-plugin-boundaries (ESLint 9.24 or later), else dependency-cruiser |
| Python | import-linter | ruff `banned-api` in a `ruff.toml` of the importing folder | import-linter |
| Kotlin | Konsist, ArchUnit, Checkstyle `ImportControl` on the Java side | - | Konsist |
| Java | ArchUnit, Konsist, Checkstyle `ImportControl` | - | ArchUnit |

A linter's import ban matches the import text, not the file it resolves to.
So the skill uses it only when the ban finds exactly the rule's violations, and never for cycles.
Otherwise the rule goes to the standard tool.

The old violations go into each tool's own baseline:

| Tool | Baseline |
|---|---|
| ESLint, also Nx, eslint-plugin-boundaries and `import/no-restricted-paths` | bulk suppressions (`eslint-suppressions.json`) |
| oxlint | an override that gives the violating files their old setting |
| ruff | `# noqa: TID251` on each violating line |
| Checkstyle | the suppressions file of its `SuppressionFilter` |
| dependency-cruiser | the known-violations file |
| import-linter | `ignore_imports` |
| ArchUnit | `FreezingArchRule` and its violation store |
| Konsist | a list of known violations in the test class |

Architecture rules your team wrote are never changed or removed: new rules go beside them.
When a new rule shares a setting with your team's options, for example `no-restricted-imports`, the new setting carries your options too.

The skill writes no custom lint rule, detector or test of its own unless you choose it.
If your team has its own rule set (for example Android Lint checks), the skill asks you: the standard tool or a rule in your rule set.

## No downloads

The skill reads the import graph with its own Node scripts and, for Python, with your project's own Python and the standard `ast` module.
It never runs `npx`, `uvx`, `pip install` or any other download to read your code.

## Installation

### 1. Get the skill

**Claude Code**

```bash
claude plugin marketplace add clirimajeti/archmyrules
claude plugin install archmyrules@archmyrules
```

**Codex, Copilot, Cursor and others**

```bash
npx skills add clirimajeti/archmyrules
```

Run `npx skills update` to update.

**Manual**

Copy `skills/archmyrules/` into your agent's skills folder, for example `~/.claude/skills/archmyrules/`.

### 2. Ask for it

The skill is model-invoked, so there is no command to remember.
Ask in your own words:

- "Enforce our layers."
- "Add architecture tests for our module boundaries."
- "Which architecture rules does our code already follow?"

## How it works

1. **Detects** your stacks, workspace, architecture tools and the rules your team already wrote.
2. **Counts** every import between modules and layers.
3. **Reads your docs** (ADRs, `docs/`, the README, agent docs) and compares what they say with the code.
4. **Drafts `docs/architecture.md`**: diagrams and tables of layers, modules and rules, rendered from one JSON block you can edit.
5. **Stops for you**: you confirm the draft, answer the open questions, and decide each conflict between docs and code.
6. **Builds** each confirmed rule in your tool, with a message that names the rule, the reason with a link to the doc, and the fix.
7. **Verifies** each rule: its hits on your code equal the violations in the doc.
8. **Baselines** the old violations in the tool's native form.
9. **Offers** a pointer line in `CLAUDE.md` or `AGENTS.md`, and to shorten the architecture lines the rules now cover.
10. **Hands over** the rules to the codemyrules feedback loop, so agents meet them while they code.

A later run on a confirmed doc reports drift instead: new modules no rule covers, dead paths, fixed violations, new cycles.

### Layout

```
skills/archmyrules/
├── SKILL.md                    # the workflow
├── agents/openai.yaml          # Codex picker metadata
├── references/
│   ├── inference.md            # reading the counts, thresholds, docs against code
│   └── tools.md                # per tool: rule, message, baseline, loop entry
└── scripts/
    └── archmyrules.mjs         # scan | count | draft | drift
```

## Tests

```bash
npm test
```

Node 22 or later.
No npm dependencies.

## License

MIT
