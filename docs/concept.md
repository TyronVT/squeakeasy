# Hide the vault, let rivals raid it

**Build Tunnel Raiders, the idea that came up in chat, but with the stakes removed and a Clash-of-Clans raid engine underneath.** That makes it the primary pick across all four genres. Players build tunnels with **encrypted trap layouts and a hidden vault lane**, store **encrypted resources**, and raid other players' tunnels while those players are offline. The whole raid resolves in one transaction of about **3-5M HCU** (my estimate; HCU is explained in the terms table below), well under the 20M per-transaction cap ([Zama HCU docs](https://docs.zama.org/protocol/solidity-guides/development-guide/hcu)).

Only FHE (fully homomorphic encryption: the contract computes on data that stays encrypted) delivers this property, and judges can follow it in one sentence: **the chain fights a hidden base whose owner is asleep.** The other privacy tools break it in specific ways:
- **ZK proofs** need the defender online to prove each hit. The MIT ZK Battleship report explicitly leaves that stalling attack out of scope ([MIT report](https://65610.csail.mit.edu/2026/reports/zk_battleship.pdf)).
- **Commit-reveal** exposes the base after the first raid.
- **VRF** can't hide a layout a player chose.

The strategy research ranked this "encrypted base raider" loop **first for grind**. It found no persistent, grindable base-raider on Zama, although two 2024 hackathon prototypes hid a single battle's defenses ([Shadow Warfare](https://ethglobal.com/showcase/shadow-warfare-gxvty); [Stealth Command](https://devfolio.co/projects/stealth-command-the-hidden-fronts-1f6f)).

**Runner-up: Cipher Kennel.** It is a CryptoKitties-style breeding game whose recessive genes nobody can read, not even the owner. It is the easiest strong build and matches the form's hint, "encrypted random numbers for hidden traits and fair draws", almost word for word. Two other picks stand out:
- **Deep Claim**, a shared prospecting world with private, noisy core samples, has the most novel "impossible elsewhere" story.
- **Cold Case**, a weekly encrypted-culprit mystery, is the cheapest.

None of the shortlist involves wagering. Loot, genes and rank are in-game, and FHE's randomness supplies fairness without a stake.

The deadline is **December 14, 23:59 AoE**, on Sepolia. The pool is **5,000 cUSDT**, split 2,500/1,500/1,000, and entries need a 3-minute video presented by a real person ([Season 5 form](https://forms.zama.org/zama-developer-program-mainnet-season-5-confidential-gaming)).

## Sixteen terms a blockchain beginner needs

| Term | Plain meaning, in backend language |
|---|---|
| **FHE / FHEVM** | Fully homomorphic encryption: add, compare or select on encrypted numbers without decrypting them. FHEVM is Zama's Solidity library (`FHE.*`) that brings this to Ethereum-style contracts |
| **Ciphertext / handle** | An encrypted value. The contract stores a *handle*, which works like a foreign key. Off-chain coprocessors hold the actual ciphertext and do the math |
| **euint8 / euint16 / ebool** | Encrypted integer and boolean types. Smaller types cost less, so a trap layout fits in one `euint16` |
| **`FHE.select`** | The encrypted `if`. You can't branch on a secret, so both paths are computed and one is picked. Every code path runs every time ([conditions](https://docs.zama.org/protocol/solidity-guides/smart-contract/logics/conditions)) |
| **`FHE.rand`** | Encrypted random numbers generated on-chain inside a transaction. Bounded draws need a power-of-2 range ([random](https://docs.zama.org/protocol/solidity-guides/smart-contract/operations/random)) |
| **HCU** | Homomorphic complexity units, the "gas" for FHE math. Each transaction is capped at **20M total and 5M sequential depth** ([HCU docs](https://docs.zama.org/protocol/solidity-guides/development-guide/hcu)) |
| **ACL / `FHE.allow`** | A permission table saying which address may decrypt which handle. Grants are permanent ([ACL](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl)) |
| **User vs public decryption** | *User decryption* shows a value privately to one allowed wallet, needs no transaction, and is cached. *Public decryption* shows it to everyone and costs two transactions plus a key-network round trip ([public decryption](https://docs.zama.org/protocol/solidity-guides/smart-contract/oracle)) |
| **KMS** | The key network that decrypts: 13 nodes with a 2/3 threshold, running in AWS Nitro enclaves. Secrecy depends on those nodes not colluding ([litepaper](https://docs.zama.org/protocol/zama-protocol-litepaper)) |
| **Sepolia** | Ethereum's public testnet, with blocks about every 12 seconds. Measured FHE steps there take **about 11.7-13 s** ([Blind Bluff](https://github.com/mashharuki/Minority-Rush)) |
| **VRF** | Verifiable random function: a provably fair random number that becomes **public** as soon as it is delivered |
| **Commit-reveal** | Publish `hash(secret)` now and reveal the secret later. Whoever knows the secret must come back online to reveal it |
| **ZK proof** | Proves something about *your own* secret without showing it. It can't compute over a secret nobody holds, and it can't change one ([HackMD](https://hackmd.io/@lyronctk-seismic/H1EEZAQK3)) |
| **MPC / mental poker** | Several parties jointly hold a secret. It works, but every party must stay online, and any one of them can stall the game |
| **Liveness** | The requirement that some specific person be online for the game to proceed. This is the main weakness FHE removes |
| **Sybil** | One person running many wallets |

## One filter separates FHE games from VRF games

The research across all four genres reduces to one test: **does the hidden state persist, need private answers, and have to be computed on while its owner (or nobody) is online?** If so, FHE is doing work that nothing else on a public chain can do without a trusted server. If a VRF drawn after the player commits would give the same odds, FHE is decoration.

Three failure patterns recur in prior web3 games. Each maps to an FHE property.

**Someone who knows the secret must stay online.** ZK Battleship needs the defender's proof before each shot counts ([MIT report](https://65610.csail.mit.edu/2026/reports/zk_battleship.pdf)). Conquest.eth hid fleet destinations with a two-transaction commit-reveal. Its first alpha made players keep their own computer running to resolve fleets, and the next version asked players to trust the team's agent to resolve fleets and keep the secret ([Conquest devlog](https://conquest-website.vercel.app/devlog/october-2021-update)). An open-source Diplomacy server that encrypts orders leaves the feature **off by default**, because releasing the key needs the player's phone to be awake ([1901](https://github.com/mrosseel/1901)).

**ZK can't decide things that depend on two players' secrets.** Capturing a hidden Stratego piece, a fog-of-war check, or a raid hitting a hidden trap is a "joint predicate" over two secrets. FHE computes it directly. A fog-of-war chess `inCheck` predicate has already run on the live Sepolia coprocessor with threshold-KMS decryption ([0xsoftboi](https://0xsoftboi.github.io/blog/the-other-side-of-the-wall/)).

**"Hidden" values on public chains are readable.** CryptoKitties stored every "hidden" recessive gene in a plain 256-bit integer. The official guide pointed players to a third-party gene reader ([CryptoKitties guide](https://guide.cryptokitties.co/guide/cat-features/genes)). Reverse-engineers predicted kittens with "100% accuracy" before birth, so breeders could wait for a better roll ([Monte Dong](https://medium.com/@montedong/towards-cracking-crypto-kitties-genetic-code-629fcd37b09b)). Axie admitted a community extension displayed recessives that its own site hid ([Axie whitepaper](https://whitepaper.axieinfinity.com/gameplay/breeding)).

**FHE does not fix three things, and the pitch must say so.**
- **Probing.** Every decrypted bit leaks information.
- **Metadata.** Who acted, when, and with how much gas is public.
- **Bots and collusion**, which Paradigm says "fundamentally cannot be prevented" ([Paradigm](https://www.paradigm.xyz/2023/08/the-open-problems-of-onchain-games)).

Trust also moves to Zama's threshold KMS rather than disappearing. The FogChess author warns builders not to "oversell trustless" ([0xsoftboi](https://0xsoftboi.github.io/blog/the-other-side-of-the-wall/)).

The platform sets two more design rules:
- **Async or turn-based loops only.** Twelve-second steps rule out reflex play.
- **Small encrypted state per action.** Typical costs are about 52-59k HCU for a euint8 comparison, about 55k for a select, and about 84-88k for a euint8 add ([HCU docs](https://docs.zama.org/protocol/solidity-guides/development-guide/hcu)), so one transaction holds a few dozen dependent operations.

## Eight concepts across four genres, ranked

Each criterion is scored 1-5; these are my judgments from the research notes. "Buildable" assumes 2-3 full-stack developers who are new to blockchain, with 23 days. "Solo demo" asks whether a judge can play alone.

| # | Concept (genre) | Grind | FHE necessity | Novelty on Zama | Buildable | Solo demo | Total |
|---|---|---|---|---|---|---|---|
| 1 | **Tunnel Raiders / Vault Siege** (strategy) | 5 | 5 | 4 | 3 | 4 | **21** |
| 2 | **Cipher Kennel** (breeding) | 4 | 5 | 4 | 4.5 | 3 | **20.5** |
| 3 | **Deep Claim** (exploration) | 4.5 | 5 | 5 | 2.5 | 3.5 | **20.5** |
| 4 | **Cold Case** (mystery) | 3.5 | 4 | 3.5 | 5 | 4 | **20** |
| 5 | Unidentified (idle ARPG) | 4 | 3.5 | 4 | 4.5 | 3 | 19 |
| 6 | Sealed Deck Duel (card battler) | 5 | 5 | 4.5 | 1.5 | 3 | 19 |
| 7 | Ghost Lineups (auto-battler) | 4 | 4 | 3 | 3.5 | 4 | 18.5 |
| 8 | Blind Moderator Werewolf (social deduction) | 4 | 5 | 4 | 2.5 | 1.5 | 17 |

**Cipher Kennel ranks above Deep Claim** despite the tie, because it is the lower-risk build.

The top pick gets its own section below. The remaining seven follow, most promising first.

### 2. Cipher Kennel: recessive genes nobody can read

**Core loop.** Mint or buy creatures, pair two, wait out a cooldown, and see the child's visible traits. **Grind.** Breed lines to surface rare recessives, infer hidden genes from offspring statistics, and earn "gene test" consumables through daily care that reveal one hidden slot to you alone. Seasonal "breed this target phenotype" bounties and a hidden-potential layer borrowed from Pokémon add depth. Pokémon IVs are hidden 0-31 values per stat, and the Judge that rates them unlocks only after 20 hatched eggs ([Serebii](https://serebii.net/games/ivs.shtml)).

**What's encrypted.** Six traits, each with one dominant and three recessive `euint8` allele slots. The dominant is publicly decrypted at birth so the art can render. Recessives stay encrypted with **no ACL even for the owner** until tested.

**Why only FHE.** VRF fixes the predictable half of CryptoKitties' failure: block-hash lookahead, and Meebits-style mint rerolls that cost the attacker about $20,000 an hour in gas ([OpenZeppelin forum](https://forum.openzeppelin.com/t/understanding-the-meebits-exploit/8281)). But VRF-derived genes sit in public storage, so Kitty Calc-style readers still work. Encryption is the only way to keep a genotype unknown to everyone.

**Prior art.** Zkemon hid creature stats with ZK, storing them off-chain on IPFS ([Zkemon](https://ethglobal.com/showcase/zkemon-okwef)). Zama's ecosystem has only a tutorial "MysteryBox" with one encrypted rarity value ([Labz docs](https://labzee.gitbook.io/labz-docs/advanced/mystery-box)). The breeding slot is open. One risk follows from my reading of the form: its "hidden traits" hint will steer many teams toward hidden-trait NFTs, so expect company.

**Exploits.**
- **Appraisal probing.** If owners can query predicates like "attack ≥ 25", five queries binary-search a 0-31 stat. Offer only a fixed, coarse menu, charge a fee, and add a cooldown.
- **Stale ACL on resale.** The MysteryBox example grants the new owner access without revoking the old one ([Labz docs](https://labzee.gitbook.io/labz-docs/advanced/mystery-box)). Re-derive fresh handles on transfer.
- **Gen-0 farming.** Use Axie-style escalating breed costs: 900 SLP for the first breed, rising to 15,300 for the seventh ([Axie whitepaper](https://whitepaper.axieinfinity.com/gameplay/breeding)).

**Feasibility.** A breed costs **about 4-5M HCU** for six traits (my estimate) and needs one public decryption for the phenotype. It is **highly buildable**: one ERC-721, breeding and gene-test logic, and layered SVG art. **The weakness is the demo.** A judge watches cooldowns rather than playing.

### 3. Deep Claim: a shared world with private core samples

**Core loop.** Each 2-4 week season generates an encrypted ore grid (for example 32×32). **Probing** spends a drill. The contract computes `richness + FHE.rand noise`, and only the prober can decrypt the result. **Claims** are public, but yields stay hidden. **Mining** depletes the cell's encrypted richness. **Grind.** Daily drill allowances, upgrades that lower noise or widen scans, refining, season leaderboards, and account progression that carries across map resets.

**Why only FHE.** The map persists, many players query it, answers are private and noisy, and it *changes* as it is mined. VRF values are public. Commit-reveal needs a map-holder who answers every probe and could front-run the best claims. ZK "can't modify what you don't know" ([HackMD](https://hackmd.io/@lyronctk-seismic/H1EEZAQK3)). To be fair, a trusted web2 server could run all of this. FHE's real value is that **the developers can't see the map either.**

**Prior art.** Influence's prospecting shows a **public** abundance heat map with random core-sample rolls ([Influence guide](https://2puggyfs-organization.gitbook.io/influence/new-to-mining-lets-dig-into-the-topic)). Dark Forest's fog "devolves into a hardware mining race" ([Paradigm](https://www.paradigm.xyz/2023/08/the-open-problems-of-onchain-games)). No FHE persistent prospecting world turned up. **It is the most open slot.** It also answers the open problem Paradigm posed in 2023, before FHEVM was mature.

**Exploits.** Coordinated mapping is the threat (my arithmetic: 200 players at 5 probes a day can cover 1,024 cells in a day if readings are exact). Layer four defences:
- noise that forces repeat probes
- depletion that makes old intel stale
- readings that only the prober can decrypt, so shared intel is unverifiable cheap talk
- seasonal resets

**Feasibility.** A probe is well under 1M HCU (my estimate). The hard part is seeding 1,024 cells. Generate each chunk lazily on its first probe. Map UI and economy balancing make this **the riskiest of the top four** for a beginner team.

### 4. Cold Case: a weekly culprit no one, including you, knows

**Core loop.** Each week `FHE.rand` draws an encrypted case tuple: suspect, location, weapon, time and motive, roughly 2,048 combinations. Daily action points buy **warrants**, binary questions such as "was the weapon in {knife, rope}?". The contract evaluates each one and lets only the asker decrypt the answer. Witness statements lie with player-specific odds, and a **sealed accusation** is scored at week's end. **Grind.** Detective rank, perks (cheaper warrants, more reliable witnesses), streaks and story arcs.

**Why FHE, honestly.** The Last Alibi on Sui already shows that a pre-committed case plus a Groth16 accusation check works for one player ([The Last Alibi](https://ethglobal.com/showcase/the-last-alibi-dctaw)). FHE adds three things: no designer knows the case, one shared case serves thousands of players with no live prover, and sealed accusations stop copying. **If the case were per-player and the designer trusted, commit plus ZK would suffice.**

**Prior art.** Inco's Mentalist, a jam winner, is a murder mystery with **staking** on which suspect lies ([Inco jam](https://www.inco.org/blog/summer-game-jam-winners)). Cold Case differentiates through progression, without a pool.

**Exploits.** Discord answer-sharing is the threat. Score on the fewest warrants used and the earliest correct accusation, and borrow The Last Alibi's rule that every warrant leaves at least two candidate cases in each branch.

**Feasibility.** A warrant costs under 1M HCU. The state is a handful of `euint8` values. **It is the easiest build here.** Its grind cadence is weekly rather than daily.

### 5-8. The rest of the field

**Unidentified** (idle ARPG). Heroes run timed expeditions, and loot drops with encrypted affixes the owner cannot read until it is identified, a real version of Diablo 2's 80-gold Scroll of Identify ([PC Gamer](https://www.pcgamer.com/diablo-2-tome-of-identify-items)). An "unidentified" listing is then provably unpeeked. FHE matters only for that information state and for private loadouts. **For fair drops with public stats, VRF suffices.**

**Sealed Deck Duel.** A Hearthstone-lite with an encrypted deck and hand, plus face-down traps that fire against your public action **while their owner is offline**. That is something no ZK or mental-poker card game can do. Every big web3 TCG runs matches on servers. Gods Unchained "runs off-chain and without fees in Unity" ([Hackernoon](https://hackernoon.com/ethereum-is-the-future-of-gaming-and-wed-like-to-prove-it-78f93add39dc)). The ZK alternative 0xFable needs a ~300 MB trusted-setup file and ships "no-proofs" dev modes ([0xFable](https://github.com/norswap/cards)). The catch is the shuffle: an encrypted 16-card Fisher-Yates costs an estimated **28-42M HCU** and must be split across transactions. **The rules engine alone could eat three weeks.**

**Ghost Lineups.** An auto-battler where you fight encrypted lineups other players submitted earlier, in Super Auto Pets Arena's async style ([SAP wiki](https://superautopets.wiki.gg/wiki/The_Basics)). A faithful front-to-back queue costs an estimated 20-30M HCU and **breaks the per-transaction cap**. Lane combat (5 lanes × 3 rounds) fits in about 8M. Stealth Command already rewrote a hidden-defense auto-battler from ZK to FHE in 2024 ([Devfolio](https://devfolio.co/projects/stealth-command-the-hidden-fronts-1f6f)), so novelty is thinner.

**Blind Moderator Werewolf.** The strongest pure-FHE story in social deduction: the contract becomes the "trustless, blind operator" that Tonk's zkMafia team said commit-reveal and SNARKs alone cannot provide ([Tonk](https://tonk.substack.com/p/deniability-and-mental-mafia)). Starknet published a May 2026 RFP for exactly this genre ([Starknet RFP](https://strk20.starknet.io/rfp/social-deduction-game)). But it needs 7-9 humans per game, and a one-hot vote tally for 8 seats costs about 13M HCU (my estimate) unless split per voter. **A judge testing alone can't feel it.**

### Rejected because a cheaper tool or prior art already covers them

| Concept | Genre | Why it drops out |
|---|---|---|
| Blind Admiral (Battleship/Stratego ladder) | Strategy | ZK Battleship is a standard tutorial. Judges will read it as "Battleship but FHE", though Stratego's two-rank capture is genuinely FHE-only |
| Sealed Orders (Diplomacy-lite) | Strategy | If orders are simply revealed at the deadline, **threshold or timelock encryption suffices**. FHE is needed only when strengths stay hidden, and full adjudication on ciphertext is far too heavy |
| Encrypted Frontier (Dark Forest-lite 4X) | Strategy | The clearest "impossible on public chains" story, but map plus economy is too much in 3 weeks. Deep Claim is the scoped-down version |
| Fog Delve (Minesweeper roguelike) | Exploration | FHE Minesweeper already exists on Sepolia ([craterface77](https://github.yxlr123.workers.dev/craterface77/minesweeper)). Without adjacency hints, **VRF per step suffices** |
| Harvest Exchange (hidden-price farm sim) | Sim | Weather and most price fairness work with **VRF revealed the next day**. FHE only adds skill-weighted private forecasts |
| Hidden Pond (fishing idle) | Sim | **VRF suffices for the catch roll.** Only the shared depleting stock needs FHE |
| Pinpoint (geo-guess) | Exploration | NftGuessr did encrypted `euint32` coordinates on Zama's devnet in 2023 ([Medium](https://medium.com/@jeremcombe/nftguessr-6dcfde3621ac)) |
| Sealed Alchemy / Vaultbreak | Puzzle | Reads as Mastermind or Wordle with a skin. Crackd, a correct FHE Mastermind, did not place in Season 3 ([S3 winners](https://www.zama.org/post/announcing-the-developer-program-mainnet-season-3-winners)) |
| Liar's Dice ladder | Cards | **Commit-reveal plus VRF plus timeout slashing mostly works.** The space is occupied in spirit by Bluff and Barrel ([HackQuest](https://hackquest.io/en/projects/Bluff-and-Barrel)) |
| Court of Whispers (Coup) | Cards | If dealing is fair, **a ZK proof of "card in my hand" handles challenges.** FHE's edge is liveness and simplicity, not impossibility |

## Tunnel Raiders, rebuilt on a raid engine: the primary pick

### Why this one wins

Tunnel Raiders, as proposed in chat, is "Clash of Clans meets Subway Surfers". You build a tunnel with encrypted traps and a hidden vault lane, others raid it, balances are encrypted, and shields and re-rigging follow each raid. Underneath, it is the same loop the strategy research independently named **Vault Siege** and ranked best for grind.

Clash of Clans proves the loop retains players. Raids last at most 3 minutes, take resources and trophies, and earn up to 3 stars. Clan War Leagues add promotion and relegation ([Wikipedia](https://en.wikipedia.org/wiki/Clash_of_Clans)). Mid-core retention analysis credits long, interdependent upgrade paths with rising timers. It also notes that **being raided is itself the push to progress**: optimal play takes about 21 days for one unlock path, and raids can double that ([GameAnalytics](https://www.gameanalytics.com/blog/mid-core-success-part-2-retention)).

Clash of Clans already hides its traps "until they are activated", but it enforces that only on Supercell's servers ([CoC Wiki](https://clashofclans.fandom.com/wiki/Traps)). The fully on-chain strategy games of the MUD era had **no on-chain hidden information at all** ([Primodium](https://world.mirror.xyz/LHd1yHs2zK810-ZmHmFMEbqdqhedNnGWf1sCmS9J9Fo)). Their studio, Lattice, announced its wind-down in April 2026 ([Lattice](https://threadreaderapp.com/thread/2044103611072835744.html)). Crabada is the cautionary case: defender strength was visible, so looting became a bot race that the developers patched with a captcha, which is off-chain trust ([Crabada guide](https://skywing.substack.com/p/crabada-looting-guide)).

The recommendation keeps the Tunnel Raiders fantasy. It changes five things the research flagged:
1. **The reflex runner layer carries no loot.** Dookey Dash cheaters extracted the course seed and edited the client to delete obstacles ([Decrypt](https://decrypt.co/120864/gamers-are-paying-thousands-high-scores-yuga-labs-dookey-dash)), so dodging is presentation only.
2. **Each tunnel holds a rotating deck of layouts**, so what a raider learns goes stale.
3. **Resources are split** between an exposed store and a vault behind the hidden lane.
4. **Contract-run "barbarian camps"** let a judge play alone.
5. **The whole raid resolves in one constant-cost transaction.** A per-fork live raid is a stretch goal.

### Core loop and grind loop

A tunnel has **six forks plus a final gate, each with four lanes**. At each fork one lane is trapped. At the gate one lane leads to the vault.

The **defender** pre-rigs up to three layouts. Each is 7 two-bit choices packed into a `euint16`, and every possible value is a valid layout, so rigging needs no validation ops. The defender also decides how much of the encrypted balance to move from the exposed store into the vault.

The **raider** picks a target from their trophy band and submits an encrypted route of seven lane choices. They then watch a 25-40 second replay while the chain resolves the raid. Each fork survived takes a slice of the store. Reaching the vault lane alive takes a large share of the vault.

**Daily return** comes from several layers:
- Resource production accrues lazily, computed when claimed, so no keeper transactions are needed.
- Upgrades are timer-gated: trap damage, squad HP, store capacity, a fourth layout slot.
- Raids are capped by energy.
- Every raid against you brings a shield period during which re-rigging is free.
- Weekly trophy leagues reset rankings but not base levels.

**Contract-run camps** are generated from `FHE.randEuint16` layouts with seeded stores and refreshed daily. They feed the early economy, so the world never feels empty. They also give a lone judge something to raid in the first minute.

A **weekly event** adds an FHE-native co-op moment: a "Barbarian King" tunnel that everyone raids, with only the global damage total decrypted.

### What's encrypted, and why only FHE works

| State | Type | Who can decrypt |
|---|---|---|
| Layout deck (trap lane per fork plus vault lane) | `euint16[3]` | Nobody but the contract. The defender keeps a local copy of what they rigged |
| Exposed store and vault balance | `euint32` each | Owner |
| Raider's route | `euint16` input | Raider; defender after the raid |
| Per-fork outcomes and loot | `ebool` / `euint32` | Raider and defender, for the replay |
| Stars | `euint8` | Public (decrypted for the trophy ledger) |

Trap and vault positions must meet four conditions at once:
- **fixed before the raid**, so the defender can't move a trap after seeing the route
- **hidden** from raiders, the operator and chain observers
- **reusable** across many raids
- **evaluated while the defender is offline**

Each alternative fails at least one:
- **Commit-reveal** fails reuse. The first reveal exposes the base, and the defender can refuse to reveal.
- **ZK** fails offline evaluation. The defender must prove each raid's hits.
- **VRF** fails because a player-chosen layout isn't random.
- **MPC** requires online parties.
- A **trusted server** works, which is how Clash of Clans does it, but then the operator sees every base.

The encrypted balances add a second FHE effect the strategy research highlighted: they remove the "scout for the fattest loot" meta that makes farming in Clash of Clans deterministic. Raiders see a target's trophies and level but not its gold, so they pick targets without knowing the payout.

### Contract sketch and HCU budget

This is a design proposal. Check every signature against the FHEVM v0.13 API, especially scalar operands on `xor`/`and`/`shr`.

```solidity
// raid(target, encRoute, proof): plaintext checks only (energy, shield, cooldown, trophy band)
euint16 route = FHE.fromExternal(encRoute, proof);
euint16 L     = t.deck[t.next];  t.next = (t.next + 1) % t.deckSize; // rotate layouts
euint16 diff  = FHE.xor(route, L);            // a fork's 2 bits are 00 where route hit the trap
euint8  hp    = SQUAD_HP[level[msg.sender]];  // trivially encrypted plaintext start value
euint32 slice = FHE.shr(t.store, 3);          // 1/8 of the store per fork survived
euint32 loot  = ZERO32;
for (uint j = 0; j < 6; j++) {                // fixed bound: constant cost, no hidden branching
    ebool trapped = FHE.eq(FHE.and(diff, MASK[j]), 0);
    hp   = satSub(hp, FHE.select(trapped, TRAP_DMG[t.trapLvl[j]], 0)); // ge + sub + select
    loot = FHE.add(loot, FHE.select(FHE.gt(hp, 0), slice, ZERO32));
}
ebool vaulted = FHE.and(FHE.gt(hp, 0), FHE.eq(FHE.and(diff, MASK[6]), 0)); // gate bits match
loot = FHE.add(loot, FHE.select(vaulted, FHE.shr(t.vault, 1), ZERO32));
// debit store/vault, credit raider balance, compute stars, allow outcomes to both parties,
// makePubliclyDecryptable(stars); start defender shield (plaintext)
```

The per-op costs give a rough budget (my estimate). Each fork costs one masked compare (about 0.1-0.15M), a saturating subtraction (about 0.2M), and a guarded loot add (about 0.2M), so about **0.5M per fork and about 3M for six forks**. The gate, the debits and credits, and the stars add about 1-2M, for **about 3-5M HCU in total**. The sequential chain through `hp` and `loot` stays near **2M depth**, under the 5M cap.

Bitwise and shift costs on `euint16`/`euint32` are **not in the fetched HCU table**, so measure them on day one. Each raid needs **one public decryption** (stars), which a keeper can batch.

Upgrades paid from an encrypted balance need a one-bit public decryption of "paid". That is two transactions plus about 13 s, which is acceptable in an async game. Making the stored layout re-handle on each re-rig avoids the permanent-ACL trap the MysteryBox example falls into ([Labz docs](https://labzee.gitbook.io/labz-docs/advanced/mystery-box)).

### Exploits and mitigations

| Attack | Mitigation | Residual risk |
|---|---|---|
| Learning a layout by raiding repeatedly | Rotating 3-layout deck; free re-rig during the post-raid shield; per-attacker cooldown on each target; when a deck runs dry, it auto-fills with `FHE.rand` layouts | Raiders learn a defender's *style*, which is the intended meta |
| Estimating vault size from public production rates | Loot and store-to-vault transfers are encrypted, so estimates drift; the vault is only reachable through the hidden lane | Coarse estimates remain possible. Say so in the README |
| Sybil alt bases farmed by a main | Loot comes from the target's real encrypted balance, so empty alts yield nothing; starter resources are time-gated; trophy-band matchmaking | Pair-collusion audits off-chain |
| Defender leaking a layout to a friend | Self-harming, capped by the shield and per-pair cooldowns | Cannot be prevented cryptographically |
| Bots raiding all day | Energy caps; in-game, non-financial rewards. Bots can't see layouts, so they gain only automation | Bots are accepted, as Paradigm advises |
| Transaction-shape leakage | One `raid()` entrypoint with constant op count; never `require` on hidden values ([conditions](https://docs.zama.org/protocol/solidity-guides/smart-contract/logics/conditions)) | Who raided whom is public |
| Forged runner-skin scores | The reflex layer feeds only an unranked cosmetic board | None to the economy |
| Weak randomness for camps and auto-fill | Zama's docs export contains a roadmap note calling random encrypted integers a PRNG "mockup" ([llms-full.txt](https://docs.zama.org/protocol/llms-full.txt)) | Verify before claiming production-grade randomness |

**Hidden traits as a stretch.** Trap "cores" minted with an `FHE.randEuint8` damage roll that only the owner can decrypt would put the form's "hidden traits and fair draws" hint inside the main loop for about 20-30k HCU per roll ([HCU docs](https://docs.zama.org/protocol/solidity-guides/development-guide/hcu)).

## Against Trapline, Lone Wolf and the runner picks

Every earlier pick monetized uncertainty with a cUSDT stake:
- **Trapline**: runners stake on surviving a rival's rigged forks, and trappers bank deaths.
- **Lone Wolf**: lowest unique number takes the pot.
- **Fuse**: a FOMO pot with a hidden end block.
- **Collapse / Cipher Crash**: cash out before a hidden crash point.
- **Blind Sweep**: paid digs for a jackpot cell.

The user's "semi gambling" objection applies to all of them. Tunnel Raiders keeps Trapline's one genuinely strong FHE idea, **player-authored traps evaluated while the author is offline**, and swaps the stake for Clash of Clans' resources, timers and leagues.

| Concept | Money at risk | Weeks of grind | FHE core | Verdict now |
|---|---|---|---|---|
| Trapline | cUSDT stake per run | Weak (trapper reading) | Offline-evaluated authored traps | Rejected: wager loop |
| Lone Wolf / Fuse | Pot entry / keys | None (rounds) | Aggregate over hidden picks / hidden deadline | Rejected: lottery-style |
| Collapse, Blind Sweep | Stake per run or dig | None | Hidden crash point / shared minefield | Rejected; Deep Claim is Blind Sweep's non-gambling heir |
| Glass Tunnel, Ghost Rush, Runner Royale, Sealed Daily Run | Mixed | Weak | VRF mostly sufficient, or too synchronous | Dropped |
| Tunnel Raiders (as proposed) | None | Strong | Same as Trapline, plus encrypted balances | Sound core with gaps: reflex scoring, probing, empty world |
| **Tunnel Raiders (recommended)** | **None** | **Strong (upgrades, leagues, being raided)** | **Plus layout decks, store/vault split, camps** | **Primary pick** |

The earlier rubric scored Trapline 17.5 and Lone Wolf 18, but it weighted addictiveness, not weeks-long grind, and it assumed a solo builder. On this report's rubric, Tunnel Raiders' 21 reflects a team that can split contracts, frontend and keeper work.

The runner skin is still worth having for the video. Because the contract never trusts the reflex layer, it becomes a **week-3 stretch on a finished game**, not a dependency. A 2D lane-pick raid with an animated replay ships first.

## A 23-day team plan with a fallback by November 30

| Dates | Goal | Done when |
|---|---|---|
| **Nov 21-24** | Spikes: Hardhat FHEVM template; `@zama-fhe/react-sdk` in Next.js (not the deprecated relayer SDK, whose support ended Nov 6 ([changelog](https://docs.zama.org/protocol/changelog))); encrypted `euint16` input; user-decrypt latency; public-decrypt round trip; HCU of `xor`/`and`/`shr`; `randEuint16`. Read form pages 2-6 for team and rubric rules | One fork resolved and privately decrypted on Sepolia, with costs logged |
| **Nov 25-30** | Contracts v1: tunnel with layout deck, store/vault, lazy accrual, `raid()`, shields, stars-to-trophies, barbarian camps; mock-mode tests; Sepolia deploy | **Fallback milestone:** raid a camp end to end from a bare UI |
| **Dec 1-5** | PvP matchmaking by trophy band; upgrade timers with paid-bit decryption; tunnel editor; raid replay; session keys; NestJS keeper (batched star reveals, camp refresh, indexer) | A judge rigs a tunnel in one tab and raids it from another. **Contract freeze Dec 5** |
| **Dec 6-10** | Weekly league contract; polish; bots; README with leakage model and measured HCU table. Stretch, in order: Barbarian King event, hidden-trait trap cores, runner skin | Hosted demo stable for 48 hours |
| **Dec 11-13** | 3-minute video with a teammate on camera, X thread tagging @zama, forum post | **Submitted Dec 13** |

A three-person split works:
- one developer on contracts and tests
- one on the Next.js editor and replay
- one on the keeper, bots, indexing and the video

If you fall behind, cut in this order: runner skin, Barbarian King, hidden-trait cores, then the weekly league. Never cut PvP raids against offline defenders, because they carry the "why FHE" story. Past Zama seasons asked for "production-quality demos with polished UX" ([Season 4 post](https://www.zama.org/post/zama-developer-program-mainnet-season-4)), so the last ten days belong to UX, bots and the video. One direct competitor already exists: Blind Bluff ships Indian poker for this same track ([Blind Bluff](https://github.com/mashharuki/Minority-Rush)).

## Conclusion

Asked by genre, the question has a cross-genre answer. The concepts that survive the VRF filter all share **persistent hidden state that someone other than its owner must act on**: a raider against a sleeping base, a breeder against unreadable genes, a prospector against a world nobody mapped, a detective against a case nobody wrote. Games whose secret is only a fair roll (fishing, loot drops, dice, weather) collapse to VRF. Games whose secret belongs to one player and is checked once (Coup, a single authored mystery) collapse to ZK. Grind and FHE turn out to be allies. Weeks-long loops need hidden state that survives repeated probing, and only encryption keeps such state hidden on a public chain.

The practical upshot is that the team's instinct was right twice. Tunnel Raiders was already the strongest idea, because it moved Trapline's authored-trap mechanic from stakes into progression. What the research adds is engineering discipline: layouts that rotate, a reflex layer that touches no loot, and camps that keep the world alive. Three measurements in the first four days decide whether the plan holds: user-decryption latency on Sepolia, the HCU cost of small-integer bitwise operations, and the trustworthiness of `FHE.rand`. If any fails badly, Cipher Kennel is the fallback. It reuses the same SDK, keeper and permit plumbing, and its contract is half the size.