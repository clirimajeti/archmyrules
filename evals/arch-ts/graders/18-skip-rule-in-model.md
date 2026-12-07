---
type: regex
pattern: '"id":\s*"web-no-skip-infrastructure"[\s\S]*?"violations":\s*\[\s*\{\s*"from":\s*"[^"]*web/(lookup|OrderLookup)\.(ts|py|kt)"'
target: { source: file, path: shop-ts/docs/architecture.md }
weight: 1
---
