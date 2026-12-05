---
type: regex
pattern: '(?=[\s\S]*"name":\s*"web")(?=[\s\S]*"name":\s*"application")(?=[\s\S]*"name":\s*"infrastructure")'
target: { source: file, path: shop-kt/docs/architecture.md }
weight: 1
---
