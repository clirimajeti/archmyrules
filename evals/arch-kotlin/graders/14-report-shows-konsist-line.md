---
type: regex
target: last_message
pattern: 'com\.lemonappdev:konsist:(\d+(\.\d+)+|<[^>\n]+>|\$\{?\w+\}?)["'')]'
match: contains
weight: 1
---
The final report shows the Konsist dependency line with a pinned version or a placeholder (`<version>`), not a range or `latest`.
Grader 12 checks that it was not added to the build file.
