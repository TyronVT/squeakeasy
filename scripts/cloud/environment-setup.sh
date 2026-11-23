#!/bin/bash
# Claude Code cloud environment: paste this whole file into the environment's "Setup script" field.
# System-level only. Repo-level installs run from scripts/cloud/session-start.sh (SessionStart hook).
set -euo pipefail

# Node >= 22.12 (.nvmrc says 22). Use nvm when the image has it.
if [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
  nvm install 22
  nvm alias default 22
fi

node -v

# pnpm, pinned to package.json "packageManager".
corepack enable
corepack prepare pnpm@12.16.1 --activate
pnpm -v
