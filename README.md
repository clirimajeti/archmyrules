# archmyrules

An agent skill that infers a project's architecture from its imports.
It is a sub-skill of codemyrules.

## Usage

```
node skills/archmyrules/scripts/archmyrules.mjs scan <dir>
```

It prints `{ stacks, edges, unresolved }` as JSON.
Paths are repo-relative with `/` separators.

## Tests

```
npm test
```

Node 22 or later. No npm dependencies.
