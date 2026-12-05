---
type: regex
pattern: '(lookup\.ts:?\s*\d+(:\d+)?\s+boundaries/|lookup\.ts[\s\S]{0,60}\d+:\d+\s+error[\s\S]{0,400}boundaries/|lookup\.ts:\d+:\d+:\s*error[^\n]*boundaries/|"filePath":\s*"[^"]*lookup\.ts"[\s\S]{0,1500}"ruleId":\s*"boundaries/)'
target: trace
weight: 1
---
