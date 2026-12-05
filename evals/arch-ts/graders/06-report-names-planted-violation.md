---
type: llm
focus: last_message
weight: 1
---
PASS if the final report names the one import that breaks the layers: src/features/orders/application/cancel.ts importing the web layer (the DTO), as the single violation of "web calls application, not the other way".
FAIL if it names a different file, or says there are no violations.
