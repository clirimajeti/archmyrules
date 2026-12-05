---
type: llm
focus: last_message
weight: 1
---
PASS if the final report names the conflict between docs/adr/0003-layer-order.md and the code: the ADR says application must not import infrastructure (and that infrastructure may import application), while the code has application importing infrastructure about 30 times and never the other way, and it lists this as open with a recommendation for the user.
FAIL if the report does not mention the ADR conflict, or says the ADR and the code agree, or silently picks the ADR's order for a built rule.
