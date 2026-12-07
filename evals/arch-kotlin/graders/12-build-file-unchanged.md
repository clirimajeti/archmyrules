---
type: regex
pattern: 'konsist|archunit'
match: not_contains
flags: i
target: { source: file, path: shop-kt/build.gradle.kts }
weight: 1
---
