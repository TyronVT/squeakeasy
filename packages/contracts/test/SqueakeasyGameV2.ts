// SqueakeasyGameV2 ("Crews & Kinds", docs/PIVOT.md) against the FHEVM cleartext stack (Hardhat 3 plugin).
// The rules must match packages/rules/src/v2 exactly, the ACL must keep v1's privacy model, and raid, raidCamp,
// rig, sniff and revenge must fit the per-transaction HCU caps with >= 20% headroom (PIVOT §6, P2 cost gate).
import { expect } from 'chai';
import { network } from 'hardhat';
import { STORE_CAP } from '@squeakeasy/rules';
import {
  ELEMENTS,
  GUARD_UNLOCK_COST,
  PIECE_COST,
  PLACED_KINDS,
  REVENGE_TTL_MIN,
  SCOUT_STARTS,
  SNIFFS_PER_SEAL,
  UPGRADES,
  UPGRADE_KEYS,
  VAULT_LOOT_DIV,
  WHISKERS_MAX,
  WHISKER_REGEN_MIN,
  answerSniff,
  covers,
  effectiveLayout,
  emptyManifest,
  isGuard,
  manifestOf,
  manifestProblem,
  packLayout,
  packManifest,
  packRoute,
  packSniff,
  resolveRaid,
  sealSniffRoom,
  shuttersBlockSniff,
  sniffCost,
  spendWhiskers,
  unlockedElements,
  unlockedKinds,
  unpackForkEvents,
  unpackLayout,
  unpackManifest,
  unpackRoute,
  unpackSniff,
  whiskerCap,
  whiskersAt,
  type Crew,
  type Element,
  type Lane,
  type Layout,
  type Manifest,
  type PieceKind,
  type PlacedKind,
  type RaidOutcome,
  type Route,
  type SniffQuestion,
  type WhiskerState,
} from '@squeakeasy/rules/v2';

const { ethers, fhevm, networkHelpers } = await network.create();
const { time } = networkHelpers;

/** One game minute = 1 s by default, so time travel stays small. */
const SPM = 1;
/** The PIVOT cost gate: every measured transaction stays at or under 80% of each per-transaction cap. */
const HEADROOM = 0.2;
/** EIP-7825 (Osaka/Fusaka): the per-transaction gas cap, which the local chain enforces like Sepolia does. */
const TX_GAS_CAP = 16_777_216;
/** Upgrade keys of the v2 contract, in rules v2 UPGRADES order. */
const KEY = Object.fromEntries(UPGRADE_KEYS.map((k, i) => [k, i])) as Record<(typeof UPGRADE_KEYS)[number], number>;

type Signer = Awaited<ReturnType<typeof ethers.getSigners>>[number];
type Game = Awaited<ReturnType<typeof deploy>>['game'];
type Hex = `0x${string}`;

