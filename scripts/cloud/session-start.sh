#!/bin/sh
# SessionStart hook (see .claude/settings.json). Installs the repo's dependencies in a
# Claude Code cloud session. Does nothing on a local machine.
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
set -eu

cd "$(dirname "$0")/../.."

pnpm install --frozen-lockfile

# Downloads the Solidity compiler (binaries.soliditylang.org) and builds the ABI the web app imports.
pnpm --filter @squeakeasy/contracts compile

# Browser for the Playwright suites (cdn.playwright.dev).
pnpm --filter @squeakeasy/web exec playwright install --with-deps chromium
