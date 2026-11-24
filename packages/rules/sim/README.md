# P1 balance simulation

Monte Carlo bots for the "Crews & Kinds" rules (`docs/PIVOT.md` §5). Pure TypeScript on `src/v2`, seeded, no UI or chain.

```
pnpm --filter @squeakeasy/rules sim                 # all rounds, 20,000 raids per pair → docs/balance/
pnpm --filter @squeakeasy/rules sim --raids 1000    # quick look
```

A full run takes about 15 minutes per round on one core. To run rounds in parallel, save each and report them together:

```
pnpm --filter @squeakeasy/rules exec tsx sim/run.ts --rounds "round 0" --save /tmp/r0.json   # one per round, in parallel
pnpm --filter @squeakeasy/rules exec tsx sim/run.ts --from /tmp/r0.json,/tmp/r1.json,/tmp/r2.json
```

All rounds in `docs/balance/` were re-run together in P6 (round 5 added, plus the `repeat-deck` raider), one process per round with `--save`, then reported with `--from`. `--from` reads `--save` files, not `docs/balance/results.json`.

Results are deterministic: every decision is seeded from its own key, so parallel and serial runs give the same report.

| File | What |
|---|---|
| `rounds.ts` | Rules per round: round 0 = PIVOT §2; rounds 1–2 tune constants; rounds 3–4 change rules (hits cost gold; the vault question costs 2 whiskers); round 5 (P6) takes a quarter of the vault instead of half |
| `defenders.ts` | Defender bots |
| `raiders.ts` | Raider bots and their decisions (cached per manifest and sniff answers). `repeat-deck` is G5 with the deck rotating (the second raid meets the next slot); reported beside G5, never a gate |
| `belief.ts` | Exact posterior over piece positions given the manifest, sniffs and a raid's result |
| `plan.ts` | Fast loot evaluator (checked against `resolveRaid` in `test/v2/sim.test.ts`) and the crew/route planner |
| `questions.ts` | Sniff questions: the shipped scout S and vault question B (answered by the rules' `answerSniff`), PIVOT's dropped element family A (kept here for the report), and the exploratory lane family C |
| `report.ts` | Gates G1–G6 and `docs/balance/report.md` |

Imported constants are copied to module-local `const`s in the hot files: under `tsx`, imported bindings are getters, which made the planner 14× slower.
