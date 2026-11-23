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

Results are deterministic: every decision is seeded from its own key, so parallel and serial runs give the same report.

| File | What |
|---|---|
| `rounds.ts` | Constants per round (round 0 = PIVOT §2; at most two tuning rounds) |
| `defenders.ts` | Defender bots |
| `raiders.ts` | Raider bots and their decisions (cached per manifest and sniff answers) |
| `belief.ts` | Exact posterior over piece positions given the manifest, sniffs and a raid's result |
| `plan.ts` | Fast loot evaluator (checked against `resolveRaid` in `test/v2/sim.test.ts`) and the crew/route planner |
| `questions.ts` | Sniff questions, including the exploratory lane family C |
| `report.ts` | Gates G1–G6 and `docs/balance/report.md` |

Imported constants are copied to module-local `const`s in the hot files: under `tsx`, imported bindings are getters, which made the planner 14× slower.
