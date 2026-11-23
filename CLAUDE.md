# Squeakeasy

Zama Developer Program Season 5 (Confidential Gaming) entry: mice raid other players' FHE-encrypted burrows. Submission Dec 14, 2026 (AoE). **Feature freeze Dec 10.**

## Read first

1. `docs/PIVOT.md`: the current plan ("Crews & Kinds"). It extends `SPEC.md` and wins where they disagree, once its P1 gate has passed.
2. `SPEC.md`: the original spec. Still authoritative for stack, art tokens, replay, accessibility and performance.
3. `docs/PROGRESS.md`: what is done, what is next, open questions.
4. `docs/CHAIN.md`: contract and chain setup.

## How to work

- **One milestone per session** (`docs/PIVOT.md` §6), in order. Finish with the quality gates below, update `docs/PROGRESS.md`, open a PR, and stop for review. Do not start the next milestone.
- P1 ends at a go / no-go gate. Report the simulation results and stop; the decision is the owner's.
- **Never invent library APIs.** PixiJS v8, GSAP 3 and Zama FHEVM change between versions. Check the installed package's types or the official docs before using a call, especially `FHE.*` and `@zama-fhe/*`.
- All game rules live in `packages/rules` (pure TypeScript). UI, scene and replay code never recompute outcomes; they render what `GameClient` returns.
- Everything must run in mock mode (`NEXT_PUBLIC_CHAIN_MODE=mock`, the default) with no wallet or chain.
- **Privacy rule:** nothing the raider can decrypt may reveal a lane the route did not walk, or any fork after the crew fell. Keep the property test for this green.
- When a milestone splits into independent pieces (asset packs, screens), write the shared type contracts first, then build the pieces with parallel subagents.

## Art and UI

- Art is procedural: Pixi `Graphics` from the tokens in `SPEC.md` §7. No downloaded images, no AI-generated assets, no third-party sprite packs.
- UI pieces use in-world object shapes and textures (paper, wood, tins, labels). **No parallelogram or skewed plates, no hatch fills.**
- Every new character, piece and effect goes in `/dev/gallery` with a play button.
- Voice: warm, short, a little mischievous. Gold is always "gold", never tokens or money.

## Commands

```
pnpm install --frozen-lockfile
pnpm dev                                         # http://localhost:3000
pnpm check                                       # typecheck + lint + tests (all packages)
pnpm build
pnpm --filter @squeakeasy/web check:bundles
pnpm --filter @squeakeasy/web exec playwright test
pnpm --filter @squeakeasy/contracts test         # local FHEVM, no network
```

Node >= 22.12, pnpm 12.16.1 (via corepack).

**Quality gates for every milestone:** `pnpm check`, `pnpm build`, the bundle check and Playwright all pass, with no console errors and zero axe violations.

## Do not do

- **No Sepolia deploys and no private keys** in cloud or automated sessions. `deploy:sepolia` is interactive and is run by the owner locally.
- No wagering, token stakes, loot boxes or randomized pre-reveal effects. No real-time or reflex gameplay.
- No Jira for this repo. Do not create or reference tickets.
- Commits, PR titles, bodies and comments are public: never include Claude Code session links (`https://claude.ai/code/session_…` or a `Claude-Session:` trailer) or links to any issue tracker. Keep the `Co-Authored-By: Claude …` commit line and the `🤖 Generated with [Claude Code](…)` PR line.
- Never commit to `main` directly. Branch, then PR.

## Cloud sessions

Setup lives in `scripts/cloud/` (see its README). `.claude/settings.json` runs `scripts/cloud/session-start.sh` on session start; it does nothing outside a cloud session.
