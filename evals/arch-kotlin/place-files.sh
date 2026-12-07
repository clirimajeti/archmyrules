#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/files/." .
# Kotlin-only fixture: nothing to install, the case grades what needs no build tool (the project has no Konsist and gets none)
