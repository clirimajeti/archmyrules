#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/files/." .
# the eval sandbox has no network: the pinned import-linter (the project's dev dependency) is installed here, before the agent starts
(cd shop-py && uv venv --quiet .venv && uv pip install --quiet --python .venv/bin/python import-linter==2.17)
