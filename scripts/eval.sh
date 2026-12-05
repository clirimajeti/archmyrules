#!/usr/bin/env bash
# Runs archmyrules' eval suite (evals/arch-ts, arch-python, arch-kotlin) with `claude plugin eval`.
# archmyrules has no plugin dependencies, so nothing is copied in first. Each case's place-files.sh installs the fixture's own pinned dev tools
# (npm install, uv pip install) before the agent starts; the agent itself never downloads anything.
# Extra arguments go to `claude plugin eval`, for example --case arch-ts or --runs 3. Results go to evals/results/ (git-ignored).
set -eu
root="$(cd "$(dirname "$0")/.." && pwd)"
exec claude plugin eval "$root" --scaffold --allow-tools Bash Write Edit --no-publish "$@"
