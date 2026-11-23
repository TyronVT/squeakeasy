// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import { FHE, ebool, euint8, euint16, euint32, euint256, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";
import { SqueakeasyV2Logic } from "./SqueakeasyV2Logic.sol";

/// @title Squeakeasy v2, "Crews & Kinds" (docs/PIVOT.md): sealed burrows with public contents.
/// @notice Lives beside `SqueakeasyGame` (v1), which stays untouched and deployable until v2 is live.
///         Every v1 feature is kept (register, bank, raid, raidCamp, settle, energy, shutters, camps, deck
///         rotation, two-tx upgrades, secondsPerMinute). What changes (PIVOT §2–3):
/// - A layout is a `euint32`: fork j at bits 5j..5j+4 (lane in the low 2 bits, 3-bit kind code above),
///   vault lane at bits 30–31. Kind code: low two bits = element (0 plain, 1 ember, 2 iron, 3 frost), high
///   bit = guard; guard + plain (code 4) is an empty fork. Same packing as rules v2 `packLayout`.
/// - `rig` also takes a public manifest (3 bits per piece kind, rules v2 `packManifest`). Its counts, the
///   unlocked kinds and the rig budget are checked in plaintext; whether the encrypted layout matches it is
///   checked under encryption. A layout that does not match defends as all-empty forks with its vault lane
///   kept (rules v2 `effectiveLayout`). The manifest is stored publicly for target cards.
/// - A raid's input is one `euint32`: route lanes at bits 2j..2j+1 (7 columns), crew mouse i's element at
///   bits 14+2i..15+2i (rules v2 `packRoute`). Resolution mirrors rules v2 `resolveRaid`: element matchups
///   against the lead mouse (mouse i leads forks i and i+3), guards covering their lane and the next one
///   (wrapping), saturating HP, a hit drops that fork's pantry slice, and `forkEvent` (2 bits per fork: 0
///   clear, 1 hit, 2 weak, 3 countered), zeroed for every fork after the crew fell.
/// - A crew element the raider has not unlocked (`crew` upgrade) is never a revert, since the crew is
///   secret: that mouse simply fights as plain. Honest clients never send one.
///
/// Privacy (SPEC §9.4, §12; PIVOT §3.2), unchanged from v1:
/// - A sealed layout is readable by nobody but its owner (and the defender's own raid reports).
/// - Raider and defender may decrypt a raid's hpAfter, forkEvent, pantry slice, loot, vaulted, and the
///   route+crew. Nobody else gets anything. Only the stars are publicly decryptable (for `settle`).
/// - Nothing the raider can decrypt depends on a lane the route did not walk, or on a fork after the crew
///   fell: per-fork intermediates are never granted to anyone.
/// - The raid is one constant-cost transaction: the same FHE ops whatever the route meets.
///
/// How the raid stays cheap (HCU and gas, PIVOT §6 P2): `rig` precomputes, per fork, a "cover" word with one
/// slot per lane holding the kind of piece that covers it. A raid then reads the walked lane's slot and looks
/// up (lead element, kind) in a public 256-bit table of (damage, event, clean) bytes: two encrypted lookups
/// per fork. The ciphertext work lives in the linked library `SqueakeasyV2Logic` (EIP-170 size limit); it
/// runs by DELEGATECALL, so its results belong to this contract, and only this contract grants ACL entries.
contract SqueakeasyGameV2 is ZamaEthereumConfig {
    // ---------------------------------------------------------------------------------------------
    // Rules (keep in sync with packages/rules/src/constants.ts and src/v2/constants.ts)
    // ---------------------------------------------------------------------------------------------

    uint8 public constant FORKS = 6;
    uint8 public constant MAX_DECK = 4;
    uint8 public constant BASE_DECK = 3;
    uint8 public constant ENERGY_MAX = 5;
    uint32 public constant ENERGY_REGEN_MIN = 120;
    uint32 public constant SHIELD_MIN = 240;
    uint32 public constant RERIG_FEE = 50;
    uint32 public constant START_STORE = 600;
    uint32 public constant START_VAULT = 400;
    uint32 public constant START_TROPHIES = 120;
    uint8 public constant CAMPS_PER_DAY = 3;

    /// v2 combat (rules v2 DEFAULT_RULES, the round-4 values). No upgrade changes these.
    /// The values live in SqueakeasyV2Logic; these getters expose them.
    uint8 public constant CREW_HP = SqueakeasyV2Logic.CREW_HP;
    uint8 public constant PIECE_DAMAGE = SqueakeasyV2Logic.PIECE_DAMAGE;
    uint8 public constant GUARD_DAMAGE = SqueakeasyV2Logic.GUARD_DAMAGE;
    uint8 public constant WEAK_MULTIPLIER = SqueakeasyV2Logic.WEAK_MULTIPLIER;
    /// Rig points per layout at `budget` level 0 (+1 per `budget` level).
    uint8 public constant RIG_BUDGET = SqueakeasyV2Logic.RIG_BUDGET;
    uint8 private constant EMPTY_CODE = SqueakeasyV2Logic.EMPTY_CODE;

    /// Upgrade keys (rules v2 UPGRADES order): 0 cap, 1 prod, 2 slot, 3 kinds, 4 crew, 5 budget, 6 nose.
    /// v1's `trap` and `hp` are gone: damage and HP are constants.
    uint8 public constant UPGRADE_KEYS = 7;
    uint8 private constant K_CAP = 0;
    uint8 private constant K_PROD = 1;
    uint8 private constant K_SLOT = 2;
    uint8 private constant K_KINDS = 3;
    uint8 private constant K_CREW = 4;
    uint8 private constant K_BUDGET = 5;
    uint8 private constant K_NOSE = 6;

    function storeCap(uint8 level) public pure returns (uint32) {
        return [uint32(2000), 3000, 4500, 6500, 9000][level];
    }

    function productionPerHour(uint8 level) public pure returns (uint32) {
        return [uint32(120), 160, 210, 270, 340][level];
    }

    function upgradeMax(uint8 key) public pure returns (uint8) {
        if (key >= UPGRADE_KEYS) revert BadUpgrade();
        return [uint8(4), 4, 1, 3, 2, 3, 2][key];
    }

    function upgradeCost(uint8 key, uint8 level) public pure returns (uint32) {
        uint32 l = uint32(level) + 1;
        if (key == K_CAP) return 200 * l;
        if (key == K_PROD || key == K_KINDS || key == K_CREW) return 300 * l;
        if (key == K_SLOT) return 800;
        if (key == K_BUDGET || key == K_NOSE) return 250 * l;
        revert BadUpgrade();
    }

    /// Upgrade time in game minutes.
    function upgradeMinutes(uint8 key, uint8 level) public pure returns (uint32) {
        uint32 l = uint32(level) + 1;
        if (key == K_CAP || key == K_KINDS || key == K_CREW) return 90 * l;
        if (key == K_PROD) return 120 * l;
        if (key == K_SLOT) return 180;
        if (key == K_BUDGET || key == K_NOSE) return 60 * l;
        revert BadUpgrade();
    }

    /// Plaintext manifest checks at seal time (rules v2 `manifestProblem`): reverts with BadManifest,
    /// TooManyPieces, KindLocked or OverBudget (in that order), so a client can pre-check with eth_call.
    function checkManifest(uint32 manifest, uint8 kindsLevel, uint8 budgetLevel) public pure {
        SqueakeasyV2Logic.checkManifest(manifest, kindsLevel, budgetLevel);
    }

    /// The public fork table a raider at `crew` level `crewLevel` fights with (see SqueakeasyV2Logic): element
    /// c's row at bits 64c.., entry k at byte k of the row = damage / 5 | event << 5 | clean << 7.
    function forkTable(uint8 crewLevel) external pure returns (uint256) {
        return SqueakeasyV2Logic.forkTable(crewLevel);
    }

    // ---------------------------------------------------------------------------------------------
    // State
    // ---------------------------------------------------------------------------------------------

    /// Real seconds per game minute (60 on a live network; smaller for demos and tests).
    uint32 public immutable secondsPerMinute;
    /// Real seconds per game day (camps refresh daily).
    uint64 public immutable secondsPerDay;

    enum BuilderState {
        Idle,
        AwaitingPayment,
        Building
    }

    struct Builder {
        BuilderState state;
        uint8 key;
        uint64 start;
        uint64 done;
        ebool paid;
    }

    /// One sealed layout slot.
    struct Seal {
        /// The layout that defends (rules v2 `effectiveLayout`): owner-readable.
        euint32 layout;
        /// Per fork, slot l (bits 64l..) = 8 × kind code of the piece covering lane l (8 × 4 = none).
        /// Contract-only.
        euint256[6] cover;
        /// 16 × the vault lane. Contract-only.
        euint8 vault16;
        /// Whether the sealed layout matched its manifest. Owner-readable.
        ebool honest;
        /// Public piece counts (rules v2 `packManifest`).
        uint32 manifest;
        bool saved;
    }

    struct Player {
        bool registered;
        string name;
        uint8[7] levels;
        euint32 store;
        euint32 vault;
        uint64 accruedAt;
        uint8 energy;
        uint64 energyAt;
        uint32 trophies;
        uint64 shieldUntil;
        Seal[4] deck;
        uint8 next;
        Builder builder;
    }

    struct Camp {
        bool exists;
        uint32 manifest;
        euint32 layout;
        euint256[6] cover;
        euint8 vault16;
        euint32 store;
        euint32 vault;
    }

    struct Raid {
        address raider;
        /// Zero for a bandit camp.
        address defender;
        bool camp;
        uint64 campDay;
        uint8 campIndex;
        uint64 at;
        uint8 slot;
        bool autoFilled;
        /// The public manifest of the layout that defended.
        uint32 manifest;
        /// The raider's `crew` level: elements above it fought as plain.
        uint8 crewLevel;
        /// Route + crew (rules v2 `packRoute`): raider and defender.
        euint32 route;
        /// The layout that defended (rivals only): the defender, never the raider.
        euint32 layout;
        /// Crew HP after each fork, saturating at 0.
        euint16[6] hpAfter;
        /// 2 bits per fork (rules v2 `packForkEvents`), zeroed after the crew fell.
        euint16 forkEvent;
        euint32 storeSlice;
        euint32 storeLoot;
        euint32 vaultLoot;
        ebool vaulted;
        euint8 stars;
        bool settled;
        uint8 clearStars;
        int32 raiderTrophyDelta;
        int32 defenderTrophyDelta;
    }

    mapping(address => Player) private _players;
    address[] private _playerList;
    mapping(uint64 => Camp[3]) private _camps;
    mapping(uint64 => mapping(address => bool[3])) private _campCleared;
    Raid[] private _raids;

    // ---------------------------------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------------------------------

    event Registered(address indexed player, string name);
    event Rigged(address indexed player, uint8 slot, bool feeCharged, uint32 manifest);
    event Banked(address indexed player, bool toVault);
    event CampsRefreshed(uint64 indexed day);
    event Raided(
        uint256 indexed raidId,
        address indexed raider,
        address indexed defender,
        bool camp,
        uint64 campDay,
        uint8 campIndex,
        uint8 slot,
        bool autoFilled
    );
    event RaidSettled(uint256 indexed raidId, uint8 stars, int32 raiderTrophyDelta, int32 defenderTrophyDelta);
    event UpgradeStarted(address indexed player, uint8 key);
    event UpgradeConfirmed(address indexed player, uint8 key, bool paid, uint64 done);
    event UpgradeFinished(address indexed player, uint8 key, uint8 level);

    // ---------------------------------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------------------------------

    error NotRegistered();
    error AlreadyRegistered();
    error BadName();
    error BadSlot();
    error OutOfEnergy();
    error Shielded();
    error SelfRaid();
    error CampCleared();
    error NoCamps();
    error BadCamp();
    error BadUpgrade();
    error BuilderBusy();
    error NoPendingPayment();
    error AlreadySettled();
    error UnknownRaid();
    /// Manifest checks (rules v2 `manifestProblem`, in its order). Raised by SqueakeasyV2Logic.checkManifest.
    error BadManifest();
    error TooManyPieces();
    error KindLocked();
    error OverBudget();

    constructor(uint32 secondsPerMinute_) {
        require(secondsPerMinute_ > 0, "secondsPerMinute");
        secondsPerMinute = secondsPerMinute_;
        secondsPerDay = uint64(secondsPerMinute_) * 1440;
    }

    // ---------------------------------------------------------------------------------------------
    // Time helpers
    // ---------------------------------------------------------------------------------------------

    function currentDay() public view returns (uint64) {
        return uint64(block.timestamp) / secondsPerDay;
    }

    function _minutes(uint64 fromTs) private view returns (uint64) {
        return block.timestamp <= fromTs ? 0 : (uint64(block.timestamp) - fromTs) / secondsPerMinute;
    }

    modifier onlyRegistered() {
        if (!_players[msg.sender].registered) revert NotRegistered();
        _;
    }

    // ---------------------------------------------------------------------------------------------
    // Lazy upkeep: production, energy, builder (no keeper transactions)
    // ---------------------------------------------------------------------------------------------

    /// Plaintext gold produced since the last accrual (what `_accrue` will add, before the cap).
    function pendingProduction(address who) public view returns (uint32) {
        Player storage p = _players[who];
        if (!p.registered) return 0;
        uint64 m = _minutes(p.accruedAt);
        uint256 amount = (uint256(productionPerHour(p.levels[K_PROD])) * m) / 60;
        return amount > type(uint32).max ? type(uint32).max : uint32(amount);
    }

    /// Add pending production to the pantry. Returns whether the pantry handle changed; the caller grants
    /// access to the new handle (a raid replaces it again in the same transaction, so it doesn't here).
    function _accrue(address who) private returns (bool changed) {
        Player storage p = _players[who];
        uint32 amount = pendingProduction(who);
        if (amount == 0) return false;
        uint64 m = (uint64(amount) * 60) / productionPerHour(p.levels[K_PROD]);
        p.accruedAt += m * secondsPerMinute;
        // Pantry never exceeds its cap (also what makes `cap - store` safe below).
        p.store = FHE.min(FHE.add(p.store, amount), storeCap(p.levels[K_CAP]));
        return true;
    }

    /// Energy now (with lazy regeneration) and the timestamp the next point arrives (0 when full).
    function energyOf(address who) public view returns (uint8 energy, uint64 nextAt) {
        Player storage p = _players[who];
        if (p.energy >= ENERGY_MAX) return (p.energy, 0);
        uint64 step = uint64(ENERGY_REGEN_MIN) * secondsPerMinute;
        uint64 gained = block.timestamp <= p.energyAt ? 0 : (uint64(block.timestamp) - p.energyAt) / step;
        uint64 e = uint64(p.energy) + gained;
        if (e >= ENERGY_MAX) return (ENERGY_MAX, 0);
        return (uint8(e), p.energyAt + (gained + 1) * step);
    }

    function _syncEnergy(address who) private {
        Player storage p = _players[who];
        if (p.energy >= ENERGY_MAX) return;
        (uint8 e, ) = energyOf(who);
        uint64 step = uint64(ENERGY_REGEN_MIN) * secondsPerMinute;
        uint64 gained = uint64(e - p.energy);
        p.energyAt += gained * step;
        p.energy = e;
    }

    function _finishBuild(address who) private {
        Builder storage b = _players[who].builder;
        if (b.state == BuilderState.Building && block.timestamp >= b.done) {
            Player storage p = _players[who];
            p.levels[b.key] += 1;
            b.state = BuilderState.Idle;
            emit UpgradeFinished(who, b.key, p.levels[b.key]);
        }
    }

    /// Run all lazy upkeep for `who` (anyone may call it, e.g. to finish an upgrade on time).
    function poke(address who) public {
        if (!_players[who].registered) revert NotRegistered();
        _finishBuild(who);
        if (_accrue(who)) _own(_players[who].store, who);
        _syncEnergy(who);
    }

    // ---------------------------------------------------------------------------------------------
    // ACL helpers
    // ---------------------------------------------------------------------------------------------

    function _own(euint32 v, address owner) private {
        FHE.allowThis(v);
        FHE.allow(v, owner);
    }

    // ---------------------------------------------------------------------------------------------
    // Templates: auto-fill layouts and bandit camps (public kinds per fork, random lanes and vault)
    // ---------------------------------------------------------------------------------------------

    /// Auto-fill: 2 spikes + 3 ember grates (8 points, all unlocked at `kinds` 0), fork order rotated by slot.
    uint32 public constant AUTO_FILL_MANIFEST = 2 | (3 << 3);

    function _autoFillCodes(uint8 slot) private pure returns (uint8[6] memory codes) {
        uint8[6] memory base = [1, 0, 1, EMPTY_CODE, 0, 1];
        for (uint8 j = 0; j < FORKS; j++) codes[j] = base[(j + slot) % FORKS];
    }

    /// Camp templates (kind code per fork): camp 0 is easy, camp 2 is hard.
    function _campCodes(uint8 i) private pure returns (uint8[6] memory) {
        if (i == 0) return [uint8(0), 1, EMPTY_CODE, 0, 1, EMPTY_CODE]; // 2 spike, 2 grate: 6 points
        if (i == 1) return [uint8(0), 2, 1, 3, 0, EMPTY_CODE]; // 2 spike, grate, axe, vent: 8 points
        return [uint8(1), 6, 2, 0, 3, EMPTY_CODE]; // spike, grate, axe, vent, iron guard: 10 points
    }

    /// Store a sealed layout's handles; the contract keeps access to all of them.
    function _store(Seal storage s, SqueakeasyV2Logic.Sealed memory x) private {
        s.layout = x.layout;
        FHE.allowThis(x.layout);
        for (uint8 j = 0; j < FORKS; j++) {
            s.cover[j] = x.cover[j];
            FHE.allowThis(x.cover[j]);
        }
        s.vault16 = x.vault16;
        FHE.allowThis(x.vault16);
    }

    // ---------------------------------------------------------------------------------------------
    // Burrow
    // ---------------------------------------------------------------------------------------------

    function register(string calldata name) external {
        Player storage p = _players[msg.sender];
        if (p.registered) revert AlreadyRegistered();
        uint256 len = bytes(name).length;
        if (len == 0 || len > 24) revert BadName();
        p.registered = true;
        p.name = name;
        p.store = FHE.asEuint32(START_STORE);
        p.vault = FHE.asEuint32(START_VAULT);
        _own(p.store, msg.sender);
        _own(p.vault, msg.sender);
        p.accruedAt = uint64(block.timestamp);
        p.energy = ENERGY_MAX;
        p.energyAt = uint64(block.timestamp);
        p.trophies = START_TROPHIES;
        // Unsealed slots defend with an auto-fill layout (template kinds, random lanes and vault); the owner
        // may read their own deck.
        ebool yes = FHE.asEbool(true);
        FHE.allowThis(yes);
        FHE.allow(yes, msg.sender);
        for (uint8 i = 0; i < MAX_DECK; i++) {
            Seal storage s = p.deck[i];
            _store(s, SqueakeasyV2Logic.fill(_autoFillCodes(i)));
            FHE.allow(s.layout, msg.sender);
            s.honest = yes;
            s.manifest = AUTO_FILL_MANIFEST;
        }
        _playerList.push(msg.sender);
        emit Registered(msg.sender, name);
    }

    function deckSize(address who) public view returns (uint8) {
        return BASE_DECK + _players[who].levels[K_SLOT];
    }

    /// Seal `layout` (rules v2 `packLayout`) with its public `manifest` (rules v2 `packManifest`) into
    /// `slot`. The manifest's counts, unlocked kinds and budget are checked here in plaintext; a layout that
    /// does not match the manifest is accepted but defends as all-empty forks (its vault lane kept). Free on
    /// an empty slot or while the shutters are down; otherwise the re-rig fee is taken from the pantry,
    /// clamped to what is there (an encrypted balance can't make the transaction revert).
    function rig(uint8 slot, externalEuint32 encLayout, bytes calldata inputProof, uint32 manifest)
        external
        onlyRegistered
    {
        Player storage p = _players[msg.sender];
        if (slot >= deckSize(msg.sender)) revert BadSlot();
        SqueakeasyV2Logic.checkManifest(manifest, p.levels[K_KINDS], p.levels[K_BUDGET]);
        bool accrued = _accrue(msg.sender);
        Seal storage s = p.deck[slot];
        bool fee = s.saved && block.timestamp >= p.shieldUntil;
        if (fee) p.store = FHE.sub(p.store, FHE.min(p.store, RERIG_FEE));
        if (accrued || fee) _own(p.store, msg.sender);
        // A fresh handle on every re-rig, so old ACL grants never cover the new layout.
        SqueakeasyV2Logic.Sealed memory x = SqueakeasyV2Logic.seal(FHE.fromExternal(encLayout, inputProof), manifest);
        _store(s, x);
        FHE.allow(x.layout, msg.sender);
        s.honest = x.honest;
        FHE.allowThis(x.honest);
        FHE.allow(x.honest, msg.sender);
        s.manifest = manifest;
        s.saved = true;
        emit Rigged(msg.sender, slot, fee, manifest);
    }

    /// Move gold between pantry and vault. The amount is encrypted and clamped with FHE.min, so the
    /// transaction never reverts on a secret.
    function bank(bool toVault, externalEuint32 encAmount, bytes calldata inputProof) external onlyRegistered {
        Player storage p = _players[msg.sender];
        _accrue(msg.sender);
        euint32 amount = FHE.fromExternal(encAmount, inputProof);
        euint32 moved;
        if (toVault) {
            moved = FHE.min(amount, p.store);
        } else {
            euint32 room = FHE.sub(storeCap(p.levels[K_CAP]), p.store);
            moved = FHE.min(FHE.min(amount, p.vault), room);
        }
        p.store = toVault ? FHE.sub(p.store, moved) : FHE.add(p.store, moved);
        p.vault = toVault ? FHE.add(p.vault, moved) : FHE.sub(p.vault, moved);
        _own(p.store, msg.sender);
        _own(p.vault, msg.sender);
        emit Banked(msg.sender, toVault);
    }

    // ---------------------------------------------------------------------------------------------
    // Bandit camps (contract-run, refreshed daily)
    // ---------------------------------------------------------------------------------------------

    /// Draw today's three camps (template kinds with random lanes and vault, random stores). Anyone may
    /// call it once per day.
    function refreshCamps() public {
        uint64 day = currentDay();
        Camp[3] storage camps = _camps[day];
        if (camps[0].exists) return;
        for (uint8 i = 0; i < CAMPS_PER_DAY; i++) {
            Camp storage c = camps[i];
            c.exists = true;
            uint8[6] memory codes = _campCodes(i);
            c.manifest = SqueakeasyV2Logic.manifestOf(codes);
            SqueakeasyV2Logic.Sealed memory x = SqueakeasyV2Logic.fill(codes);
            c.layout = x.layout;
            c.cover = x.cover;
            c.vault16 = x.vault16;
            FHE.allowThis(x.layout);
            FHE.allowThis(x.vault16);
            for (uint8 j = 0; j < FORKS; j++) FHE.allowThis(x.cover[j]);
            // Pantry 250..761, vault 150..661 (power-of-two random bound, then an offset).
            c.store = FHE.add(FHE.randEuint32(512), uint32(250));
            c.vault = FHE.add(FHE.randEuint32(512), uint32(150));
            FHE.allowThis(c.store);
            FHE.allowThis(c.vault);
        }
        emit CampsRefreshed(day);
    }

    // ---------------------------------------------------------------------------------------------
    // Raids
    // ---------------------------------------------------------------------------------------------

    function _spendEnergy() private {
        _syncEnergy(msg.sender);
        Player storage p = _players[msg.sender];
        if (p.energy == 0) revert OutOfEnergy();
        if (p.energy == ENERGY_MAX) p.energyAt = uint64(block.timestamp);
        p.energy -= 1;
    }

    /// Pay the raider: pantry up to its cap, the rest spills into the vault.
    function _credit(address raider, euint32 total) private {
        Player storage r = _players[raider];
        euint32 room = FHE.sub(storeCap(r.levels[K_CAP]), r.store);
        euint32 toStore = FHE.min(total, room);
        r.store = FHE.add(r.store, toStore);
        r.vault = FHE.add(r.vault, FHE.sub(total, toStore));
        _own(r.store, raider);
        _own(r.vault, raider);
    }

    function _record(
        SqueakeasyV2Logic.Outcome memory o,
        euint32 routeCrew,
        address defender,
        bool camp,
        uint64 campDay,
        uint8 campIndex,
        uint8 slot,
        bool autoFilled,
        uint32 manifest,
        uint8 crewLevel
    ) private returns (uint256 raidId) {
        raidId = _raids.length;
        Raid storage r = _raids.push();
        r.raider = msg.sender;
        r.defender = defender;
        r.camp = camp;
        r.campDay = campDay;
        r.campIndex = campIndex;
        r.at = uint64(block.timestamp);
        r.slot = slot;
        r.autoFilled = autoFilled;
        r.manifest = manifest;
        r.crewLevel = crewLevel;
        r.route = routeCrew;
        r.forkEvent = o.forkEvent;
        r.storeSlice = o.slice;
        r.storeLoot = o.storeLoot;
        r.vaultLoot = o.vaultLoot;
        r.vaulted = o.vaulted;
        r.stars = o.stars;
        // The replay data: raider and defender only. The route+crew is the raider's own input; the defender
        // learns it after the raid (for the report and the revenge raid). User decryption needs the contract on
        // the ACL too, not only the user.
        address[3] memory who = [address(this), msg.sender, defender];
        for (uint8 k = 0; k < 3; k++) {
            address a = who[k];
            if (a == address(0)) continue;
            FHE.allow(routeCrew, a);
            FHE.allow(o.forkEvent, a);
            FHE.allow(o.slice, a);
            FHE.allow(o.storeLoot, a);
            FHE.allow(o.vaultLoot, a);
            FHE.allow(o.vaulted, a);
            for (uint8 j = 0; j < FORKS; j++) FHE.allow(o.hpAfter[j], a);
        }
        for (uint8 j = 0; j < FORKS; j++) r.hpAfter[j] = o.hpAfter[j];
        // Stars are public (anyone may decrypt them): they feed the trophy ledger via `settle`.
        FHE.allowThis(o.stars);
        FHE.makePubliclyDecryptable(o.stars);
        emit Raided(raidId, msg.sender, defender, camp, campDay, campIndex, slot, autoFilled);
    }

    /// Raid a rival burrow with an encrypted route + crew (rules v2 `packRoute`). One transaction.
    function raid(address target, externalEuint32 encRouteCrew, bytes calldata inputProof)
        external
        onlyRegistered
        returns (uint256 raidId)
    {
        if (target == msg.sender) revert SelfRaid();
        Player storage d = _players[target];
        if (!d.registered) revert NotRegistered();
        if (block.timestamp < d.shieldUntil) revert Shielded();
        _finishBuild(msg.sender);
        _accrue(msg.sender);
        _accrue(target);
        _spendEnergy();

        uint8 slot = d.next;
        Seal storage s = d.deck[slot];
        bool autoFilled = !s.saved;
        d.next = uint8((uint16(d.next) + 1) % deckSize(target));
        uint8 crewLevel = _players[msg.sender].levels[K_CREW];
        euint32 routeCrew = FHE.fromExternal(encRouteCrew, inputProof);
        SqueakeasyV2Logic.Outcome memory o = SqueakeasyV2Logic.resolve(routeCrew, s.cover, s.vault16, crewLevel, d.store, d.vault);

        d.store = FHE.sub(d.store, o.storeLoot);
        d.vault = FHE.sub(d.vault, o.vaultLoot);
        _own(d.store, target);
        _own(d.vault, target);
        _credit(msg.sender, FHE.add(o.storeLoot, o.vaultLoot));
        // Shutters go down on the defender: free re-rig and no raids for SHIELD_MIN.
        d.shieldUntil = uint64(block.timestamp) + uint64(SHIELD_MIN) * secondsPerMinute;
        raidId = _record(o, routeCrew, target, false, 0, 0, slot, autoFilled, s.manifest, crewLevel);
        // The defender's report replays against the layout that defended (it may be re-rigged later).
        _raids[raidId].layout = s.layout;
        FHE.allow(s.layout, target);
    }

    /// Raid one of today's bandit camps with an encrypted route + crew.
    function raidCamp(uint8 campIndex, externalEuint32 encRouteCrew, bytes calldata inputProof)
        external
        onlyRegistered
        returns (uint256 raidId)
    {
        if (campIndex >= CAMPS_PER_DAY) revert BadCamp();
        uint64 day = currentDay();
        Camp storage c = _camps[day][campIndex];
        if (!c.exists) revert NoCamps();
        if (_campCleared[day][msg.sender][campIndex]) revert CampCleared();
        _campCleared[day][msg.sender][campIndex] = true;
        _finishBuild(msg.sender);
        _accrue(msg.sender);
        _spendEnergy();

        uint8 crewLevel = _players[msg.sender].levels[K_CREW];
        euint32 routeCrew = FHE.fromExternal(encRouteCrew, inputProof);
        SqueakeasyV2Logic.Outcome memory o = SqueakeasyV2Logic.resolve(routeCrew, c.cover, c.vault16, crewLevel, c.store, c.vault);
        c.store = FHE.sub(c.store, o.storeLoot);
        c.vault = FHE.sub(c.vault, o.vaultLoot);
        FHE.allowThis(c.store);
        FHE.allowThis(c.vault);
        _credit(msg.sender, FHE.add(o.storeLoot, o.vaultLoot));
        raidId = _record(o, routeCrew, address(0), true, day, campIndex, 0, false, c.manifest, crewLevel);
    }

    /// Apply a raid's trophies once its stars are publicly decrypted (anyone may submit the KMS proof).
    function settle(uint256 raidId, bytes calldata abiEncodedStars, bytes calldata decryptionProof) external {
        if (raidId >= _raids.length) revert UnknownRaid();
        Raid storage r = _raids[raidId];
        if (r.settled) revert AlreadySettled();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(r.stars);
        FHE.checkSignatures(handles, abiEncodedStars, decryptionProof);
        uint8 stars = abi.decode(abiEncodedStars, (uint8));
        r.settled = true;
        r.clearStars = stars;
        int32 raiderDelta;
        int32 defenderDelta;
        if (r.camp) {
            raiderDelta = int32(uint32(stars)) * 2;
        } else {
            raiderDelta = stars > 0 ? int32(uint32(stars)) * 10 : int32(-5);
            defenderDelta = stars > 0 ? int32(uint32(stars)) * -8 : int32(6);
            _addTrophies(r.defender, defenderDelta);
        }
        _addTrophies(r.raider, raiderDelta);
        r.raiderTrophyDelta = raiderDelta;
        r.defenderTrophyDelta = defenderDelta;
        emit RaidSettled(raidId, stars, raiderDelta, defenderDelta);
    }

    function _addTrophies(address who, int32 delta) private {
        Player storage p = _players[who];
        int64 t = int64(uint64(p.trophies)) + delta;
        p.trophies = t < 0 ? 0 : uint32(uint64(t));
    }

    // ---------------------------------------------------------------------------------------------
    // Upgrades: paid from the encrypted balance; a single "paid" bit is publicly decrypted (2 tx)
    // ---------------------------------------------------------------------------------------------

    function startUpgrade(uint8 key) external onlyRegistered {
        if (key >= UPGRADE_KEYS) revert BadUpgrade();
        poke(msg.sender);
        Player storage p = _players[msg.sender];
        if (p.levels[key] >= upgradeMax(key)) revert BadUpgrade();
        if (p.builder.state != BuilderState.Idle) revert BuilderBusy();
        uint32 cost = upgradeCost(key, p.levels[key]);
        // Paid iff pantry + vault covers the cost; take it from the pantry first, then the vault.
        ebool paid = FHE.ge(FHE.add(p.store, p.vault), cost);
        euint32 fromStore = FHE.min(p.store, cost);
        euint32 fromVault = FHE.sub(cost, fromStore);
        p.store = FHE.select(paid, FHE.sub(p.store, fromStore), p.store);
        p.vault = FHE.select(paid, FHE.sub(p.vault, fromVault), p.vault);
        _own(p.store, msg.sender);
        _own(p.vault, msg.sender);
        FHE.allowThis(paid);
        FHE.makePubliclyDecryptable(paid);
        p.builder = Builder({ state: BuilderState.AwaitingPayment, key: key, start: 0, done: 0, paid: paid });
        emit UpgradeStarted(msg.sender, key);
    }

    /// Second step: submit the KMS-signed public decryption of the "paid" bit.
    function confirmUpgrade(bytes calldata abiEncodedPaid, bytes calldata decryptionProof) external onlyRegistered {
        Builder storage b = _players[msg.sender].builder;
        if (b.state != BuilderState.AwaitingPayment) revert NoPendingPayment();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(b.paid);
        FHE.checkSignatures(handles, abiEncodedPaid, decryptionProof);
        bool paid = abi.decode(abiEncodedPaid, (bool));
        if (paid) {
            uint8 level = _players[msg.sender].levels[b.key];
            b.state = BuilderState.Building;
            b.start = uint64(block.timestamp);
            b.done = b.start + uint64(upgradeMinutes(b.key, level)) * secondsPerMinute;
        } else {
            b.state = BuilderState.Idle;
        }
        emit UpgradeConfirmed(msg.sender, b.key, paid, b.done);
    }

    // ---------------------------------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------------------------------

    struct PlayerView {
        bool registered;
        string name;
        uint8[7] levels;
        euint32 store;
        euint32 vault;
        uint32 pendingProduction;
        uint8 energy;
        uint64 energyNextAt;
        uint32 trophies;
        uint64 shieldUntil;
        euint32[4] deck;
        ebool[4] honest;
        uint32[4] manifests;
        bool[4] saved;
        uint8 deckSize;
        uint8 next;
        BuilderState builderState;
        uint8 builderKey;
        uint64 builderStart;
        uint64 builderDone;
        ebool builderPaid;
    }

    function getPlayer(address who) external view returns (PlayerView memory v) {
        Player storage p = _players[who];
        v.registered = p.registered;
        if (!p.registered) return v;
        v.name = p.name;
        v.levels = p.levels;
        v.store = p.store;
        v.vault = p.vault;
        v.pendingProduction = pendingProduction(who);
        (v.energy, v.energyNextAt) = energyOf(who);
        v.trophies = p.trophies;
        v.shieldUntil = p.shieldUntil;
        for (uint8 i = 0; i < MAX_DECK; i++) {
            Seal storage s = p.deck[i];
            v.deck[i] = s.layout;
            v.honest[i] = s.honest;
            v.manifests[i] = s.manifest;
            v.saved[i] = s.saved;
        }
        v.deckSize = deckSize(who);
        v.next = p.next;
        v.builderState = p.builder.state;
        v.builderKey = p.builder.key;
        v.builderStart = p.builder.start;
        v.builderDone = p.builder.done;
        v.builderPaid = p.builder.paid;
        // A finished build that nobody poked yet still reads as building until `done`; the UI uses `done`.
    }

    /// The public manifest of the layout that will defend `who`'s next raid (for target cards).
    function nextManifest(address who) external view returns (uint32) {
        Player storage p = _players[who];
        return p.deck[p.next].manifest;
    }

    function playerCount() external view returns (uint256) {
        return _playerList.length;
    }

    function playersPage(uint256 offset, uint256 count) external view returns (address[] memory out) {
        uint256 n = _playerList.length;
        if (offset >= n) return out;
        uint256 end = offset + count > n ? n : offset + count;
        out = new address[](end - offset);
        for (uint256 i = offset; i < end; i++) out[i - offset] = _playerList[i];
    }

    struct CampView {
        bool exists;
        uint32 manifest;
        bool clearedByCaller;
        euint32 store;
    }

    /// Today's camps; `store` is a sealed handle (nobody can read it) shown as the camp's "gold".
    function getCamps(address viewer) external view returns (uint64 day, CampView[3] memory out) {
        day = currentDay();
        for (uint8 i = 0; i < CAMPS_PER_DAY; i++) {
            Camp storage c = _camps[day][i];
            out[i] = CampView(c.exists, c.manifest, _campCleared[day][viewer][i], c.store);
        }
    }

    /// A camp's sealed layout handle (contract-only: nobody can decrypt it; exposed for test tooling).
    function campLayout(uint64 day, uint8 i) external view returns (euint32) {
        return _camps[day][i].layout;
    }

    function raidCount() external view returns (uint256) {
        return _raids.length;
    }

    function getRaid(uint256 raidId) external view returns (Raid memory) {
        if (raidId >= _raids.length) revert UnknownRaid();
        return _raids[raidId];
    }
}
