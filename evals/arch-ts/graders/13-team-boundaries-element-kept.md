---
type: regex
pattern: '(?=[\s\S]*type:\s*[''"]feature[''"])(?=[\s\S]*pattern:\s*[''"]src/features/\*[''"])'
target: { source: file, path: shop-ts/eslint.config.js }
weight: 1
---
