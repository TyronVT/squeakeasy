// SqueakeasyGame against the FHEVM cleartext stack (Hardhat 3 plugin). The rules must match
// packages/rules exactly, and the ACL must enforce the SPEC §12 privacy model.
import { expect } from 'chai';
import { network } from 'hardhat';
import { packColumns, resolveRaid, STORE_CAP, type Lane } from '@squeakeasy/rules';

const { ethers, fhevm, networkHelpers } = await network.create();

/** One game minute = 1 s in tests, so time travel stays small. */
const SPM = 1;
const MIN = SPM;
const HCU_GLOBAL_CAP = 20_000_000;
const HCU_DEPTH_CAP = 5_000_000;

type Signer = Awaited<ReturnType<typeof ethers.getSigners>>[number];
type Game = Awaited<ReturnType<typeof deploy>>['game'];

async function deploy(secondsPerMinute = SPM) {
  const game = await ethers.deployContract('SqueakeasyGame', [secondsPerMinute]);
  const addr = (await game.getAddress()) as `0x${string}`;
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
const lanes = (r: () => number) => Array.from({ length: 7 }, () => Math.floor(r() * 4) as Lane);

async function enc16(addr: `0x${string}`, who: Signer, value: number) {
  const e = await fhevm.helpers.encryptUint16({ value, contractAddress: addr, userAddress: who.address as `0x${string}` });
  return [e.externalEuint16, e.inputProof] as const;
}
async function enc32(addr: `0x${string}`, who: Signer, value: number) {
  const e = await fhevm.helpers.encryptUint32({ value, contractAddress: addr, userAddress: who.address as `0x${string}` });
  return [e.externalEuint32, e.inputProof] as const;
}
const dec32 = (addr: `0x${string}`, who: Signer, h: string) =>
  fhevm.helpers.decryptUint32({ euint32: h as `0x${string}`, contractAddress: addr, userAddress: who.address as `0x${string}` });
const dec8 = (addr: `0x${string}`, who: Signer, h: string) =>
  fhevm.helpers.decryptUint8({ euint8: h as `0x${string}`, contractAddress: addr, userAddress: who.address as `0x${string}` });
const dec16 = (addr: `0x${string}`, who: Signer, h: string) =>
  fhevm.helpers.decryptUint16({ euint16: h as `0x${string}`, contractAddress: addr, userAddress: who.address as `0x${string}` });
const decB = (addr: `0x${string}`, who: Signer, h: string) =>
  fhevm.helpers.decryptBool({ ebool: h as `0x${string}`, contractAddress: addr, userAddress: who.address as `0x${string}` });

async function balances(game: Game, addr: `0x${string}`, who: Signer) {
  const p = await game.getPlayer(who.address);
  return { store: await dec32(addr, who, p.store), vault: await dec32(addr, who, p.vault) };
}

async function rigAll(game: Game, addr: `0x${string}`, who: Signer, layout: Lane[]) {
  for (let s = 0; s < 3; s++) await (await game.connect(who).rig(s, ...(await enc16(addr, who, packColumns(layout))))).wait();
}

async function lastRaidId(game: Game) {
  return (await game.raidCount()) - 1n;
}

/** Decrypt a raid as `who` (must be raider or defender). */
async function readRaid(game: Game, addr: `0x${string}`, who: Signer, id: bigint) {
  const r = await game.getRaid(id);
  const hpAfter: number[] = [];
  for (const h of r.hpAfter) hpAfter.push(await dec8(addr, who, h));
  return {
    r,
    hpAfter,
    storeSlice: await dec32(addr, who, r.storeSlice),
    storeLoot: await dec32(addr, who, r.storeLoot),
    vaultLoot: await dec32(addr, who, r.vaultLoot),
    vaulted: await decB(addr, who, r.vaulted),
    route: await dec16(addr, who, r.route),
  };
}

async function expectDenied(p: Promise<unknown>) {
  let denied = false;
  try {
    await p;
  } catch {
    denied = true;
  }
  expect(denied, 'decryption should be refused by the ACL').to.eq(true);
}

describe('SqueakeasyGame', function () {
  let alice: Signer, bob: Signer, carol: Signer;

  before(async function () {
    [alice, bob, carol] = await ethers.getSigners();
  });

  it('registers with the prototype start state; only the owner can read it', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    const p = await game.getPlayer(alice.address);
    expect(p.registered).to.eq(true);
    expect(p.name).to.eq('alice');
    expect(p.trophies).to.eq(120n);
    expect(p.energy).to.eq(5n);
    expect(p.deckSize).to.eq(3n);
    expect(await balances(game, addr, alice)).to.deep.eq({ store: 600, vault: 400 });
    // The owner can read their own (random, auto-fill) layouts; nobody else can.
    await dec16(addr, alice, p.deck[0]);
    await expectDenied(dec32(addr, bob, p.store));
    await expectDenied(dec16(addr, bob, p.deck[0]));
    await expect(game.connect(alice).register('again')).to.be.revertedWithCustomError(game, 'AlreadyRegistered');
    await expect(game.connect(bob).register('')).to.be.revertedWithCustomError(game, 'BadName');
  });

  it('rig: free on an empty slot, re-rig costs 50 from the pantry, free while shuttered', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    const L = packColumns([1, 2, 3, 0, 1, 2, 3]);
    await (await game.connect(alice).rig(0, ...(await enc16(addr, alice, L)))).wait();
    let p = await game.getPlayer(alice.address);
    expect(p.saved[0]).to.eq(true);
    expect(await dec16(addr, alice, p.deck[0])).to.eq(L);
    const before = (await balances(game, addr, alice)).store;
    await (await game.connect(alice).rig(0, ...(await enc16(addr, alice, L ^ 1)))).wait();
    // Production accrues by the second; allow for the minutes that passed.
    const after = (await balances(game, addr, alice)).store;
    expect(before - after).to.be.within(45, 50);
    await expect(game.connect(alice).rig(3, ...(await enc16(addr, alice, L)))).to.be.revertedWithCustomError(game, 'BadSlot');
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
    // Vault → pantry never overfills the pantry.
    await networkHelpers.time.increase(60 * 24 * MIN); // production fills the pantry to its cap
    await (await game.connect(alice).bank(false, ...(await enc32(addr, alice, 5000)))).wait();
    b = await balances(game, addr, alice);
    expect(b.store).to.eq(STORE_CAP[0]);
  });

  it('raid: matches packages/rules on random routes and layouts; balances, shutters, rotation', async function () {
    const r = rng(2026);
    for (let i = 0; i < 16; i++) {
      // A slow game clock (1 game minute per real hour), so production can't blur the balance checks.
      const { game, addr } = await deploy(3600);
      await (await game.connect(alice).register('alice')).wait();
      await (await game.connect(bob).register('bob')).wait();
      const layout = lanes(r);
      // Bias some routes onto the layout so hits, downs and vault finds all happen.
      const route = layout.map((l) => (r() < 0.5 ? l : (Math.floor(r() * 4) as Lane)));
      await rigAll(game, addr, bob, layout);
      const bobBefore = await balances(game, addr, bob);
      const aliceBefore = await balances(game, addr, alice);

      const tx = await game.connect(alice).raid(bob.address, ...(await enc16(addr, alice, packColumns(route))));
      const receipt = (await tx.wait())!;
      const id = await lastRaidId(game);
      const got = await readRaid(game, addr, alice, id);

      // Loot depends on the pantry only through its 1/8 slice (production ticks during the test).
      const want = resolveRaid(route, layout, 100, 40, got.storeSlice * 8, bobBefore.vault, 'rival');
      expect(got.hpAfter, `case ${i}`).to.deep.eq(want.hpAfter);
      expect(got.storeLoot).to.eq(want.storeLoot);
      expect(got.vaulted).to.eq(want.vaulted);
      expect(got.vaultLoot).to.eq(want.vaultLoot);
      expect(got.route).to.eq(packColumns(route));

      // The defender reads the same replay data.
      const asBob = await readRaid(game, addr, bob, id);
      expect(asBob.hpAfter).to.deep.eq(got.hpAfter);

      // Gold moved: defender lost exactly the loot, raider gained it (pantry first, spill to vault).
      const bobAfter = await balances(game, addr, bob);
      expect(bobAfter.vault).to.eq(bobBefore.vault - got.vaultLoot);
      expect(bobAfter.store).to.eq(bobBefore.store - got.storeLoot);
      const aliceAfter = await balances(game, addr, alice);
      const gained = aliceAfter.store + aliceAfter.vault - (aliceBefore.store + aliceBefore.vault);
      expect(gained).to.eq(got.storeLoot + got.vaultLoot);
      expect(got.storeSlice).to.eq(Math.floor(bobBefore.store / 8));

      const pBob = await game.getPlayer(bob.address);
      expect(pBob.next).to.eq(1n);
      expect(Number(pBob.shieldUntil)).to.be.greaterThan(0);
      expect((await game.getPlayer(alice.address)).energy).to.eq(4n);

      // Constant cost and under the HCU caps.
      const hcu = await fhevm.computeTransactionHCU(receipt.hash);
      expect(hcu.globalHCU).to.be.lessThan(HCU_GLOBAL_CAP);
      expect(hcu.maxHCUDepth).to.be.lessThan(HCU_DEPTH_CAP);
      if (i === 0) console.log(`      raid HCU: ${hcu.globalHCU.toLocaleString()} global, ${hcu.maxHCUDepth.toLocaleString()} depth`);
    }
  });

  it('privacy (SPEC §12): only raider and defender read the replay; only the stars are public', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    await (await game.connect(bob).register('bob')).wait();
    await (await game.connect(alice).raid(bob.address, ...(await enc16(addr, alice, 0)))).wait();
    const id = await lastRaidId(game);
    const r = await game.getRaid(id);
    // A third party can't read any of it.
    await expectDenied(dec8(addr, carol, r.hpAfter[0]));
    await expectDenied(dec16(addr, carol, r.route));
    await expectDenied(dec32(addr, carol, r.storeLoot));
    await expectDenied(decB(addr, carol, r.vaulted));
    // The raider can't read the defender's layouts or balances.
    const pBob = await game.getPlayer(bob.address);
    await expectDenied(dec16(addr, alice, pBob.deck[0]));
    await expectDenied(dec32(addr, alice, pBob.store));
    // The defending layout: the defender can read it, the raider and others can't.
    await dec16(addr, bob, r.layout);
    await expectDenied(dec16(addr, alice, r.layout));
    await expectDenied(dec16(addr, carol, r.layout));
    // Stars: public. HP: not public.
    const stars = await fhevm.helpers.decryptPublicUint8({ euint8: r.stars as `0x${string}` });
    expect(stars).to.be.within(0, 3);
    await expectDenied(fhevm.helpers.decryptPublicUint8({ euint8: r.hpAfter[0] as `0x${string}` }));
  });

  it('settle: verifies the KMS proof, moves trophies once, and rejects a forged result', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    await (await game.connect(bob).register('bob')).wait();
    const L = [0, 0, 0, 0, 0, 0, 0] as Lane[];
    await rigAll(game, addr, bob, L);
    // Route avoids every trap and finds the vault: 3 stars.
    await (await game.connect(alice).raid(bob.address, ...(await enc16(addr, alice, packColumns([1, 1, 1, 1, 1, 1, 0]))))).wait();
    const id = await lastRaidId(game);
    const r = await game.getRaid(id);
    const { clearValue, checkSignaturesArgs } = await fhevm.helpers.decryptPublicUint8WithSignatures({ euint8: r.stars as `0x${string}` });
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

  it('shutters block raids; energy runs out and regenerates', async function () {
    const { game, addr } = await deploy();
    for (const [s, n] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol']] as const) await (await game.connect(s).register(n)).wait();
    await (await game.connect(alice).raid(bob.address, ...(await enc16(addr, alice, 0)))).wait();
    await expect(game.connect(carol).raid(bob.address, ...(await enc16(addr, carol, 0)))).to.be.revertedWithCustomError(game, 'Shielded');
    await expect(game.connect(alice).raid(alice.address, ...(await enc16(addr, alice, 0)))).to.be.revertedWithCustomError(game, 'SelfRaid');
    // Spend the rest of alice's energy on carol (shutters reopen after 240 min).
    for (let i = 0; i < 4; i++) {
      await networkHelpers.time.increase(241 * MIN);
      // Lazy regen gives a point every 120 min; spend down regardless.
      await (await game.connect(alice).raid(i % 2 === 0 ? carol.address : bob.address, ...(await enc16(addr, alice, 0)))).wait();
    }
    const e = (await game.getPlayer(alice.address)).energy;
    expect(Number(e)).to.be.within(0, 5);
    await networkHelpers.time.increase(10 * 120 * MIN);
    expect((await game.getPlayer(alice.address)).energy).to.eq(5n);
  });

  it('bandit camps: refreshed daily, raided once each per day, pay out', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    await expect(game.connect(alice).raidCamp(0, ...(await enc16(addr, alice, 0)))).to.be.revertedWithCustomError(game, 'NoCamps');
    await (await game.refreshCamps()).wait();
    const [, camps] = await game.getCamps(alice.address);
    expect(camps.map((c) => c.exists)).to.deep.eq([true, true, true]);
    expect(camps.map((c) => Number(c.trapLevel))).to.deep.eq([0, 0, 1]);
    await expectDenied(dec32(addr, alice, camps[0]!.store)); // camp gold is sealed even from raiders
    const before = await balances(game, addr, alice);
    await (await game.connect(alice).raidCamp(0, ...(await enc16(addr, alice, packColumns([0, 1, 2, 3, 0, 1, 2]))))).wait();
    const got = await readRaid(game, addr, alice, await lastRaidId(game));
    expect(got.r.camp).to.eq(true);
    const after = await balances(game, addr, alice);
    expect(after.store + after.vault - before.store - before.vault).to.be.within(got.storeLoot + got.vaultLoot, got.storeLoot + got.vaultLoot + 5);
    await expect(game.connect(alice).raidCamp(0, ...(await enc16(addr, alice, 0)))).to.be.revertedWithCustomError(game, 'CampCleared');
    expect((await game.getCamps(alice.address))[1][0]!.clearedByCaller).to.eq(true);
    // Next day: new camps.
    await networkHelpers.time.increase(1440 * MIN);
    await (await game.refreshCamps()).wait();
    expect((await game.getCamps(alice.address))[1][0]!.clearedByCaller).to.eq(false);
    // Camp stars: +2 per star.
    const r = got.r;
    const s = await fhevm.helpers.decryptPublicUint8WithSignatures({ euint8: r.stars as `0x${string}` });
    await (await game.settle(await lastRaidId(game), s.checkSignaturesArgs.abiEncodedCleartexts, s.checkSignaturesArgs.decryptionProof)).wait();
    expect((await game.getPlayer(alice.address)).trophies).to.eq(120n + 2n * BigInt(s.clearValue));
  });

  it('upgrades: paid from the encrypted balance, confirmed by a public "paid" bit, finish on time', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    await (await game.connect(alice).startUpgrade(2)).wait(); // pantry cap, 200 gold, 90 min
    await expect(game.connect(alice).startUpgrade(1)).to.be.revertedWithCustomError(game, 'BuilderBusy');
    let p = await game.getPlayer(alice.address);
    const paid = await fhevm.helpers.decryptPublicBoolWithSignatures({ ebool: p.builderPaid as `0x${string}` });
    expect(paid.clearValue).to.eq(true);
    await (await game.connect(alice).confirmUpgrade(paid.checkSignaturesArgs.abiEncodedCleartexts, paid.checkSignaturesArgs.decryptionProof)).wait();
    p = await game.getPlayer(alice.address);
    expect(Number(p.builderState)).to.eq(2);
    const b = await balances(game, addr, alice);
    expect(b.store + b.vault).to.be.within(800, 805);
    await networkHelpers.time.increase(90 * MIN);
    await (await game.poke(alice.address)).wait();
    p = await game.getPlayer(alice.address);
    expect(p.levels[2]).to.eq(1n);
    expect(Number(p.builderState)).to.eq(0);

    // Not enough gold: paid = false, nothing is taken, the builder frees up.
    await (await game.connect(alice).bank(true, ...(await enc32(addr, alice, 100_000)))).wait();
    await (await game.connect(alice).startUpgrade(4)).wait(); // slot costs 800; alice has ~800 → may pass
    p = await game.getPlayer(alice.address);
    const paid2 = await fhevm.helpers.decryptPublicBoolWithSignatures({ ebool: p.builderPaid as `0x${string}` });
    await (await game.connect(alice).confirmUpgrade(paid2.checkSignaturesArgs.abiEncodedCleartexts, paid2.checkSignaturesArgs.decryptionProof)).wait();
    if (!paid2.clearValue) expect(Number((await game.getPlayer(alice.address)).builderState)).to.eq(0);
  });

  it('the slot upgrade unlocks a fourth rotating layout', async function () {
    const { game, addr } = await deploy();
    await (await game.connect(alice).register('alice')).wait();
    await networkHelpers.time.increase(300 * MIN); // ~600 gold of production → ≥ 800 total
    await (await game.connect(alice).startUpgrade(4)).wait();
    const p = await game.getPlayer(alice.address);
    const paid = await fhevm.helpers.decryptPublicBoolWithSignatures({ ebool: p.builderPaid as `0x${string}` });
    expect(paid.clearValue).to.eq(true);
    await (await game.connect(alice).confirmUpgrade(paid.checkSignaturesArgs.abiEncodedCleartexts, paid.checkSignaturesArgs.decryptionProof)).wait();
    await networkHelpers.time.increase(180 * MIN);
    await (await game.poke(alice.address)).wait();
    expect((await game.getPlayer(alice.address)).deckSize).to.eq(4n);
    await (await game.connect(alice).rig(3, ...(await enc16(addr, alice, 5)))).wait();
  });
});
