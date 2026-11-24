#!/bin/sh
# Deploy SqueakeasyGameV2 (SQUEAKEASY_CONTRACT=v1 for the old SqueakeasyGame) to Sepolia:  pnpm --filter @squeakeasy/contracts deploy:sepolia
#   RPC:  SEPOLIA_RPC_URL if set, else Alchemy built from ALCHEMY_API_KEY (env, or apps/web/.env.local).
#   Key:  SEPOLIA_PRIVATE_KEY if set, else asked for here with input hidden (never stored, never in shell history).
#   SECONDS_PER_MINUTE sets the game clock (default 60; 6 = 10x speed for demos).
set -eu
ENV_FILE="../../apps/web/.env.local"

if [ -z "${SEPOLIA_RPC_URL:-}" ]; then
  if [ -z "${ALCHEMY_API_KEY:-}" ] && [ -f "$ENV_FILE" ]; then
    ALCHEMY_API_KEY=$(sed -n 's/^ALCHEMY_API_KEY=//p' "$ENV_FILE" | head -n 1 | tr -d "\"' \r")
  fi
  if [ -z "${ALCHEMY_API_KEY:-}" ]; then
    echo "No RPC: set SEPOLIA_RPC_URL, or ALCHEMY_API_KEY in apps/web/.env.local." >&2
    exit 1
  fi
  SEPOLIA_RPC_URL="https://eth-sepolia.g.alchemy.com/v2/$ALCHEMY_API_KEY"
  echo "RPC: Alchemy Sepolia" >&2
fi
export SEPOLIA_RPC_URL

if [ -z "${SEPOLIA_PRIVATE_KEY:-}" ]; then
  if [ ! -t 0 ]; then
    echo "No SEPOLIA_PRIVATE_KEY and no terminal to ask for it." >&2
    exit 1
  fi
  trap 'stty echo 2>/dev/null' EXIT INT TERM
  printf 'Deployer private key (input hidden): ' >&2
  stty -echo
  read -r SEPOLIA_PRIVATE_KEY
  stty echo
  printf '\n' >&2
fi
case "$SEPOLIA_PRIVATE_KEY" in 0x*) ;; *) SEPOLIA_PRIVATE_KEY="0x$SEPOLIA_PRIVATE_KEY" ;; esac
export SEPOLIA_PRIVATE_KEY

exec hardhat run scripts/deploy.ts --network sepolia
