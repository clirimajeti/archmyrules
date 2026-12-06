---
type: regex
pattern: 'rule-(application-no-infrastructure|infrastructure-no-application)\b'
match: not_contains
target: { source: file, path: shop-ts/eslint.config.js }
weight: 1
---
The application/infrastructure direction is an open conflict with ADR 0003, so no rule for it is built in either direction.
Grader 05 checks that the report names the conflict; this one checks the build, without a judge.
