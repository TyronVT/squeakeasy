# Claude Code cloud setup

Three things to paste into the cloud environment's settings, then one prompt per session.

## 1. Setup script

Paste the contents of [`environment-setup.sh`](environment-setup.sh). It installs Node 22 and pnpm 12.16.1.

Dependencies, the contract build and the Playwright browser are installed by [`session-start.sh`](session-start.sh), which `.claude/settings.json` runs as a SessionStart hook. Nothing to paste for that one.

## 2. Network access

If the environment uses a custom allowlist, add these to the default package registries:

```
binaries.soliditylang.org
cdn.playwright.dev
playwright.download.prss.microsoft.com
fonts.googleapis.com
fonts.gstatic.com
```

| Host | Needed for |
|---|---|
| `binaries.soliditylang.org` | Hardhat downloads the Solidity compiler |
| `cdn.playwright.dev`, `playwright.download.prss.microsoft.com` | Playwright's Chromium download |
| `fonts.googleapis.com`, `fonts.gstatic.com` | `next/font` during `pnpm build` |

Full network access also works.

## 3. Environment variables

```
NEXT_PUBLIC_CHAIN_MODE=mock
```

Do **not** add a deployer private key or an RPC key. Milestones P1–P6 run on the mock client and the local FHEVM chain. Sepolia deploys (P0, P7) are run locally by the owner.

## 4. Session prompt

One milestone per session:

```
Do milestone P1 from docs/PIVOT.md. Follow CLAUDE.md. Stop at the milestone's gate, update docs/PROGRESS.md and open a PR.
```

Change `P1` for each later session.

## Check the first session

Ask the session to run `node -v && pnpm -v && pnpm check`. Node must be 22.12 or newer. If `pnpm` is missing, the setup script did not run; if packages are missing, the SessionStart hook did not.