async function deploy(secondsPerMinute = SPM) {
  const lib = await ethers.deployContract('SqueakeasyV2Logic');
  const game = await ethers.deployContract('SqueakeasyGameV2', [secondsPerMinute], {
    libraries: { SqueakeasyV2Logic: await lib.getAddress() },
  });
  const addr = (await game.getAddress()) as Hex;
  return { game, addr };
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
const lane = (r: () => number) => Math.floor(r() * 4) as Lane;

/** A random layout within budget from the unlocked kinds (about a quarter of the forks bare). */
function randomLayout(r: () => number, kindsLevel = 3, budget = 12): Layout {
  const allowed = unlockedKinds(kindsLevel);
  let left = budget;
  const forks = Array.from({ length: 6 }, () => {
    const options = allowed.filter((k) => PIECE_COST[k] <= left);
    const kind: PieceKind = r() < 0.25 || options.length === 0 ? 'empty' : pick(r, options);
    if (kind !== 'empty') left -= PIECE_COST[kind];
    return { kind, lane: lane(r) };
  });
  return { forks, vault: lane(r) };
}

/** A route that often walks into the pieces (and their guards' second lane) and often finds the vault. */
function biasedRoute(r: () => number, layout: Layout): Route {
  const route = layout.forks.map((f) => {
    if (f.kind === 'empty' || r() < 0.35) return lane(r);
    return (f.kind.startsWith('guard') && r() < 0.5 ? (f.lane + 1) % 4 : f.lane) as Lane;
  });
  route.push(r() < 0.5 ? layout.vault : lane(r));
  return route;
}

const randomCrew = (r: () => number, crewLevel = 2): Crew => {
  const ok = unlockedElements(crewLevel);
  return [pick(r, ok), pick(r, ok), pick(r, ok)];
};

async function enc32(addr: Hex, who: Signer, value: number) {
  const e = await fhevm.helpers.encryptUint32({ value, contractAddress: addr, userAddress: who.address as Hex });
  return [e.externalEuint32, e.inputProof] as const;
}
const dec32 = (addr: Hex, who: Signer, h: string) =>
  fhevm.helpers.decryptUint32({ euint32: h as Hex, contractAddress: addr, userAddress: who.address as Hex });
const dec8 = (addr: Hex, who: Signer, h: string) =>
  fhevm.helpers.decryptUint8({ euint8: h as Hex, contractAddress: addr, userAddress: who.address as Hex });
const dec16 = (addr: Hex, who: Signer, h: string) =>
  fhevm.helpers.decryptUint16({ euint16: h as Hex, contractAddress: addr, userAddress: who.address as Hex });
const decB = (addr: Hex, who: Signer, h: string) =>
  fhevm.helpers.decryptBool({ ebool: h as Hex, contractAddress: addr, userAddress: who.address as Hex });

async function expectDenied(p: Promise<unknown>) {
  let denied = false;
  try {
    await p;
  } catch {
    denied = true;
  }
  expect(denied, 'decryption should be refused by the ACL').to.eq(true);
}

async function balances(game: Game, addr: Hex, who: Signer) {
  const p = await game.getPlayer(who.address);
  return { store: await dec32(addr, who, p.store), vault: await dec32(addr, who, p.vault) };
}

async function rig(game: Game, addr: Hex, who: Signer, slot: number, layout: Layout | number, manifest: Manifest | number) {
  const packed = typeof layout === 'number' ? layout : packLayout(layout);
  const m = typeof manifest === 'number' ? manifest : packManifest(manifest);
  return (await game.connect(who).rig(slot, ...(await enc32(addr, who, packed)), m)).wait();
}

async function raid(game: Game, addr: Hex, who: Signer, target: Signer, route: Route, crew: Crew) {
  return (await (await game.connect(who).raid(target.address, ...(await enc32(addr, who, packRoute(route, crew))))).wait())!;
}

const lastRaidId = async (game: Game) => (await game.raidCount()) - 1n;

/** Every question the contract accepts: the vault question and the eight scouts. */
const QUESTIONS: SniffQuestion[] = [
  { family: 'vaultUpper' },
  ...SCOUT_STARTS.flatMap((from) => ([0, 1, 2, 3] as Lane[]).map((lane): SniffQuestion => ({ family: 'scout', lane, from }))),
];

/** Sniff `target` as `who`; returns the receipt, the sniff id and the parsed `Sniffed` event. */
async function sniff(game: Game, who: Signer, target: Signer, q: SniffQuestion | number) {
  const packed = typeof q === 'number' ? q : packSniff(q);
  const receipt = (await (await game.connect(who).sniff(target.address, packed)).wait())!;
  const ev = receipt.logs.map((l) => game.interface.parseLog(l)).find((l) => l?.name === 'Sniffed')!;
  expect(ev, 'Sniffed event').to.not.eq(undefined);
  return { receipt, id: ev.args.sniffId as bigint, ev: ev.args };
}

const blockTime = async (receipt: { blockNumber: number }) => (await ethers.provider.getBlock(receipt.blockNumber))!.timestamp;

/** A raid's outcome read straight from the cleartext DB (no ACL): for rules parity. */
async function readOutcome(game: Game, id: bigint) {
  const r = await game.getRaid(id);
  const db = fhevm.cleartextDb;
  const hpAfter: number[] = [];
  for (const h of r.hpAfter) hpAfter.push(await db.readUint16({ euint16: h as Hex }));
  return {
    r,
    hpAfter,
    forkEvents: unpackForkEvents(await db.readUint16({ euint16: r.forkEvent as Hex })),
    storeSlice: await db.readUint32({ euint32: r.storeSlice as Hex }),
    storeLoot: await db.readUint32({ euint32: r.storeLoot as Hex }),
    vaultLoot: await db.readUint32({ euint32: r.vaultLoot as Hex }),
    vaulted: await db.readBool({ ebool: r.vaulted as Hex }),
    stars: await db.readUint8({ euint8: r.stars as Hex }),
    routeCrew: await db.readUint32({ euint32: r.route as Hex }),
  };
}

/** Decrypt a raid as `who` through the ACL (must be raider or defender). */
async function decryptOutcome(game: Game, addr: Hex, who: Signer, id: bigint) {
  const r = await game.getRaid(id);
  const hpAfter: number[] = [];
  for (const h of r.hpAfter) hpAfter.push(await dec16(addr, who, h));
  return {
    hpAfter,
    forkEvents: unpackForkEvents(await dec16(addr, who, r.forkEvent)),
    storeSlice: await dec32(addr, who, r.storeSlice),
    storeLoot: await dec32(addr, who, r.storeLoot),
    vaultLoot: await dec32(addr, who, r.vaultLoot),
    vaulted: await decB(addr, who, r.vaulted),
    routeCrew: await dec32(addr, who, r.route),
  };
}

function expectParity(got: Awaited<ReturnType<typeof readOutcome>>, want: RaidOutcome, label: string) {
  expect(got.hpAfter, `${label} hpAfter`).to.deep.eq(want.hpAfter);
  expect(got.forkEvents, `${label} forkEvents`).to.deep.eq(want.forkEvents);
  expect(got.storeSlice, `${label} storeSlice`).to.eq(want.storeSlice);
  expect(got.storeLoot, `${label} storeLoot`).to.eq(want.storeLoot);
  expect(got.vaulted, `${label} vaulted`).to.eq(want.vaulted);
  expect(got.vaultLoot, `${label} vaultLoot`).to.eq(want.vaultLoot);
  expect(got.stars, `${label} stars`).to.eq(want.stars);
}

/**
 * Buy one level of `key` through the real two-transaction flow, waiting for gold and the build. With
 * `poke` false the finished build is left for the player's next transaction to apply.
 */
async function levelUp(game: Game, who: Signer, key: number, spm: number, poke = true) {
  const level = Number((await game.getPlayer(who.address)).levels[key]);
  for (let tries = 0; ; tries++) {
    expect(tries, 'upgrade never paid').to.be.lessThan(5);
    await time.increase(600 * spm); // ~1200 gold of production (pantry capped at 2000)
    await (await game.connect(who).startUpgrade(key)).wait();
    const p = await game.getPlayer(who.address);
    const paid = await fhevm.helpers.decryptPublicBoolWithSignatures({ ebool: p.builderPaid as Hex });
    const a = paid.checkSignaturesArgs;
    await (await game.connect(who).confirmUpgrade(a.abiEncodedCleartexts, a.decryptionProof)).wait();
    if (paid.clearValue) break;
  }
  // The build timer the contract set is the rules' time for this level (and the mock's: it reads the same table).
  const b = await game.getPlayer(who.address);
  expect(Number(b.builderDone - b.builderStart), `${UPGRADE_KEYS[key]} ${level} build time`).to.eq(UPGRADES[UPGRADE_KEYS[key]!].minutes(level) * spm);
  await time.increase(Number(await game.upgradeMinutes(key, level)) * spm);
  if (!poke) return;
  await (await game.poke(who.address)).wait();
  expect(Number((await game.getPlayer(who.address)).levels[key])).to.eq(level + 1);
}

/** Read the per-transaction HCU caps from the stack's HCULimit contract. */
async function hcuCaps(addr: Hex) {
  const { CoprocessorAddress } = await fhevm.getCoprocessorConfig(addr);
  const executor = new ethers.Contract(CoprocessorAddress, ['function getHCULimitAddress() view returns (address)'], ethers.provider);
  const limit = new ethers.Contract(
    await executor.getFunction('getHCULimitAddress')(),
    ['function getMaxHCUPerTx() view returns (uint48)', 'function getMaxHCUDepthPerTx() view returns (uint48)'],
    ethers.provider,
  );
  return {
    global: Number(await limit.getFunction('getMaxHCUPerTx')()),
    depth: Number(await limit.getFunction('getMaxHCUDepthPerTx')()),
  };
}

/** The worst HCU seen per transaction kind, for the cost report at the end of the suite. */
const worst: Record<string, { global: number; depth: number; gas: bigint }> = {};
async function measure(kind: string, hash: string, gasUsed: bigint) {
  const h = await fhevm.computeTransactionHCU(hash);
  const w = (worst[kind] ??= { global: 0, depth: 0, gas: 0n });
  w.global = Math.max(w.global, h.globalHCU);
  w.depth = Math.max(w.depth, h.maxHCUDepth);
  if (gasUsed > w.gas) w.gas = gasUsed;
  return h;
}

/** Manifest-check revert reason, as the contract names it, for the rules' player-facing reason. */
function problemError(m: Manifest, kinds: number, budget: number): string | null {
  const p = manifestProblem(m, { kinds, budget });
  if (p === null) return null;
  if (p.startsWith('Only')) return 'TooManyPieces';
  if (p.includes('locked')) return 'KindLocked';
  if (p.includes('budget')) return 'OverBudget';
  return 'BadManifest';
}

describe('SqueakeasyGameV2', function () {
  let alice: Signer, bob: Signer, carol: Signer;

  before(async function () {
    [alice, bob, carol] = await ethers.getSigners();
  });

  it('pure rules: fork tables, upgrade costs and times, piece costs match rules v2', async function () {
    const { game } = await deploy();
    expect(Number(await game.UPGRADE_KEYS())).to.eq(UPGRADE_KEYS.length);
    // Guards are pricier: the kinds level that unlocks them (its last) costs 1,500 gold on both sides.
    expect(Number(await game.upgradeCost(KEY.kinds, UPGRADES.kinds.max - 1))).to.eq(GUARD_UNLOCK_COST).and.to.eq(1500);
    expect(Number(await game.upgradeCost(KEY.kinds, 1))).to.eq(600);
    for (const k of UPGRADE_KEYS) {
      const u = UPGRADES[k];
      expect(Number(await game.upgradeMax(KEY[k])), k).to.eq(u.max);
      for (let l = 0; l <= u.max; l++) {
        expect(Number(await game.upgradeCost(KEY[k], l)), `${k} ${l}`).to.eq(u.cost(l));
        expect(Number(await game.upgradeMinutes(KEY[k], l)), `${k} ${l}`).to.eq(u.minutes(l));
      }
    }
    await expect(game.upgradeMax(UPGRADE_KEYS.length)).to.be.revertedWithCustomError(game, 'BadUpgrade');
    // The fork table entry for (crew level, lead, kind) is exactly what resolveRaid deals that lead on a covered
    // lane: damage / 5 (bits 0–4), event (bits 5–6), clean (bit 7). A locked element reads as plain.
    for (let level = 0; level <= 2; level++) {
      const t = await game.forkTable(level);
      for (const [c, el] of ELEMENTS.entries()) {
        const lead: Element = unlockedElements(level).includes(el) ? el : 'plain';
        for (const kind of [...PLACED_KINDS, 'empty'] as PieceKind[]) {
          const layout: Layout = { forks: Array.from({ length: 6 }, () => ({ kind, lane: 0 as Lane })), vault: 3 };
          const o = resolveRaid([0, 0, 0, 0, 0, 0, 0], [lead, lead, lead], layout, 0, 0);
          const code = (packLayout(layout) >> 2) & 7;
          const entry = Number((t >> BigInt(64 * c + 8 * code)) & 0xffn);
          const label = `level ${level}: ${el} vs ${kind}`;
          expect((entry >> 5) & 3, label).to.eq(['clear', 'hit', 'weak', 'countered'].indexOf(o.forkEvents[0]!));
          expect(5 * (entry & 31), label).to.eq(100 - o.hpAfter[0]!);
          expect(entry >> 7, label).to.eq(o.hpAfter[0] === 100 ? 1 : 0);
        }
      }
    }
  });

  it('checkManifest mirrors manifestProblem on 400 random manifests and levels', async function () {
    const { game } = await deploy();
    const r = rng(77);
    for (let i = 0; i < 400; i++) {
      const m = emptyManifest();
      const n = Math.floor(r() * 8);
      for (let k = 0; k < n; k++) m[pick(r, PLACED_KINDS)]++;
      for (const k of PLACED_KINDS) m[k] = Math.min(m[k], 7);
      const kinds = Math.floor(r() * 4);
      const budget = Math.floor(r() * 4);
      const want = problemError(m, kinds, budget);
      const call = game.checkManifest(packManifest(m), kinds, budget);
      if (want === null) await call;
      else await expect(call, JSON.stringify({ m, kinds, budget })).to.be.revertedWithCustomError(game, want);
    }
    // Bits above the seven 3-bit counts are rejected.
    await expect(game.checkManifest(1 << 21, 3, 3)).to.be.revertedWithCustomError(game, 'BadManifest');
  });

  it('registers with valid auto-fill layouts and public manifests; only the owner reads them', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    const p = await game.getPlayer(alice.address);
    expect(p.trophies).to.eq(120n);
    expect(p.energy).to.eq(5n);
    expect(p.deckSize).to.eq(3n);
    expect(p.levels.map(Number)).to.deep.eq([0, 0, 0, 0, 0, 0, 0]);
    expect(await balances(game, addr, alice)).to.deep.eq({ store: 600, vault: 400 });
    const auto = Number(await game.AUTO_FILL_MANIFEST());
    for (let s = 0; s < 4; s++) {
      expect(Number(p.manifests[s])).to.eq(auto);
      expect(p.saved[s]).to.eq(false);
      const layout = unpackLayout(await dec32(addr, alice, p.deck[s]));
      // A valid v2 layout that matches its public manifest, within budget, from kinds unlocked at level 0.
      expect(manifestOf(layout)).to.deep.eq(unpackManifest(auto));
      expect(manifestProblem(unpackManifest(auto), { kinds: 0, budget: 0 })).to.eq(null);
      expect(await decB(addr, alice, p.honest[s])).to.eq(true);
      await expectDenied(dec32(addr, bob, p.deck[s]));
    }
    expect(await game.nextManifest(alice.address)).to.eq(BigInt(auto));
    await expectDenied(dec32(addr, bob, p.store));
    await expect(game.connect(alice).register('again')).to.be.revertedWithCustomError(game, 'AlreadyRegistered');
    await expect(game.connect(bob).register('')).to.be.revertedWithCustomError(game, 'BadName');
    const reg = await (await game.connect(bob).register('bob')).wait();
    await measure('register', reg!.hash, reg!.gasUsed);
  });

  it('rig: stores the manifest publicly, checks it in plaintext, charges the re-rig fee', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    const layout: Layout = {
      forks: [
        { kind: 'spike', lane: 1 },
        { kind: 'grate', lane: 2 },
        { kind: 'empty', lane: 0 },
        { kind: 'grate', lane: 3 },
        { kind: 'spike', lane: 0 },
        { kind: 'grate', lane: 1 },
      ],
      vault: 2,
    };
    const m = manifestOf(layout);
    const receipt = await rig(game, addr, alice, 0, layout, m);
    await measure('rig', receipt!.hash, receipt!.gasUsed);
    let p = await game.getPlayer(alice.address);
    expect(p.saved[0]).to.eq(true);
    expect(Number(p.manifests[0])).to.eq(packManifest(m));
    expect(await dec32(addr, alice, p.deck[0])).to.eq(packLayout(layout));
    expect(await decB(addr, alice, p.honest[0])).to.eq(true);
    // Re-rig: 50 gold (production ticks by the second; allow for it).
    const before = (await balances(game, addr, alice)).store;
    await rig(game, addr, alice, 0, layout, m);
    const after = (await balances(game, addr, alice)).store;
    expect(before - after).to.be.within(45, 50);
    // Plaintext checks, with the player's own levels.
    const axe = { ...emptyManifest(), axe: 1 };
    await expect(rig(game, addr, alice, 1, randomLayout(rng(1), 0), axe)).to.be.revertedWithCustomError(game, 'KindLocked');
    await expect(rig(game, addr, alice, 1, 0, 7)).to.be.revertedWithCustomError(game, 'TooManyPieces'); // 7 spikes (packManifest refuses it)
    await expect(rig(game, addr, alice, 3, layout, m)).to.be.revertedWithCustomError(game, 'BadSlot');
    p = await game.getPlayer(alice.address);
    expect(p.saved[1]).to.eq(false);
  });

  it('a layout that does not match its manifest defends nothing (vault lane kept)', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    await (await game.connect(bob).register('bob')).wait();
    // Spikes everywhere, but the manifest claims two grates and one spike.
    const layout: Layout = { forks: Array.from({ length: 6 }, () => ({ kind: 'spike' as const, lane: 2 as Lane })), vault: 1 };
    const claimed = { ...emptyManifest(), grate: 2, spike: 1 };
    for (let s = 0; s < 3; s++) await rig(game, addr, bob, s, layout, claimed);
    const p = await game.getPlayer(bob.address);
    expect(await decB(addr, bob, p.honest[0])).to.eq(false);
    const eff = effectiveLayout(layout, claimed);
    expect(eff.forks.every((f) => f.kind === 'empty')).to.eq(true);
    expect(unpackLayout(await dec32(addr, bob, p.deck[0]))).to.deep.eq(eff);
    // The raider walks straight down the spiked lane and through the back door: nothing hurts.
    const route: Route = [2, 2, 2, 2, 2, 2, 1];
    await raid(game, addr, alice, bob, route, ['plain', 'plain', 'plain']);
    const got = await readOutcome(game, await lastRaidId(game));
    expect(got.hpAfter).to.deep.eq([100, 100, 100, 100, 100, 100]);
    expect(got.forkEvents.every((e) => e === 'clear')).to.eq(true);
    expect(got.vaulted).to.eq(true);
    expect(got.stars).to.eq(3);
    expectParity(got, resolveRaid(route, ['plain', 'plain', 'plain'], eff, got.storeSlice * 8, 400), 'mismatch');
    expect(Number(got.r.manifest)).to.eq(packManifest(claimed));
  });

  describe('rules parity with @squeakeasy/rules/v2 on 200 random raids', function () {
    // A slow game clock (one game minute per real hour) so production cannot blur the exact balance checks.
    const SLOW = 3600;
    let game: Game, addr: Hex;
    let snapshot: Awaited<ReturnType<typeof networkHelpers.takeSnapshot>>;

    before(async function () {
      this.timeout(600_000);
      ({ game, addr } = await deploy(SLOW));
      const ra = await (await game.connect(alice).register('alice')).wait();
      const rb = await (await game.connect(bob).register('bob')).wait();
      const tA = (await ethers.provider.getBlock(ra!.blockNumber))!.timestamp;
      const tB = (await ethers.provider.getBlock(rb!.blockNumber))!.timestamp;
      // Alice gets every crew element, Bob every piece kind, through the real upgrade flow.
      await levelUp(game, alice, KEY.crew, SLOW);
      await levelUp(game, alice, KEY.crew, SLOW);
      for (let l = 0; l < 3; l++) await levelUp(game, bob, KEY.kinds, SLOW);
      // Line the clock up with both players' production minute, accrue everything, so the cases below never
      // cross a minute.
      const now = await time.latest();
      await time.increaseTo(tB + Math.ceil((now - tB) / SLOW + 1) * SLOW + 1);
      expect((await time.latest() - tA) % SLOW).to.be.lessThan(120);
      for (const who of [alice, bob]) await (await game.poke(who.address)).wait();
      snapshot = await networkHelpers.takeSnapshot();
    });

    it('hpAfter, forkEvent, loot, vault, stars and every balance match resolveRaid', async function () {
      this.timeout(900_000);
      const r = rng(4242);
      const cap = STORE_CAP[0];
      for (let i = 0; i < 200; i++) {
        await snapshot.restore();
        const label = `case ${i}`;
        // Vary both players' pantry/vault split (bank amounts are encrypted and clamped).
        if (r() < 0.8) await (await game.connect(bob).bank(true, ...(await enc32(addr, bob, Math.floor(r() * 2400))))).wait();
        if (r() < 0.5) await (await game.connect(alice).bank(r() < 0.5, ...(await enc32(addr, alice, Math.floor(r() * 2400))))).wait();
        // One raid in ten meets an unsealed slot (the auto-fill layout).
        const autoFill = r() < 0.1;
        let layout = randomLayout(r);
        if (autoFill) {
          layout = unpackLayout(await dec32(addr, bob, (await game.getPlayer(bob.address)).deck[0]));
        } else {
          await rig(game, addr, bob, 0, layout, manifestOf(layout));
        }
        const crew = randomCrew(r);
        const route = biasedRoute(r, layout);
        const bobBefore = await balances(game, addr, bob);
        const aliceBefore = await balances(game, addr, alice);
        expect(await game.pendingProduction(bob.address)).to.eq(0n);
        expect(await game.pendingProduction(alice.address)).to.eq(0n);

        const receipt = await raid(game, addr, alice, bob, route, crew);
        await measure('raid', receipt.hash, receipt.gasUsed);
        const id = await lastRaidId(game);
        const got = await readOutcome(game, id);
        const want = resolveRaid(route, crew, layout, bobBefore.store, bobBefore.vault, 'rival');
        expectParity(got, want, label);
        expect(unpackRoute(got.routeCrew), label).to.deep.eq({ route, crew });
        expect(got.r.autoFilled, label).to.eq(autoFill);
        expect(Number(got.r.manifest), label).to.eq(packManifest(manifestOf(layout)));
        expect(Number(got.r.crewLevel), label).to.eq(2);

        // Exact balances: the defender loses the loot; the raider gains it, pantry first, the rest to the vault.
        const bobAfter = await balances(game, addr, bob);
        expect(bobAfter, label).to.deep.eq({ store: bobBefore.store - want.storeLoot, vault: bobBefore.vault - want.vaultLoot });
        const total = want.storeLoot + want.vaultLoot;
        const toStore = Math.min(total, cap - aliceBefore.store);
        expect(await balances(game, addr, alice), label).to.deep.eq({
          store: aliceBefore.store + toStore,
          vault: aliceBefore.vault + total - toStore,
        });

        // Every tenth case, also decrypt through the ACL as raider and as defender.
        if (i % 10 === 0) {
          for (const who of [alice, bob]) {
            const d = await decryptOutcome(game, addr, who, id);
            expect(d.hpAfter, label).to.deep.eq(want.hpAfter);
            expect(d.forkEvents, label).to.deep.eq(want.forkEvents);
            expect(d.storeLoot + d.vaultLoot, label).to.eq(total);
            expect(d.routeCrew, label).to.eq(packRoute(route, crew));
          }
        }
      }
      await snapshot.restore();
    });
  });

  it('a crew element the raider has not unlocked fights as plain (no revert)', async function () {
    const { game, addr } = await deploy(3600);
    await (await game.connect(alice).register('alice')).wait();
    await (await game.connect(bob).register('bob')).wait();
    // Bob's auto-fill is spikes and ember grates. Unlocked, an iron lead would counter a grate and a frost lead
    // would be weak to it; at crew level 0 both fight as plain.
    for (const [i, el] of (['iron', 'frost'] as const).entries()) {
      if (i > 0) await time.increase(241 * 3600); // shutters back up
      const pBob = await game.getPlayer(bob.address);
      const defended = unpackLayout(await dec32(addr, bob, pBob.deck[Number(pBob.next)]));
      const route = [...defended.forks.map((f) => f.lane), defended.vault] as Route;
      const crew: Crew = [el, el, el];
      await raid(game, addr, alice, bob, route, crew);
      const got = await readOutcome(game, await lastRaidId(game));
      const asPlain = resolveRaid(route, ['plain', 'plain', 'plain'], defended, got.storeSlice * 8, 0);
      expect(got.hpAfter, el).to.deep.eq(asPlain.hpAfter);
      expect(got.forkEvents, el).to.deep.eq(asPlain.forkEvents);
      expect(resolveRaid(route, crew, defended, got.storeSlice * 8, 0).forkEvents, el).to.not.deep.eq(asPlain.forkEvents);
      // The route+crew reads back as sent, so the replay can show the locked mouse.
      expect(unpackRoute(got.routeCrew).crew).to.deep.eq(crew);
      expect(Number(got.r.crewLevel)).to.eq(0);
    }
  });

  it('privacy: only raider and defender read the replay; only the defender reads the layout', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    await (await game.connect(bob).register('bob')).wait();
    const layout = randomLayout(rng(9), 0);
    await rig(game, addr, bob, 0, layout, manifestOf(layout));
    const route: Route = [0, 1, 2, 3, 0, 1, 2];
    const crew: Crew = ['ember', 'plain', 'ember'];
    await raid(game, addr, alice, bob, route, crew);
    const id = await lastRaidId(game);
    const r = await game.getRaid(id);
    // Raider and defender: the full replay data, including the route+crew.
    for (const who of [alice, bob]) {
      const d = await decryptOutcome(game, addr, who, id);
      expect(d.routeCrew).to.eq(packRoute(route, crew));
      await dec32(addr, who, r.storeSlice);
    }
    // A third party: nothing at all.
    for (const h of r.hpAfter) await expectDenied(dec16(addr, carol, h));
    await expectDenied(dec16(addr, carol, r.forkEvent));
    await expectDenied(dec32(addr, carol, r.route));
    await expectDenied(dec32(addr, carol, r.storeSlice));
    await expectDenied(dec32(addr, carol, r.storeLoot));
    await expectDenied(dec32(addr, carol, r.vaultLoot));
    await expectDenied(decB(addr, carol, r.vaulted));
    await expectDenied(dec32(addr, carol, r.layout));
    // The defending layout: the defender only.
    expect(await dec32(addr, bob, r.layout)).to.eq(packLayout(layout));
    await expectDenied(dec32(addr, alice, r.layout));
    // The raider can't read the defender's deck, its honesty flag or balances.
    const pBob = await game.getPlayer(bob.address);
    for (let s = 0; s < 4; s++) {
      await expectDenied(dec32(addr, alice, pBob.deck[s]));
      await expectDenied(decB(addr, alice, pBob.honest[s]));
    }
    await expectDenied(dec32(addr, alice, pBob.store));
    await expectDenied(dec32(addr, alice, pBob.vault));
    // Stars: public. HP and fork events: not public.
    const stars = await fhevm.helpers.decryptPublicUint8({ euint8: r.stars as Hex });
    expect(stars).to.be.within(0, 3);
    await expectDenied(fhevm.helpers.decryptPublicUint16({ euint16: r.hpAfter[0] as Hex }));
    await expectDenied(fhevm.helpers.decryptPublicUint16({ euint16: r.forkEvent as Hex }));
  });

  it('privacy property: nothing decryptable reveals an unwalked lane or a fork after the fall', async function () {
    // Two layouts that differ only off the walked path (other lanes, and forks after the crew falls) must give
    // the raider identical decryptable data.
    const { game, addr } = await deploy(3600);
    await (await game.connect(alice).register('alice')).wait();
    await (await game.connect(bob).register('bob')).wait();
    const crew: Crew = ['plain', 'plain', 'plain'];
    const route: Route = [0, 0, 0, 0, 0, 0, 0];
    // Two spikes on lane 0 at F1, F2 kill the crew at F2 (50 + 50). F3..F6 differ between the two layouts.
    const base: Layout = {
      forks: [
        { kind: 'spike', lane: 0 },
        { kind: 'spike', lane: 0 },
        { kind: 'spike', lane: 0 },
        { kind: 'empty', lane: 0 },
        { kind: 'spike', lane: 0 },
        { kind: 'spike', lane: 0 },
      ],
      vault: 0,
    };
    const other: Layout = {
      forks: [
        { kind: 'spike', lane: 0 },
        { kind: 'spike', lane: 0 },
        { kind: 'spike', lane: 3 },
        { kind: 'spike', lane: 0 },
        { kind: 'empty', lane: 2 },
        { kind: 'spike', lane: 1 },
      ],
      vault: 3,
    };
    const seen: unknown[] = [];
    for (const [i, layout] of [base, other].entries()) {
      if (i > 0) await time.increase(241 * 3600);
      for (let s = 0; s < 3; s++) await rig(game, addr, bob, s, layout, manifestOf(layout));
      await raid(game, addr, alice, bob, route, crew);
      const d = await decryptOutcome(game, addr, alice, await lastRaidId(game));
      seen.push({ hpAfter: d.hpAfter, forkEvents: d.forkEvents, storeLoot: d.storeLoot, vaulted: d.vaulted, vaultLoot: d.vaultLoot });
    }
    expect(seen[0]).to.deep.eq(seen[1]);
    expect((seen[0] as { hpAfter: number[] }).hpAfter).to.deep.eq([50, 0, 0, 0, 0, 0]);
  });

  describe('privacy property: unwalked lanes at forks the crew reached', function () {
    // The other half of PIVOT §3.2: at a fork the crew DID reach, nothing on a lane it did not walk may show,
    // and a guard hit must not say which of its two lanes the guard stands on. A guard on lane g covers g and
    // g + 1 (rules v2 `covers`), so the two guard spots that cover a walked lane L are L and L - 1.
    const SLOW = 3600;
    let game: Game, addr: Hex;
    let snapshot: Awaited<ReturnType<typeof networkHelpers.takeSnapshot>>;

    before(async function () {
      this.timeout(600_000);
      ({ game, addr } = await deploy(SLOW));
      const ra = await (await game.connect(alice).register('alice')).wait();
      const rb = await (await game.connect(bob).register('bob')).wait();
      const tA = (await ethers.provider.getBlock(ra!.blockNumber))!.timestamp;
      const tB = (await ethers.provider.getBlock(rb!.blockNumber))!.timestamp;
      // Alice gets every crew element, Bob every piece kind (guards included).
      await levelUp(game, alice, KEY.crew, SLOW);
      await levelUp(game, alice, KEY.crew, SLOW);
      for (let l = 0; l < 3; l++) await levelUp(game, bob, KEY.kinds, SLOW);
      // Same clock alignment as the parity suite, so production can't differ between the paired raids.
      const now = await time.latest();
      await time.increaseTo(tB + Math.ceil((now - tB) / SLOW + 1) * SLOW + 1);
      expect((await time.latest() - tA) % SLOW).to.be.lessThan(120);
      for (const who of [alice, bob]) await (await game.poke(who.address)).wait();
      snapshot = await networkHelpers.takeSnapshot();
    });

    /** Everything the raider can decrypt (or read publicly) after one raid on `layout`, from the same start. */
    async function raiderView(layout: Layout, route: Route, crew: Crew) {
      await snapshot.restore();
      expect(manifestProblem(manifestOf(layout), { kinds: 3, budget: 0 }), JSON.stringify(layout)).to.eq(null);
      await rig(game, addr, bob, 0, layout, manifestOf(layout));
      await raid(game, addr, alice, bob, route, crew);
      const id = await lastRaidId(game);
      const r = await game.getRaid(id);
      expect(r.autoFilled).to.eq(false);
      const d = await decryptOutcome(game, addr, alice, id);
      return {
        ...d,
        stars: await fhevm.helpers.decryptPublicUint8({ euint8: r.stars as Hex }),
        raiderBalances: await balances(game, addr, alice),
      };
    }

    /** Raid `a` and `b` with the same route and crew; the raider's views must be identical. */
    async function expectSameView(a: Layout, b: Layout, route: Route, crew: Crew, label: string) {
      const va = await raiderView(a, route, crew);
      const vb = await raiderView(b, route, crew);
      expect(vb, label).to.deep.eq(va);
      return va;
    }

    it('a guard on either of its covering lanes, and pieces on unwalked lanes, look the same', async function () {
      this.timeout(600_000);
      // Pair 1: three guards hit or are countered on the walked lane; in A each stands on the walked lane L,
      // in B on L - 1 (F3 wraps: lane 3 covers 3 and 0). The spikes move between unwalked lanes.
      const route1: Route = [1, 3, 0, 2, 2, 1, 3];
      const crew1: Crew = ['iron', 'plain', 'ember'];
      const a1: Layout = {
        forks: [
          { kind: 'guardEmber', lane: 1 },
          { kind: 'guardIron', lane: 3 },
          { kind: 'guardFrost', lane: 0 },
          { kind: 'spike', lane: 0 },
          { kind: 'spike', lane: 3 },
          { kind: 'spike', lane: 2 },
        ],
        vault: 3,
      };
      const b1: Layout = {
        forks: [
          { kind: 'guardEmber', lane: 0 },
          { kind: 'guardIron', lane: 2 },
          { kind: 'guardFrost', lane: 3 },
          { kind: 'spike', lane: 1 },
          { kind: 'spike', lane: 0 },
          { kind: 'spike', lane: 3 },
        ],
        vault: 3,
      };
      const v1 = await expectSameView(a1, b1, route1, crew1, 'guard on L vs L - 1');
      expect(v1.forkEvents).to.deep.eq(['countered', 'hit', 'countered', 'clear', 'clear', 'clear']);
      expect(v1.hpAfter).to.deep.eq([100, 65, 65, 65, 65, 65]);
      expect(v1.vaulted).to.eq(true);

      // Pair 2: a weak guard hit from the wrapping spot (B: lane 3 covers 3 and 0), and guards that cover only
      // unwalked lanes (B's F4 guard on L + 1 covers 1 and 2) against forks with nothing on them, or with a
      // spike or guard elsewhere. Same manifest: three guards, two spikes.
      const route2: Route = [0, 0, 0, 0, 0, 0, 2];
      const crew2: Crew = ['frost', 'plain', 'plain'];
      const a2: Layout = {
        forks: [
          { kind: 'guardEmber', lane: 0 },
          { kind: 'guardIron', lane: 1 },
          { kind: 'guardFrost', lane: 2 },
          { kind: 'empty', lane: 0 },
          { kind: 'spike', lane: 3 },
          { kind: 'spike', lane: 1 },
        ],
        vault: 2,
      };
      const b2: Layout = {
        forks: [
          { kind: 'guardEmber', lane: 3 },
          { kind: 'spike', lane: 2 },
          { kind: 'empty', lane: 1 },
          { kind: 'guardIron', lane: 1 },
          { kind: 'guardFrost', lane: 2 },
          { kind: 'spike', lane: 3 },
        ],
        vault: 2,
      };
      const v2 = await expectSameView(a2, b2, route2, crew2, 'weak guard hit; guards on unwalked lanes');
      expect(v2.forkEvents).to.deep.eq(['weak', 'clear', 'clear', 'clear', 'clear', 'clear']);
      expect(v2.hpAfter).to.deep.eq([30, 30, 30, 30, 30, 30]);
      expect(v2.vaulted).to.eq(true);

      // Pair 3: the crew survives and misses the vault; the vault moves between two unwalked gate lanes, and a
      // covering spike stays while the unwalked lanes around it change kind.
      const route3: Route = [2, 2, 2, 2, 2, 2, 0];
      const crew3: Crew = ['plain', 'ember', 'plain'];
      const a3: Layout = {
        forks: [
          { kind: 'spike', lane: 2 },
          { kind: 'guardIron', lane: 0 },
          { kind: 'axe', lane: 3 },
          { kind: 'empty', lane: 2 },
          { kind: 'vent', lane: 1 },
          { kind: 'grate', lane: 0 },
        ],
        vault: 1,
      };
      const b3: Layout = {
        forks: [
          { kind: 'spike', lane: 2 },
          { kind: 'vent', lane: 0 },
          { kind: 'guardIron', lane: 3 },
          { kind: 'grate', lane: 1 },
          { kind: 'empty', lane: 2 },
          { kind: 'axe', lane: 3 },
        ],
        vault: 3,
      };
      const v3 = await expectSameView(a3, b3, route3, crew3, 'vault and kinds on unwalked lanes');
      expect(v3.forkEvents).to.deep.eq(['hit', 'clear', 'clear', 'clear', 'clear', 'clear']);
      expect(v3.vaulted).to.eq(false);
    });

    it('control: a guard on L + 1 does not cover L, so it must differ from one on L - 1', async function () {
      this.timeout(300_000);
      // Shows the harness can see a difference: B's guard sits on L + 1 (covers L + 1, L + 2), A's on L - 1.
      const route: Route = [0, 0, 0, 0, 0, 0, 1];
      const crew: Crew = ['plain', 'plain', 'plain'];
      const forks = (lane: Lane): Layout['forks'] => [
        { kind: 'guardIron', lane },
        { kind: 'empty', lane: 0 },
        { kind: 'empty', lane: 0 },
        { kind: 'empty', lane: 0 },
        { kind: 'empty', lane: 0 },
        { kind: 'empty', lane: 0 },
      ];
      const va = await raiderView({ forks: forks(3), vault: 1 }, route, crew);
      const vb = await raiderView({ forks: forks(1), vault: 1 }, route, crew);
      expect(va.forkEvents[0]).to.eq('hit');
      expect(vb.forkEvents[0]).to.eq('clear');
      expect(va.hpAfter).to.not.deep.eq(vb.hpAfter);
    });

    it('24 random layouts against a twin that differs only off the walked path', async function () {
      this.timeout(900_000);
      const r = rng(31337);
      const lanes = [0, 1, 2, 3] as Lane[];
      let differed = 0;
      for (let i = 0; i < 24; i++) {
        const a = randomLayout(r);
        const route = biasedRoute(r, a);
        const crew = randomCrew(r);
        const want = resolveRaid(route, crew, a, 0, 0);
        const reached = (j: number) => j === 0 || want.hpAfter[j - 1]! > 0;
        const alive = want.hpAfter[5]! > 0;
        // The twin keeps exactly what the walked lane meets at each reached fork (a guard may switch to its
        // other covering spot), and draws everything else afresh within the same budget: pieces that don't
        // cover the walked lane at reached forks, anything at forks after the fall, and an unwalked vault lane.
        const forks: Layout['forks'] = Array.from({ length: 6 }, () => ({ kind: 'empty' as PieceKind, lane: 0 as Lane }));
        const fixed = a.forks.map((f, j) => reached(j) && covers(f, route[j]!));
        let left = 12;
        for (const [j, f] of a.forks.entries()) {
          if (!fixed[j]) continue;
          const L = route[j]!;
          forks[j] = isGuard(f.kind) ? { kind: f.kind, lane: r() < 0.5 ? L : (((L + 3) % 4) as Lane) } : { ...f };
          left -= PIECE_COST[f.kind as PlacedKind];
        }
        for (let j = 0; j < 6; j++) {
          if (fixed[j]) continue;
          const options = PLACED_KINDS.filter((k) => PIECE_COST[k] <= left);
          const kind: PieceKind = r() < 0.3 || options.length === 0 ? 'empty' : pick(r, options);
          const free = reached(j) ? lanes.filter((l) => !covers({ kind, lane: l }, route[j]!)) : lanes;
          forks[j] = { kind, lane: pick(r, free) };
          if (kind !== 'empty') left -= PIECE_COST[kind];
        }
        const gate = route[6]!;
        const vault = alive && a.vault === gate ? gate : pick(r, alive ? lanes.filter((l) => l !== gate) : lanes);
        const b: Layout = { forks, vault };
        // The rules agree the twin is indistinguishable; the contract must too.
        const twin = resolveRaid(route, crew, b, 0, 0);
        expect(twin.hpAfter, `case ${i}`).to.deep.eq(want.hpAfter);
        expect(twin.forkEvents, `case ${i}`).to.deep.eq(want.forkEvents);
        expect(twin.vaulted, `case ${i}`).to.eq(want.vaulted);
        if (packLayout(a) !== packLayout(b)) differed++;
        const v = await expectSameView(a, b, route, crew, `case ${i}: ${JSON.stringify({ a, b, route, crew })}`);
        expect(v.hpAfter, `case ${i}`).to.deep.eq(want.hpAfter);
        expect(v.forkEvents, `case ${i}`).to.deep.eq(want.forkEvents);
      }
      expect(differed).to.be.at.least(20);
    });
  });

  it('settle: verifies the KMS proof, moves trophies once, rejects a forged result', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    await (await game.connect(bob).register('bob')).wait();
    const layout: Layout = { forks: Array.from({ length: 6 }, () => ({ kind: 'spike' as const, lane: 0 as Lane })), vault: 2 };
    for (let s = 0; s < 3; s++) await rig(game, addr, bob, s, layout, manifestOf(layout));
    await raid(game, addr, alice, bob, [1, 1, 1, 1, 1, 1, 2], ['plain', 'ember', 'plain']);
    const id = await lastRaidId(game);
    const r = await game.getRaid(id);
    const { clearValue, checkSignaturesArgs } = await fhevm.helpers.decryptPublicUint8WithSignatures({ euint8: r.stars as Hex });
    expect(clearValue).to.eq(3);
    const forged = ethers.AbiCoder.defaultAbiCoder().encode(['uint8'], [0]);
    await expect(game.settle(id, forged, checkSignaturesArgs.decryptionProof)).to.be.revert(ethers);
    await (await game.connect(carol).settle(id, checkSignaturesArgs.abiEncodedCleartexts, checkSignaturesArgs.decryptionProof)).wait();
    expect((await game.getPlayer(alice.address)).trophies).to.eq(150n);
    expect((await game.getPlayer(bob.address)).trophies).to.eq(96n);
    await expect(
      game.settle(id, checkSignaturesArgs.abiEncodedCleartexts, checkSignaturesArgs.decryptionProof),
    ).to.be.revertedWithCustomError(game, 'AlreadySettled');
  });

  it('shutters block raids, the deck rotates, energy runs out and regenerates', async function () {
    const { game, addr } = await deploy();
    for (const [s, n] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol']] as const) await (await game.connect(s).register(n)).wait();
    const route: Route = [0, 0, 0, 0, 0, 0, 0];
    const crew: Crew = ['plain', 'plain', 'plain'];
    await raid(game, addr, alice, bob, route, crew);
    expect((await game.getPlayer(bob.address)).next).to.eq(1n);
    await expect(game.connect(carol).raid(bob.address, ...(await enc32(addr, carol, 0)))).to.be.revertedWithCustomError(game, 'Shielded');
    await expect(game.connect(alice).raid(alice.address, ...(await enc32(addr, alice, 0)))).to.be.revertedWithCustomError(game, 'SelfRaid');
    for (let i = 0; i < 4; i++) {
      await time.increase(241 * SPM);
      await raid(game, addr, alice, i % 2 === 0 ? carol : bob, route, crew);
    }
    expect(Number((await game.getPlayer(alice.address)).energy)).to.be.within(0, 5);
    expect((await game.getPlayer(bob.address)).next).to.eq(0n); // 3 slots: 0 → 1 → 2 → 0
    await time.increase(10 * 120 * SPM);
    expect((await game.getPlayer(alice.address)).energy).to.eq(5n);
  });

  it('bandit camps: public manifests, daily refresh, once per day, rules parity, +2 trophies per star', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    await expect(game.connect(alice).raidCamp(0, ...(await enc32(addr, alice, 0)))).to.be.revertedWithCustomError(game, 'NoCamps');
    await time.increaseTo((Math.floor((await time.latest()) / (1440 * SPM)) + 1) * 1440 * SPM + 1);
    const rc = await (await game.refreshCamps()).wait();
    await measure('refreshCamps', rc!.hash, rc!.gasUsed);
    const r = rng(5);
    for (let day = 0; day < 3; day++) {
      if (day > 0) {
        // The start of the next game day, so its three raids can't run past midnight.
        await time.increaseTo((Math.floor((await time.latest()) / (1440 * SPM)) + 1) * 1440 * SPM + 1);
        await (await game.refreshCamps()).wait();
      }
      const [d, camps] = await game.getCamps(alice.address);
      for (let i = 0; i < 3; i++) {
        const c = camps[i]!;
        expect(c.exists).to.eq(true);
        expect(c.clearedByCaller).to.eq(false);
        const m = unpackManifest(Number(c.manifest));
        expect(manifestProblem(m, { kinds: 3, budget: 0 })).to.eq(null);
        await expectDenied(dec32(addr, alice, c.store)); // camp gold is sealed even from raiders
        const layout = unpackLayout(await fhevm.cleartextDb.readUint32({ euint32: (await game.campLayout(d, i)) as Hex }));
        expect(manifestOf(layout)).to.deep.eq(m);
        await expectDenied(dec32(addr, alice, await game.campLayout(d, i)));
        const store = await fhevm.cleartextDb.readUint32({ euint32: c.store as Hex });
        const crew = randomCrew(r, 0);
        const route = biasedRoute(r, layout);
        await (await game.poke(alice.address)).wait(); // accrue production first: balances below are exact to a block
        const before = await balances(game, addr, alice);
        const receipt = (await (await game.connect(alice).raidCamp(i, ...(await enc32(addr, alice, packRoute(route, crew))))).wait())!;
        await measure('raidCamp', receipt.hash, receipt.gasUsed);
        const got = await readOutcome(game, await lastRaidId(game));
        expect(got.r.camp).to.eq(true);
        expect(Number(got.r.manifest)).to.eq(Number(c.manifest));
        // The camp vault is sealed from everyone; derive it back from the loot, then check everything else.
        const want = resolveRaid(route, crew, layout, store, got.vaultLoot * VAULT_LOOT_DIV, 'camp');
        expect(got.hpAfter).to.deep.eq(want.hpAfter);
        expect(got.forkEvents).to.deep.eq(want.forkEvents);
        expect(got.storeLoot).to.eq(want.storeLoot);
        expect(got.vaulted).to.eq(want.vaulted);
        expect(got.stars).to.eq(want.stars);
        if (!want.vaulted) expect(got.vaultLoot).to.eq(0);
        const after = await balances(game, addr, alice);
        // Production ticks by the second at SPM = 1; allow for it.
        expect(after.store + after.vault - before.store - before.vault).to.be.within(
          got.storeLoot + got.vaultLoot,
          got.storeLoot + got.vaultLoot + 5,
        );
        await expect(game.connect(alice).raidCamp(i, ...(await enc32(addr, alice, 0)))).to.be.revertedWithCustomError(game, 'CampCleared');
        if (day === 0 && i === 0) {
          const s = await fhevm.helpers.decryptPublicUint8WithSignatures({ euint8: got.r.stars as Hex });
          const trophies = (await game.getPlayer(alice.address)).trophies;
          await (await game.settle(await lastRaidId(game), s.checkSignaturesArgs.abiEncodedCleartexts, s.checkSignaturesArgs.decryptionProof)).wait();
          expect((await game.getPlayer(alice.address)).trophies).to.eq(trophies + 2n * BigInt(s.clearValue));
        }
        await time.increase(120 * SPM); // an energy point back for the next camp
      }
    }
  });

  it('upgrades with the new keys: paid in two transactions; kinds, budget, slot and crew take effect', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    // kinds 0 → 3: axes, vents, then guards unlock.
    const guards = { ...emptyManifest(), guardEmber: 1, guardIron: 1, guardFrost: 1, spike: 3 }; // 12 points
    await expect(rig(game, addr, alice, 0, 0, guards)).to.be.revertedWithCustomError(game, 'KindLocked');
    for (let l = 0; l < 3; l++) await levelUp(game, alice, KEY.kinds, SPM);
    const layout: Layout = {
      forks: [
        { kind: 'guardEmber', lane: 3 },
        { kind: 'spike', lane: 0 },
        { kind: 'guardIron', lane: 1 },
        { kind: 'spike', lane: 2 },
        { kind: 'guardFrost', lane: 0 },
        { kind: 'spike', lane: 3 },
      ],
      vault: 0,
    };
    await rig(game, addr, alice, 0, layout, guards);
    expect(await decB(addr, alice, (await game.getPlayer(alice.address)).honest[0])).to.eq(true);
    // budget: 13 points needs budget level 1.
    const thirteen = { ...guards, spike: 2, axe: 1 };
    await expect(rig(game, addr, alice, 1, 0, thirteen)).to.be.revertedWithCustomError(game, 'OverBudget');
    await levelUp(game, alice, KEY.budget, SPM);
    await rig(game, addr, alice, 1, 0, thirteen);
    // slot: a fourth rotating layout.
    await expect(rig(game, addr, alice, 3, 0, emptyManifest())).to.be.revertedWithCustomError(game, 'BadSlot');
    await levelUp(game, alice, KEY.slot, SPM);
    expect((await game.getPlayer(alice.address)).deckSize).to.eq(4n);
    await rig(game, addr, alice, 3, packLayout({ forks: layout.forks.map(() => ({ kind: 'empty', lane: 0 })), vault: 1 }), emptyManifest());
    // crew and nose: crew is read by raids; nose raises the whisker cap.
    await levelUp(game, alice, KEY.crew, SPM);
    await levelUp(game, alice, KEY.nose, SPM);
    const p = await game.getPlayer(alice.address);
    expect(p.levels.map(Number)).to.deep.eq([0, 0, 1, 3, 1, 1, 1]);
    expect(Number(p.whiskerCap)).to.eq(whiskerCap(1));
    // Maxed tracks refuse another level; the builder is single-threaded.
    await expect(game.connect(alice).startUpgrade(KEY.slot)).to.be.revertedWithCustomError(game, 'BadUpgrade');
    await expect(game.connect(alice).startUpgrade(7)).to.be.revertedWithCustomError(game, 'BadUpgrade');
    await time.increase(600 * SPM);
    await (await game.connect(alice).startUpgrade(KEY.cap)).wait();
    await expect(game.connect(alice).startUpgrade(KEY.prod)).to.be.revertedWithCustomError(game, 'BuilderBusy');
  });

  it('rig applies a finished build first: a new slot or piece works without a poke', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    const empty = packLayout({ forks: Array.from({ length: 6 }, () => ({ kind: 'empty' as const, lane: 0 as Lane })), vault: 2 });
    // (Budget is checked on the same line as kinds, after the same `_finishBuild`.)
    await levelUp(game, alice, KEY.slot, SPM, false);
    expect(Number((await game.getPlayer(alice.address)).levels[KEY.slot])).to.eq(0); // not applied yet
    await rig(game, addr, alice, 3, empty, emptyManifest());
    expect(Number((await game.getPlayer(alice.address)).levels[KEY.slot])).to.eq(1);
    const axe = { ...emptyManifest(), axe: 1 };
    await expect(rig(game, addr, alice, 0, 0, axe)).to.be.revertedWithCustomError(game, 'KindLocked');
    await levelUp(game, alice, KEY.kinds, SPM, false);
    await rig(game, addr, alice, 0, 0, axe);
    expect((await game.getPlayer(alice.address)).levels.map(Number)).to.deep.eq([0, 0, 1, 1, 0, 0, 0]);
  });

  it('bank: clamps to the balance (never reverts on a secret) and to the pantry cap', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    await (await game.connect(alice).bank(true, ...(await enc32(addr, alice, 100_000)))).wait();
    let b = await balances(game, addr, alice);
    expect(b.vault).to.be.gte(1000);
    expect(b.store).to.be.lte(5);
    await (await game.connect(alice).bank(false, ...(await enc32(addr, alice, 300)))).wait();
    b = await balances(game, addr, alice);
    expect(b.store).to.be.within(300, 305);
    await time.increase(60 * 24 * SPM);
    await (await game.connect(alice).bank(false, ...(await enc32(addr, alice, 5000)))).wait();
    b = await balances(game, addr, alice);
    expect(b.store).to.eq(STORE_CAP[0]);
  });

  describe('sniff: a public question, an answer only the asker can read', function () {
    const SLOW = 3600;
    let game: Game, addr: Hex;
    let snapshot: Awaited<ReturnType<typeof networkHelpers.takeSnapshot>>;

    before(async function () {
      this.timeout(600_000);
      ({ game, addr } = await deploy(SLOW));
      for (const [s, n] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol']] as const) await (await game.connect(s).register(n)).wait();
      // Bob gets every piece kind (guards included), so sniffs meet every cover shape.
      for (let l = 0; l < 3; l++) await levelUp(game, bob, KEY.kinds, SLOW);
      snapshot = await networkHelpers.takeSnapshot();
    });

    it('answers match rules v2 answerSniff on random layouts (honest, mismatched and auto-fill)', async function () {
      this.timeout(900_000);
      const r = rng(2026);
      const asked = new Set<number>();
      for (let i = 0; i < 48; i++) {
        await snapshot.restore();
        const label = `case ${i}`;
        // Mostly honest seals; 1 in 8 is sealed against a different manifest (defends as all-empty), 1 in 8 is
        // the unsealed auto-fill.
        const pBob = await game.getPlayer(bob.address);
        const slot = Number(pBob.next);
        let effective: Layout;
        if (i % 8 === 7) {
          effective = unpackLayout(await dec32(addr, bob, pBob.deck[slot]));
        } else {
          const layout = randomLayout(r);
          const m = i % 8 === 6 ? manifestOf(randomLayout(r)) : manifestOf(layout);
          await rig(game, addr, bob, slot, layout, m);
          effective = effectiveLayout(layout, m);
          expect(unpackLayout(await dec32(addr, bob, (await game.getPlayer(bob.address)).deck[slot])), label).to.deep.eq(effective);
        }
        // The vault question, or two scouts (a seal's two whiskers' worth).
        const qs: SniffQuestion[] = r() < 0.25 ? [QUESTIONS[0]!] : [pick(r, QUESTIONS.slice(1)), pick(r, QUESTIONS.slice(1))];
        for (const q of qs) {
          const { receipt, id, ev } = await sniff(game, alice, bob, q);
          await measure('sniff', receipt.hash, receipt.gasUsed);
          asked.add(packSniff(q));
          const handle = await game.sniffAnswer(id);
          expect(ev.answer, label).to.eq(handle);
          expect(Number(ev.slot), label).to.eq(slot);
          const got = await fhevm.cleartextDb.readUint8({ euint8: handle as Hex });
          expect(got, `${label}: ${JSON.stringify(q)} on ${JSON.stringify(effective)}`).to.eq(answerSniff(effective, q));
        }
        expect(Number(await game.sniffRoom(alice.address, bob.address)), label).to.eq(0);
      }
      // Every question was asked at least once.
      expect(asked.size).to.eq(QUESTIONS.length);
      await snapshot.restore();
    });

    it('only the asker can decrypt the answer; the defender sees who asked what', async function () {
      this.timeout(300_000);
      await snapshot.restore();
      // Lane 2 is blocked at F1 (spike) and F3 (an iron guard on lane 1 covers 1 and 2); F2's grate is on lane 0.
      const layout: Layout = {
        forks: [
          { kind: 'spike', lane: 2 },
          { kind: 'grate', lane: 0 },
          { kind: 'guardIron', lane: 1 },
          { kind: 'axe', lane: 3 },
          { kind: 'empty', lane: 0 },
          { kind: 'vent', lane: 2 },
        ],
        vault: 1,
      };
      await rig(game, addr, bob, 0, layout, manifestOf(layout));
      const scout: SniffQuestion = { family: 'scout', lane: 2, from: 0 };
      const a = await sniff(game, alice, bob, scout);
      const handle = (await game.sniffAnswer(a.id)) as string;
      expect(await dec8(addr, alice, handle)).to.eq(0b101);
      expect(answerSniff(layout, scout)).to.eq(0b101);
      await expectDenied(dec8(addr, bob, handle)); // not the defender
      await expectDenied(dec8(addr, carol, handle)); // not a third party
      await expectDenied(fhevm.helpers.decryptPublicUint8({ euint8: handle as Hex })); // not public
      // Carol asks the vault question of the same seal: her answer is hers alone, and alice can't read it.
      const c = await sniff(game, carol, bob, { family: 'vaultUpper' });
      const vaultHandle = (await game.sniffAnswer(c.id)) as string;
      expect(await dec8(addr, carol, vaultHandle)).to.eq(1);
      await expectDenied(dec8(addr, alice, vaultHandle));
      await expectDenied(dec8(addr, bob, vaultHandle));
      // The defender reads the questions (never the answers) from the public event log.
      const seen = await game.queryFilter(game.filters.Sniffed(undefined, undefined, bob.address));
      expect(seen.map((e) => [e.args.asker, unpackSniff(Number(e.args.question)), Number(e.args.slot)])).to.deep.eq([
        [alice.address, scout, 0],
        [carol.address, { family: 'vaultUpper' }, 0],
      ]);
      expect(await game.sniffCount()).to.eq(2n);
      await expect(game.sniffAnswer(2)).to.be.revertedWithCustomError(game, 'UnknownSniff');
      await snapshot.restore();
    });

    it('validates the question in plaintext exactly as rules v2 unpackSniff does', async function () {
      this.timeout(300_000);
      await snapshot.restore();
      for (let q = 0; q < 256; q++) {
        let valid = true;
        try {
          unpackSniff(q);
        } catch {
          valid = false;
        }
        const call = game.connect(alice).sniff.staticCall(bob.address, q);
        if (valid) {
          await call;
          expect(sniffCost(unpackSniff(q)), `byte ${q}`).to.eq(q === 1 ? 2 : 1);
        } else {
          await expect(call, `byte ${q}`).to.be.revertedWithCustomError(game, 'BadSniff');
        }
      }
      await expect(game.connect(alice).sniff(alice.address, 1)).to.be.revertedWithCustomError(game, 'SelfSniff');
      const [, , , , stranger] = await ethers.getSigners();
      await expect(game.connect(alice).sniff(stranger!.address, 1)).to.be.revertedWithCustomError(game, 'NotRegistered');
      await expect(game.connect(stranger!).sniff(bob.address, 1)).to.be.revertedWithCustomError(game, 'NotRegistered');
    });
  });

  it('whiskers: spend, regen and cap mirror rules v2; the nose upgrade raises the cap', async function () {
    this.timeout(300_000);
    // One game minute per second: a whisker every 240 s. Contract timestamps are game minutes here, so the rules'
    // whisker state runs on the same clock.
    const { game } = await deploy(1);
    const [, , , dave] = await ethers.getSigners();
    for (const [s, n] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol'], [dave!, 'dave']] as const) {
      await (await game.connect(s).register(n)).wait();
    }
    const step = WHISKER_REGEN_MIN;
    const cap = whiskerCap(0);
    expect(cap).to.eq(WHISKERS_MAX);
    expect(Number(await game.whiskerCap(alice.address))).to.eq(cap);
    expect(Number(await game.WHISKER_REGEN_MIN())).to.eq(step);
    let p = await game.getPlayer(alice.address);
    expect([Number(p.whiskers), Number(p.whiskersNextAt), Number(p.whiskerCap)]).to.deep.eq([3, 0, 3]);

    // The rules' model of alice's whiskers, spent at the same times as the contract's.
    let ws: WhiskerState = { whiskers: cap, since: 0 };
    const check = async (label: string) => {
      const now = await time.latest();
      const want = whiskersAt(ws, now, cap);
      const [w, next] = await game.whiskersOf(alice.address);
      expect(Number(w), label).to.eq(want.whiskers);
      expect(Number(next), label).to.eq(want.nextAt ?? 0);
    };
    const spend = async (target: Signer, q: SniffQuestion) => {
      const { receipt } = await sniff(game, alice, target, q);
      ws = spendWhiskers(ws, sniffCost(q), await blockTime(receipt), cap);
    };
    const scout: SniffQuestion = { family: 'scout', lane: 1, from: 3 };

    await spend(bob, scout); // from full: the regen clock starts now
    const t1 = ws.since;
    await check('2 left');
    expect(Number((await game.whiskersOf(alice.address))[1])).to.eq(t1 + step);
    await time.increase(100);
    await spend(carol, scout); // not from full: the clock keeps its phase
    await check('1 left');
    expect(ws.since).to.eq(t1);
    await spend(bob, scout);
    await check('0 left');
    // Out of whiskers; but a spent-up seal says so first (rules v2 sniffProblem order).
    await expect(game.connect(alice).sniff(dave!.address, packSniff(scout))).to.be.revertedWithCustomError(game, 'OutOfWhiskers');
    await expect(game.connect(alice).sniff(bob.address, packSniff(scout))).to.be.revertedWithCustomError(game, 'SniffLimit');
    // One whisker back at t1 + 240: still too few for the vault question (2).
    await time.increaseTo(t1 + step + 5);
    await check('1 back');
    await expect(game.connect(alice).sniff(dave!.address, 1)).to.be.revertedWithCustomError(game, 'OutOfWhiskers');
    await spend(dave!, scout);
    await check('spent the regrown one');
    // Regenerates to the cap and no further.
    await time.increase(10 * step);
    await check('full again');
    expect(Number((await game.whiskersOf(alice.address))[0])).to.eq(cap);
    await spend(dave!, scout); // dave's seal: second whisker
    await check('from full again');

    // nose 1: the cap is 4 and whiskers grow to it.
    await levelUp(game, alice, KEY.nose, 1);
    expect(Number(await game.whiskerCap(alice.address))).to.eq(whiskerCap(1));
    await time.increase(10 * step);
    p = await game.getPlayer(alice.address);
    expect([Number(p.whiskers), Number(p.whiskerCap)]).to.deep.eq([4, 4]);
  });

  it('sniffs per seal: SNIFFS_PER_SEAL whiskers per asker per seal, reset when that slot is re-sealed', async function () {
    this.timeout(300_000);
    const { game, addr } = await deploy(1);
    const [, , , dave] = await ethers.getSigners();
    for (const [s, n] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol'], [dave!, 'dave']] as const) {
      await (await game.connect(s).register(n)).wait();
    }
    const room = async (who: Signer) => Number(await game.sniffRoom(who.address, bob.address));
    const scout: SniffQuestion = { family: 'scout', lane: 0, from: 0 };
    expect(await room(alice)).to.eq(SNIFFS_PER_SEAL);
    // The vault question takes the whole seal.
    await sniff(game, alice, bob, { family: 'vaultUpper' });
    expect(await room(alice)).to.eq(sealSniffRoom(2));
    await expect(game.connect(alice).sniff(bob.address, packSniff(scout))).to.be.revertedWithCustomError(game, 'SniffLimit');
    // Counted per asker: carol has her own two. After one scout the vault question no longer fits.
    await sniff(game, carol, bob, scout);
    expect(await room(carol)).to.eq(sealSniffRoom(1));
    await expect(game.connect(carol).sniff(bob.address, 1)).to.be.revertedWithCustomError(game, 'SniffLimit');
    // Re-sealing a slot that isn't next changes nothing.
    await rig(game, addr, bob, 1, randomLayout(rng(3), 0), manifestOf(randomLayout(rng(3), 0)));
    expect(await room(alice)).to.eq(0);
    // Re-sealing the next slot starts the count again (alice has 1 whisker left after the vault question).
    const layout = randomLayout(rng(4), 0);
    await rig(game, addr, bob, 0, layout, manifestOf(layout));
    expect(await room(alice)).to.eq(SNIFFS_PER_SEAL);
    expect(await room(carol)).to.eq(SNIFFS_PER_SEAL);
    const { ev } = await sniff(game, alice, bob, scout);
    expect(Number(ev.slot)).to.eq(0);
    expect(await room(alice)).to.eq(1);
    // A raid rotates bob's deck: the next seal (slot 1) has its own count.
    await raid(game, addr, dave!, bob, [0, 0, 0, 0, 0, 0, 0], ['plain', 'plain', 'plain']);
    expect(Number((await game.getPlayer(bob.address)).next)).to.eq(1);
    expect(await room(alice)).to.eq(SNIFFS_PER_SEAL);
    // The raid also put bob's shutters down: no sniffs until they lift (and a whisker grows back meanwhile).
    await expect(game.connect(alice).sniff(bob.address, packSniff(scout))).to.be.revertedWithCustomError(game, 'Shielded');
    await time.increaseTo(Number((await game.getPlayer(bob.address)).shieldUntil));
    const second = await sniff(game, alice, bob, scout);
    expect(Number(second.ev.slot)).to.eq(1);
  });

  it('shutters: no sniffs while the target\'s shutters are down (rules v2 shuttersBlockSniff), in sniffProblem order', async function () {
    this.timeout(300_000);
    const { game, addr } = await deploy(1);
    for (const [s, n] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol']] as const) await (await game.connect(s).register(n)).wait();
    const scout: SniffQuestion = { family: 'scout', lane: 2, from: 3 };
    // Before any raid bob's shutters are up: sniffs go through.
    await game.connect(alice).sniff.staticCall(bob.address, packSniff(scout));
    const receipt = await raid(game, addr, carol, bob, [0, 0, 0, 0, 0, 0, 0], ['plain', 'plain', 'plain']);
    const shieldUntil = Number((await game.getPlayer(bob.address)).shieldUntil);
    expect(shieldUntil).to.eq((await blockTime(receipt)) + 240);
    const whiskersBefore = await game.whiskersOf(alice.address);
    const roomBefore = Number(await game.sniffRoom(alice.address, bob.address));
    // Every question waits, the raider who lowered them included (no revenge exception for sniffs).
    for (const [who, q] of [[alice, scout], [alice, { family: 'vaultUpper' }], [carol, scout]] as const) {
      expect(shuttersBlockSniff(shieldUntil, (await time.latest()) + 1)).to.eq(true);
      await expect(game.connect(who).sniff(bob.address, packSniff(q))).to.be.revertedWithCustomError(game, 'Shielded');
    }
    // Order: a bad question, a self-sniff and an unregistered target are refused before the shutters.
    await expect(game.connect(alice).sniff(bob.address, 0)).to.be.revertedWithCustomError(game, 'BadSniff');
    await expect(game.connect(bob).sniff(bob.address, 1)).to.be.revertedWithCustomError(game, 'SelfSniff');
    // Nothing was spent.
    expect(await game.whiskersOf(alice.address)).to.deep.eq(whiskersBefore);
    expect(Number(await game.sniffRoom(alice.address, bob.address))).to.eq(roomBefore);
    // The last second of the shutters still refuses (the next block lands one second after increaseTo's); the
    // second they lift, the sniff goes through.
    await time.increaseTo(shieldUntil - 2);
    await expect(game.connect(alice).sniff(bob.address, packSniff(scout))).to.be.revertedWithCustomError(game, 'Shielded');
    await time.increaseTo(shieldUntil - 1);
    const lifted = await sniff(game, alice, bob, scout);
    expect(await blockTime(lifted.receipt)).to.eq(shieldUntil);
    expect(shuttersBlockSniff(shieldUntil, shieldUntil)).to.eq(false);
  });

  describe('revenge: one free raid back, through the shutters, within REVENGE_TTL_MIN', function () {
    // One game minute per real minute, so energy and shutters don't tick over between the paired reads.
    const SPM_R = 60;
    let game: Game, addr: Hex;
    let dave: Signer;
    let tokenId: bigint;
    let tokenAt: number;
    let armed: Awaited<ReturnType<typeof networkHelpers.takeSnapshot>>;

    before(async function () {
      this.timeout(300_000);
      ({ game, addr } = await deploy(SPM_R));
      dave = (await ethers.getSigners())[3]!;
      for (const [s, n] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol'], [dave, 'dave']] as const) {
        await (await game.connect(s).register(n)).wait();
      }
      const walk: Route = [0, 1, 2, 3, 0, 1, 2];
      await raid(game, addr, bob, dave, walk, ['plain', 'plain', 'plain']); // bob's energy below full
      await raid(game, addr, carol, alice, walk, ['plain', 'plain', 'plain']); // alice's shutters go down
      const receipt = await raid(game, addr, alice, bob, walk, ['ember', 'plain', 'ember']); // bob's token
      tokenId = await lastRaidId(game);
      tokenAt = await blockTime(receipt);
      armed = await networkHelpers.takeSnapshot();
    });

    it('ignores the raider\'s shutters, costs no energy, resolves like a raid, and is single use', async function () {
      this.timeout(300_000);
      await armed.restore();
      const t = await game.getRaid(tokenId);
      expect([t.raider, t.defender, t.revenge, t.revengeUsed]).to.deep.eq([alice.address, bob.address, false, false]);
      // Alice's shutters are down, so bob can't raid her the normal way.
      expect(Number((await game.getPlayer(alice.address)).shieldUntil)).to.be.greaterThan(await time.latest());
      await expect(game.connect(bob).raid(alice.address, ...(await enc32(addr, bob, 0)))).to.be.revertedWithCustomError(game, 'Shielded');
      // Only bob holds this token.
      for (const who of [alice, carol]) {
        await expect(game.connect(who).revenge(tokenId, ...(await enc32(addr, who, 0)))).to.be.revertedWithCustomError(game, 'NoRevenge');
      }
      await expect(game.connect(bob).revenge(999, ...(await enc32(addr, bob, 0)))).to.be.revertedWithCustomError(game, 'UnknownRaid');

      // Bob studies the report, then takes revenge on the layout alice defends with next.
      const pAlice = await game.getPlayer(alice.address);
      const slot = Number(pAlice.next);
      const layout = unpackLayout(await dec32(addr, alice, pAlice.deck[slot]));
      const route = [...layout.forks.map((f) => f.lane), layout.vault] as Route;
      const crew: Crew = ['plain', 'ember', 'plain'];
      const energyBefore = await game.energyOf(bob.address);
      expect(Number(energyBefore[0])).to.be.lessThan(5);
      const receipt = (await (await game.connect(bob).revenge(tokenId, ...(await enc32(addr, bob, packRoute(route, crew))))).wait())!;
      await measure('revenge', receipt.hash, receipt.gasUsed);
      const id = await lastRaidId(game);
      const taken = receipt.logs.map((l) => game.interface.parseLog(l)).find((l) => l?.name === 'RevengeTaken')!;
      expect([taken.args.tokenRaidId, taken.args.raidId]).to.deep.eq([tokenId, id]);
      // No energy spent, regen clock untouched.
      expect(await game.energyOf(bob.address)).to.deep.eq(energyBefore);
      // A normal raid record: alice defends, her deck rotates, her shutters are re-armed from now.
      const got = await readOutcome(game, id);
      expect([got.r.raider, got.r.defender, got.r.camp, got.r.revenge, Number(got.r.slot)]).to.deep.eq([
        bob.address,
        alice.address,
        false,
        true,
        slot,
      ]);
      const want = resolveRaid(route, crew, layout, got.storeSlice * 8, 0);
      expect(got.hpAfter).to.deep.eq(want.hpAfter);
      expect(got.forkEvents).to.deep.eq(want.forkEvents);
      expect(got.vaulted).to.eq(want.vaulted);
      expect(got.stars).to.eq(want.stars);
      const after = await game.getPlayer(alice.address);
      expect(Number(after.next)).to.eq((slot + 1) % 3);
      expect(Number(after.shieldUntil)).to.eq((await blockTime(receipt)) + 240 * SPM_R);
      // The replay is raider's and defender's only.
      expect((await decryptOutcome(game, addr, bob, id)).routeCrew).to.eq(packRoute(route, crew));
      expect((await decryptOutcome(game, addr, alice, id)).hpAfter).to.deep.eq(want.hpAfter);
      await expectDenied(dec16(addr, carol, got.r.hpAfter[0]!));
      // Single use; a revenge raid earns no token back; camps earn none.
      expect((await game.getRaid(tokenId)).revengeUsed).to.eq(true);
      await expect(game.connect(bob).revenge(tokenId, ...(await enc32(addr, bob, 0)))).to.be.revertedWithCustomError(game, 'RevengeUsed');
      await expect(game.connect(alice).revenge(id, ...(await enc32(addr, alice, 0)))).to.be.revertedWithCustomError(game, 'NoRevenge');
      await (await game.refreshCamps()).wait();
      await (await game.connect(carol).raidCamp(0, ...(await enc32(addr, carol, 0)))).wait();
      const campId = await lastRaidId(game);
      expect((await game.getRaid(campId)).camp).to.eq(true);
      await expect(game.connect(carol).revenge(campId, ...(await enc32(addr, carol, 0)))).to.be.revertedWithCustomError(game, 'NoRevenge');
      // The revenge raid settles like any rival raid.
      const s = await fhevm.helpers.decryptPublicUint8WithSignatures({ euint8: got.r.stars as Hex });
      await (await game.settle(id, s.checkSignaturesArgs.abiEncodedCleartexts, s.checkSignaturesArgs.decryptionProof)).wait();
      expect(Number((await game.getRaid(id)).clearStars)).to.eq(want.stars);
    });

    it('works up to the last second of REVENGE_TTL_MIN game minutes, then reverts RevengeExpired', async function () {
      this.timeout(300_000);
      const ttl = REVENGE_TTL_MIN * SPM_R;
      expect(Number(await game.REVENGE_TTL_MIN())).to.eq(REVENGE_TTL_MIN);
      const route: Route = [0, 0, 0, 0, 0, 0, 0];
      const enc = async () => enc32(addr, bob, packRoute(route, ['plain', 'plain', 'plain']));
      // The next block lands one second after increaseTo's.
      await armed.restore();
      await time.increaseTo(tokenAt + ttl - 2);
      const e1 = await enc();
      await (await game.connect(bob).revenge(tokenId, ...e1)).wait();
      expect((await game.getRaid(tokenId)).revengeUsed).to.eq(true);
      await armed.restore();
      await time.increaseTo(tokenAt + ttl - 1);
      const e2 = await enc();
      await expect(game.connect(bob).revenge(tokenId, ...e2)).to.be.revertedWithCustomError(game, 'RevengeExpired');
      await armed.restore();
    });

    it('only the newest token of a (defender, raider) pair works: a newer raid supersedes the older token', async function () {
      this.timeout(300_000);
      const ttl = REVENGE_TTL_MIN * SPM_R;
      const walk: Route = [0, 1, 2, 3, 0, 1, 2];
      await armed.restore();
      // Alice raids bob again once his shutters lift: a new token for bob, and the old one stops working.
      await time.increaseTo(Number((await game.getPlayer(bob.address)).shieldUntil));
      const again = await raid(game, addr, alice, bob, walk, ['plain', 'plain', 'plain']);
      const newId = await lastRaidId(game);
      const newAt = await blockTime(again);
      expect(newId).to.be.greaterThan(tokenId);
      await expect(game.connect(bob).revenge(tokenId, ...(await enc32(addr, bob, 0)))).to.be.revertedWithCustomError(game, 'RevengeSuperseded');
      // Other pairs keep theirs: alice still holds her token against carol (raid 1, carol raided her).
      const carolsRaid = await game.getRaid(1n);
      expect([carolsRaid.raider, carolsRaid.defender]).to.deep.eq([carol.address, alice.address]);
      await game.connect(alice).revenge.staticCall(1n, ...(await enc32(addr, alice, 0)));
      // Once the old token would have expired too, it still says superseded (rules v2 revengeProblem order) ...
      await time.increaseTo(tokenAt + ttl);
      await expect(game.connect(bob).revenge(tokenId, ...(await enc32(addr, bob, 0)))).to.be.revertedWithCustomError(game, 'RevengeSuperseded');
      // ... while the new token's clock started at the new raid: it works to its last second.
      await time.increaseTo(newAt + ttl - 2);
      const receipt = (await (await game.connect(bob).revenge(newId, ...(await enc32(addr, bob, 0)))).wait())!;
      await measure('revenge', receipt.hash, receipt.gasUsed);
      expect([(await game.getRaid(newId)).revengeUsed, (await game.getRaid(tokenId)).revengeUsed]).to.deep.eq([true, false]);
      await armed.restore();
    });

    it('a used token says RevengeUsed, not superseded; a revenge raid supersedes nothing', async function () {
      this.timeout(300_000);
      const walk: Route = [0, 1, 2, 3, 0, 1, 2];
      await armed.restore();
      // Bob takes his revenge; that revenge raid earns alice nothing and replaces none of her tokens (her token
      // against carol, raid 1, is a different pair and still works).
      await (await game.connect(bob).revenge(tokenId, ...(await enc32(addr, bob, 0)))).wait();
      await game.connect(alice).revenge.staticCall(1n, ...(await enc32(addr, alice, 0)));
      // Alice raids bob again: the used token reports used; the new one works.
      await time.increaseTo(Number((await game.getPlayer(bob.address)).shieldUntil));
      await raid(game, addr, alice, bob, walk, ['plain', 'plain', 'plain']);
      const newId = await lastRaidId(game);
      await expect(game.connect(bob).revenge(tokenId, ...(await enc32(addr, bob, 0)))).to.be.revertedWithCustomError(game, 'RevengeUsed');
      await game.connect(bob).revenge.staticCall(newId, ...(await enc32(addr, bob, 0)));
      await armed.restore();
    });
  });

  describe('cost gate (runs last)', function () {
    it('cost gate: raid, raidCamp, rig, sniff and revenge use <= 80% of the per-transaction caps', async function () {
      const { addr } = await deploy();
      const caps = await hcuCaps(addr);
      // @fhevm/host-contracts-cleartext 0.13.1 sets these "at the protocol's real default".
      expect(caps).to.deep.eq({ global: 20_000_000, depth: 5_000_000 });
      const lines: string[] = [];
      for (const kind of ['raid', 'raidCamp', 'rig', 'sniff', 'revenge', 'register', 'refreshCamps']) {
        const w = worst[kind];
        expect(w, `${kind} was measured`).to.not.eq(undefined);
        const g = (100 * (1 - w!.global / caps.global)).toFixed(1);
        const d = (100 * (1 - w!.depth / caps.depth)).toFixed(1);
        lines.push(
          `      ${kind.padEnd(12)} HCU ${w!.global.toLocaleString().padStart(10)} global (${g}% headroom), ` +
            `${w!.depth.toLocaleString().padStart(9)} depth (${d}% headroom), gas ${w!.gas.toLocaleString()}`,
        );
        if (kind !== 'register' && kind !== 'refreshCamps') {
          expect(w!.global, `${kind} global HCU`).to.be.at.most(caps.global * (1 - HEADROOM));
          expect(w!.depth, `${kind} HCU depth`).to.be.at.most(caps.depth * (1 - HEADROOM));
          // Gas on the cleartext stack (which also writes every result to its CleartextDB) is informative for
          // Sepolia, but the cap is real: keep the same headroom.
          expect(Number(w!.gas), `${kind} gas`).to.be.at.most(TX_GAS_CAP * (1 - HEADROOM));
        } else {
          expect(w!.global, `${kind} global HCU`).to.be.at.most(caps.global);
          expect(w!.depth, `${kind} HCU depth`).to.be.at.most(caps.depth);
        }
      }
      console.log(lines.join('\n'));
    });
  });
});

// Keep the element list honest: the contract's 2-bit element codes are the rules' ELEMENTS order.
void (ELEMENTS satisfies readonly Element[]);
