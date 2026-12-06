---
type: regex
target: last_message
pattern: '^(?=[\s\S]*\bdraft\b)[\s\S]*\n(#{2,3} |\*\*)Open questions[^\n]*\n(?![\s\S]*\n#{1,3} )(?=[\s\S]*(ADR|0003))(?=[\s\S]*[Rr]ecommend)'
match: contains
weight: 1
---
The final report ends with an `## Open questions` section (no heading after it) that holds the ADR conflict and `Recommended:` answers, and the report says the doc is a draft.
The section may start with a heading or with a bold line (**Open questions**).
