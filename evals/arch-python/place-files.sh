#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/files/." .
# the eval sandbox has no network: import-linter and its dependencies (exact versions and hashes in requirements.txt) are installed here, before the agent starts
(cd shop-py && uv venv --quiet .venv && uv pip install --quiet --python .venv/bin/python --require-hashes --no-deps -r requirements.txt)
