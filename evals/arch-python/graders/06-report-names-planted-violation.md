---
type: llm
focus: last_message
weight: 1
---
PASS if the final report names the one import that breaks the layers: app/orders/web/lookup.py importing the infrastructure layer directly (skipping application), as the single violation of the skip rule web-no-skip-infrastructure.
Any form counts, a table row with the file and the rule included.
FAIL if it names a different file, or says there are no violations.
