// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import { FHE, ebool, euint8, euint16, euint32, euint64, euint256 } from "@fhevm/solidity/lib/FHE.sol";

/// @title The v2 rules on ciphertext, for `SqueakeasyGameV2`.
/// @notice A linked library: its external functions run by DELEGATECALL in the game contract's context, so
///         every FHE result is transiently allowed to the game contract, which alone decides who may read
///         what. Nothing here grants an ACL entry. It exists to keep the game contract under the EIP-170 size
///         limit. Every rule mirrors `packages/rules/src/v2` (constants.ts, pack.ts, manifest.ts,
///         resolveRaid.ts); the contract tests check they agree on random raids.
///
/// Encodings (PIVOT §3.1, rules v2 pack.ts):
/// - Layout `euint32`: fork j at bits 5j..5j+4 (lane in the low 2 bits, kind code above), vault lane at bits
///   30–31. Kind code: low two bits = element (0 plain, 1 ember, 2 iron, 3 frost), high bit = guard; guard +
///   plain (code 4) is an empty fork. So: spike 0, grate 1, axe 2, vent 3, empty 4, guards 5–7.
/// - Route + crew `euint32`: column j's lane at bits 2j..2j+1 (j = 0..6, 6 = the gate), crew mouse i's element
///   at bits 14+2i..15+2i. Bits 20–31 are ignored.
/// - Manifest `uint32` (public): 3 bits per piece kind, index i = spike, grate, axe, vent, guardEmber,
///   guardIron, guardFrost.
///
/// Cost design (PIVOT §6 P2; every FHE op costs gas as well as HCU, so the raid minimises op count):
/// - At seal time each fork gets a "cover" word (`euint256`, four 64-bit slots, one per lane): slot l holds
///   8 × the kind code of the piece covering lane l, or 8 × 4 when nothing does. A guard covers its own lane
///   and the next one, wrapping 3 → 0 (one encrypted rotation per fork).
/// - A raid reads, per fork, the walked lane's slot (one shift), then that byte indexes the lead mouse's row of
///   a public 256-bit fork table (one shift). The table row for each crew element is picked once per mouse.
/// - A table entry is one byte: damage / 5 (bits 0–4), event (bits 5–6: 0 clear, 1 hit, 2 weak, 3 countered),
///   and "clean" (bit 7: the fork did no damage, so it pays its pantry slice if the crew was standing).
/// - FHE shifts and rotations by an encrypted amount use the amount modulo the bit width (TFHE-rs semantics,
///   and the cleartext stack's); the code below never relies on that except where a comment says so.
library SqueakeasyV2Logic {
    uint8 internal constant FORKS = 6;
    uint8 internal constant EMPTY_CODE = 4;
    uint8 internal constant PIECE_KINDS = 7;

    uint8 internal constant CREW_HP = 100;
    uint8 internal constant PIECE_DAMAGE = 50;
    uint8 internal constant GUARD_DAMAGE = 35;
    uint8 internal constant WEAK_MULTIPLIER = 2;
    uint8 internal constant RIG_BUDGET = 12;
    uint8 internal constant BUDGET_PER_LEVEL = 1;
    /// Damage is tabled in units of 5 HP (every v2 damage and the crew HP are multiples of 5).
    uint8 internal constant DAMAGE_UNIT = 5;
    uint8 internal constant HP_UNITS = CREW_HP / DAMAGE_UNIT;

    uint32 internal constant LANE_MASK =
        (3 << 0) | (3 << 5) | (3 << 10) | (3 << 15) | (3 << 20) | (3 << 25) | (3 << 30);
    uint32 internal constant VAULT_MASK = 3 << 30;
    uint32 internal constant EMPTY_FORKS =
        (16 << 0) | (16 << 5) | (16 << 10) | (16 << 15) | (16 << 20) | (16 << 25);
    /// Cover slots 2 and 3 of an unrotated pattern: nothing (8 × 4) on the lanes a piece can't reach.
    uint256 internal constant COVER_FAR = (uint256(32) << 128) | (uint256(32) << 192);
    /// A fork's cover word when nothing covers any lane.
    uint256 internal constant NO_COVER = 32 | (uint256(32) << 64) | COVER_FAR;

    /// A sealed layout as the game stores it.
    struct Sealed {
        /// The layout that defends (rules v2 `effectiveLayout`).
        euint32 layout;
        /// Whether the encrypted layout matched its manifest (unset for templates).
        ebool honest;
        euint256[6] cover;
        /// 16 × the vault lane.
        euint8 vault16;
    }

    /// What a raid reveals to raider and defender (plus the public stars).
    struct Outcome {
        euint16[6] hpAfter;
        euint16 forkEvent;
        euint32 slice;
        euint32 storeLoot;
        euint32 vaultLoot;
        ebool vaulted;
        euint8 stars;
    }

    error BadManifest();
    error TooManyPieces();
    error KindLocked();
    error OverBudget();
    error BadSniff();

    // ---------------------------------------------------------------------------------------------
    // Plaintext rules (inlined into the caller)
    // ---------------------------------------------------------------------------------------------

    /// Rig points of manifest index i: spike 1, element hazards 2, guards 3.
    function pieceCost(uint256 i) internal pure returns (uint256) {
        return i == 0 ? 1 : i < 4 ? 2 : 3;
    }

    /// `kinds` level that unlocks manifest index i: L0 spike + grate, L1 axe, L2 vent, L3 guards.
    function kindUnlockLevel(uint256 i) internal pure returns (uint256) {
        return i <= 1 ? 0 : i == 2 ? 1 : i == 3 ? 2 : 3;
    }

    function budgetFor(uint8 budgetLevel) internal pure returns (uint256) {
        return uint256(RIG_BUDGET) + uint256(BUDGET_PER_LEVEL) * budgetLevel;
    }

    /// Plaintext manifest checks (rules v2 `manifestProblem`, in its order). Reverts with the first problem.
    function checkManifest(uint32 manifest, uint8 kindsLevel, uint8 budgetLevel) internal pure {
        if (manifest >> (3 * PIECE_KINDS) != 0) revert BadManifest();
        uint256 pieces;
        uint256 cost;
        bool locked;
        for (uint256 i = 0; i < PIECE_KINDS; i++) {
            uint256 c = (manifest >> (3 * i)) & 7;
            pieces += c;
            cost += c * pieceCost(i);
            if (c > 0 && kindsLevel < kindUnlockLevel(i)) locked = true;
        }
        if (pieces > FORKS) revert TooManyPieces();
        if (locked) revert KindLocked();
        if (cost > budgetFor(budgetLevel)) revert OverBudget();
    }

    /// Manifest of a list of kind codes.
    function manifestOf(uint8[6] memory codes) internal pure returns (uint32 m) {
        for (uint256 j = 0; j < FORKS; j++) {
            uint256 c = codes[j];
            if (c == EMPTY_CODE) continue;
            m += uint32(1 << (3 * (c < EMPTY_CODE ? c : c - 1)));
        }
    }

    /// Element `a` beats element `b` (1 ember, 2 iron, 3 frost): Frost > Iron, Ember > Frost, Iron > Ember.
    function _beats(uint256 a, uint256 b) private pure returns (bool) {
        return (a == 3 && b == 2) || (a == 1 && b == 3) || (a == 2 && b == 1);
    }

    /// The table entry for a lead mouse of element `lead` meeting a piece of kind code `k` on its lane.
    function forkEntry(uint256 lead, uint256 k) internal pure returns (uint256) {
        if (k == EMPTY_CODE) return 128; // clear, clean
        uint256 el = k & 3;
        uint256 dmg = k > EMPTY_CODE ? GUARD_DAMAGE : PIECE_DAMAGE;
        if (lead != 0 && el != 0 && _beats(lead, el)) return (3 << 5) | 128; // countered, clean
        uint256 ev = 1;
        if (lead != 0 && el != 0 && _beats(el, lead)) (ev, dmg) = (2, dmg * WEAK_MULTIPLIER);
        return (ev << 5) | (dmg / DAMAGE_UNIT);
    }

    /// The fork table for a raider at `crew` level `crewLevel`: element c's row at bits 64c..64c+63, entry k
    /// at byte k of the row. An element above the raider's level gets the plain row: a locked element fights
    /// as plain (the crew is secret, so it can't revert).
    function forkTable(uint8 crewLevel) internal pure returns (uint256 t) {
        for (uint256 c = 0; c < 4; c++) {
            uint256 lead = c <= uint256(crewLevel) + 1 ? c : 0;
            for (uint256 k = 0; k < 8; k++) t |= forkEntry(lead, k) << (64 * c + 8 * k);
        }
    }

    /// `forkTable` for the game's public getter (by DELEGATECALL, so the table builder isn't copied into the
    /// game's bytecode).
    function forkTableOf(uint8 crewLevel) external pure returns (uint256) {
        return forkTable(crewLevel);
    }

    // ---------------------------------------------------------------------------------------------
    // Sealing
    // ---------------------------------------------------------------------------------------------

    /// 64 × the lane of fork j of a layout, as a rotation amount (0, 64, 128, 192).
    function _lane64(euint32 layout, uint8 j) private returns (euint8) {
        if (j == 0) return FHE.shl(FHE.asEuint8(layout), uint8(6));
        euint32 moved = j == 1 ? FHE.shl(layout, uint8(1)) : FHE.shr(layout, 5 * j - 6);
        return FHE.and(FHE.asEuint8(moved), uint8(192));
    }

    /// Rotate an unrotated cover pattern (slot 0 = own lane, slot 1 = next lane) to fork j's lane.
    function _place(euint256 pattern, euint32 layout, uint8 j) private returns (euint256) {
        return FHE.rotl(pattern, _lane64(layout, j));
    }

    /// The kind counts a layout must have for a manifest: 8 bits per kind code (empty forks fill the rest).
    function _expectedCounts(uint32 manifest) private pure returns (uint64 packed) {
        uint256 pieces;
        for (uint256 i = 0; i < PIECE_KINDS; i++) {
            uint256 c = (manifest >> (3 * i)) & 7;
            pieces += c;
            packed |= uint64(c << (8 * (i < 4 ? i : i + 1)));
        }
        packed |= uint64((FORKS - pieces) << (8 * EMPTY_CODE));
    }

    /// Seal a player's layout against its (already plaintext-checked) manifest. Under encryption the layout's
    /// kind codes are counted (8 bits per code, one comparison for the whole manifest); a mismatch defends as
    /// all-empty forks with its vault lane kept. Then every fork's cover word is precomputed.
    function seal(euint32 raw, uint32 manifest) external returns (Sealed memory s) {
        euint64 one = FHE.asEuint64(1);
        euint64[] memory counts = new euint64[](FORKS);
        euint32[6] memory k8;
        for (uint8 j = 0; j < FORKS; j++) {
            // 8 × kind code of fork j: bits 5j+2..5j+4 moved to bits 3..5.
            k8[j] = FHE.and(j == 0 ? FHE.shl(raw, uint8(1)) : FHE.shr(raw, 5 * j - 1), uint32(56));
            counts[j] = FHE.shl(one, FHE.asEuint8(k8[j]));
        }
        s.honest = FHE.eq(FHE.sum(counts), _expectedCounts(manifest));
        s.layout = FHE.select(s.honest, raw, FHE.or(FHE.and(raw, VAULT_MASK), EMPTY_FORKS));
        euint32 nothing8 = FHE.asEuint32(8 * EMPTY_CODE);
        for (uint8 j = 0; j < FORKS; j++) {
            euint32 code8 = FHE.select(s.honest, k8[j], nothing8);
            // Slot 1 holds the code again for a guard: max(8k, 32) is 8k for guards (k > 4), 32 otherwise.
            euint32 next8 = FHE.max(code8, uint32(8 * EMPTY_CODE));
            euint256 pattern = FHE.or(FHE.asEuint256(code8), FHE.shl(FHE.asEuint256(next8), uint8(64)));
            s.cover[j] = _place(FHE.or(pattern, COVER_FAR), raw, j);
        }
        s.vault16 = FHE.and(FHE.asEuint8(FHE.shr(raw, uint8(26))), uint8(48));
    }

    /// A template layout: public kind codes per fork, random lanes and vault lane (auto-fill and camps).
    function fill(uint8[6] memory codes) external returns (Sealed memory s) {
        uint32 kinds;
        for (uint256 j = 0; j < FORKS; j++) kinds |= uint32(uint256(codes[j]) << (5 * j + 2));
        s.layout = FHE.or(FHE.and(FHE.randEuint32(), LANE_MASK), kinds);
        for (uint8 j = 0; j < FORKS; j++) {
            uint256 code = codes[j];
            uint256 next = code > EMPTY_CODE ? code : EMPTY_CODE;
            uint256 pattern = (8 * code) | ((8 * next) << 64) | COVER_FAR;
            s.cover[j] = code == EMPTY_CODE ? FHE.asEuint256(NO_COVER) : _place(FHE.asEuint256(pattern), s.layout, j);
        }
        s.vault16 = FHE.and(FHE.asEuint8(FHE.shr(s.layout, uint8(26))), uint8(48));
    }

    // ---------------------------------------------------------------------------------------------
    // Gold moves (encrypted balances; nothing reverts on a secret)
    // ---------------------------------------------------------------------------------------------

    /// Pay `cost` iff pantry + vault covers it, from the pantry first, then the vault (upgrades).
    function pay(euint32 store, euint32 vault, uint32 cost) external returns (ebool paid, euint32, euint32) {
        paid = FHE.ge(FHE.add(store, vault), cost);
        euint32 fromStore = FHE.min(store, cost);
        euint32 fromVault = FHE.sub(cost, fromStore);
        return (
            paid,
            FHE.select(paid, FHE.sub(store, fromStore), store),
            FHE.select(paid, FHE.sub(vault, fromVault), vault)
        );
    }

    /// Move up to `amount` between pantry and vault, clamped to what is there and to the pantry's room.
    function bank(bool toVault, euint32 amount, euint32 store, euint32 vault, uint32 cap)
        external
        returns (euint32, euint32)
    {
        euint32 moved = toVault ? FHE.min(amount, store) : FHE.min(FHE.min(amount, vault), FHE.sub(cap, store));
        return toVault
            ? (FHE.sub(store, moved), FHE.add(vault, moved))
            : (FHE.add(store, moved), FHE.sub(vault, moved));
    }

    // ---------------------------------------------------------------------------------------------
    // Sniffs (rules v2 sniff.ts): the question is public calldata, the answer is computed on ciphertext
    // ---------------------------------------------------------------------------------------------

    /// Packed question (rules v2 `packSniff`): one byte, family in bits 0–1 (1 vault, 2 scout), a scout's lane
    /// in bits 2–3 and its start in bit 4 (0 = F1–F3, 1 = F4–F6). The vault question is exactly 1.
    uint8 internal constant SNIFF_FAMILY_VAULT = 1;
    uint8 internal constant SNIFF_FAMILY_SCOUT = 2;
    uint8 internal constant SCOUT_FORKS = 3;
    /// Whiskers a scout costs, and the vault question (rules v2 WHISKERS_PER_SNIFF, WHISKERS_PER_VAULT_SNIFF).
    uint8 internal constant WHISKERS_PER_SNIFF = 1;
    uint8 internal constant WHISKERS_PER_VAULT_SNIFF = 2;

    /// The whisker cost of a packed question (rules v2 `sniffCost`). Reverts BadSniff on every byte rules v2
    /// `unpackSniff` refuses: family 0 or 3, a vault byte carrying lane or start bits, or bits 5–7 set.
    function sniffCost(uint8 q) internal pure returns (uint8) {
        if (q == SNIFF_FAMILY_VAULT) return WHISKERS_PER_VAULT_SNIFF;
        if (q & 3 != SNIFF_FAMILY_SCOUT || q > 31) revert BadSniff();
        return WHISKERS_PER_SNIFF;
    }

    /// Answer an already-validated question on a sealed layout (rules v2 `answerSniff` on `effectiveLayout`,
    /// which the cover words and vault16 already are). The lane and forks are public, so a scout reads its
    /// lane's cover slot with plaintext shifts: bit i is set when fork from+i covers the lane (any piece, a guard
    /// on either of its lanes). The vault question is 1 when the vault lane is 0 or 1 (vault16 < 32).
    /// `cover` holds the cover words of the scout's three forks (the caller picks them by start).
    function sniffAnswer(uint8 q, euint256[3] memory cover, euint8 vault16) external returns (euint8) {
        if (q == SNIFF_FAMILY_VAULT) return FHE.asEuint8(FHE.lt(vault16, uint8(32)));
        uint8 lane = (q >> 2) & 3;
        euint8[] memory bits = new euint8[](SCOUT_FORKS);
        for (uint8 i = 0; i < SCOUT_FORKS; i++) {
            euint256 c = cover[i];
            // The lane's slot is its low byte after the shift (asEuint8 truncates); 8 × 4 means nothing covers it.
            euint8 code8 = FHE.asEuint8(lane == 0 ? c : FHE.shr(c, uint8(64 * lane)));
            euint8 b = FHE.asEuint8(FHE.ne(code8, uint8(8 * EMPTY_CODE)));
            bits[i] = i == 0 ? b : FHE.shl(b, i);
        }
        return FHE.sum(bits);
    }

    // ---------------------------------------------------------------------------------------------
    // The raid (rules v2 `resolveRaid`): a fixed op sequence, no branching on secrets
    // ---------------------------------------------------------------------------------------------

    /// Per fork, the table byte the lead mouse meets on the walked lane (read as 16 bits: the high byte is
    /// the next entry and is always masked off).
    /// `hi` is route byte 1: lanes 4..6 and crew mouse 0.
    function _entries(euint32 routeCrew, euint8 hi, euint256[6] memory cover, uint8 crewLevel)
        private
        returns (euint16[6] memory e)
    {
        euint8 lo = FHE.asEuint8(routeCrew); // lanes 0..3
        euint8 cr = FHE.asEuint8(FHE.shr(routeCrew, uint8(16))); // crew mice 1, 2
        // Each mouse's table row: shift the table by 64 × its element. (A u8 shift drops the bits above.)
        euint256 table = FHE.asEuint256(forkTable(crewLevel));
        euint256[3] memory row = [
            FHE.shr(table, FHE.and(hi, uint8(192))),
            FHE.shr(table, FHE.shl(cr, uint8(6))),
            FHE.shr(table, FHE.and(FHE.shl(cr, uint8(4)), uint8(192)))
        ];
        // 64 × the walked lane of each fork, to pick its cover slot.
        euint8[6] memory lane = [
            FHE.shl(lo, uint8(6)),
            FHE.and(FHE.shl(lo, uint8(4)), uint8(192)),
            FHE.and(FHE.shl(lo, uint8(2)), uint8(192)),
            FHE.and(lo, uint8(192)),
            FHE.shl(hi, uint8(6)),
            FHE.and(FHE.shl(hi, uint8(4)), uint8(192))
        ];
        for (uint8 j = 0; j < FORKS; j++) {
            euint8 code8 = FHE.asEuint8(FHE.shr(cover[j], lane[j]));
            e[j] = FHE.asEuint16(FHE.shr(row[j % 3], code8));
        }
    }

    /// Resolve one raid. With D = damage dealt so far, HP after fork j is CREW_HP - min(CREW_HP, D), which equals
    /// rules v2's saturating walk (HP never rises, and a fallen crew stays at 0). The crew is standing after
    /// fork j iff D < CREW_HP. A fork pays its slice iff the crew reached it standing and it did no damage
    /// (hitDropsSlice; a fork that does no damage leaves the crew standing). Its event shows only if the crew
    /// reached it standing.
    function resolve(
        euint32 routeCrew,
        euint256[6] memory cover,
        euint8 vault16,
        uint8 crewLevel,
        euint32 store,
        euint32 vault
    ) external returns (Outcome memory o) {
        euint8 hi = FHE.asEuint8(FHE.shr(routeCrew, uint8(8)));
        euint16[6] memory e = _entries(routeCrew, hi, cover, crewLevel);
        euint16 zero16 = FHE.asEuint16(0);
        euint16 full = FHE.asEuint16(HP_UNITS);
        euint16[] memory clean = new euint16[](FORKS);
        euint16[] memory events = new euint16[](FORKS);
        euint16 dealt;
        ebool alive;
        ebool alive3;
        for (uint8 j = 0; j < FORKS; j++) {
            euint16 dmg = FHE.and(e[j], uint16(31));
            dealt = j == 0 ? dmg : FHE.add(dealt, dmg);
            // What the crew reached standing: fork 0 always, later forks only while alive.
            euint16 met = j == 0 ? e[0] : FHE.select(alive, e[j], zero16);
            clean[j] = FHE.and(met, uint16(128));
            euint16 ev = FHE.and(met, uint16(96)); // event at bits 5–6 → bits 2j..2j+1
            events[j] = 2 * j >= 5 ? FHE.shl(ev, 2 * j - 5) : FHE.shr(ev, 5 - 2 * j);
            alive = FHE.lt(dealt, uint16(HP_UNITS));
            if (j == 2) alive3 = alive;
            o.hpAfter[j] = FHE.mul(FHE.sub(full, FHE.min(dealt, uint16(HP_UNITS))), uint16(DAMAGE_UNIT));
        }
        o.forkEvent = FHE.sum(events);
        o.slice = FHE.shr(store, uint8(3)); // 1/8 of the pantry per fork that pays
        euint32 paid = FHE.asEuint32(FHE.shr(FHE.sum(clean), uint8(7)));
        o.storeLoot = FHE.mul(o.slice, paid);
        // The gate: lane 6 sits at bits 4–5 of route byte 1, i.e. 16 × lane, as the vault is stored.
        euint8 gate16 = FHE.and(hi, uint8(48));
        o.vaulted = FHE.and(alive, FHE.eq(gate16, vault16));
        // A quarter of the vault (rules v2 VAULT_LOOT_DIV = 4, P6 balance re-run).
        o.vaultLoot = FHE.select(o.vaulted, FHE.shr(vault, uint8(2)), FHE.asEuint32(0));
        // Stars: vault = 3; all six forks = 2; at least three forks = 1. Vaulted implies alive implies alive3,
        // so the stars are the count of the three.
        euint8[] memory star = new euint8[](3);
        star[0] = FHE.asEuint8(alive3);
        star[1] = FHE.asEuint8(alive);
        star[2] = FHE.asEuint8(o.vaulted);
        o.stars = FHE.sum(star);
    }
}
