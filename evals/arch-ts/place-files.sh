#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/files/." .
# the eval sandbox has no network, so the pinned dev dependencies from package.json are installed here, before the agent starts
(cd shop-ts && npm install --include=dev --no-audit --no-fund --loglevel=error)
