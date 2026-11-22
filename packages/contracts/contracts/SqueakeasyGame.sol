// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import { FHE, ebool, euint8, euint16, euint32, externalEuint16, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title Squeakeasy: raid burrows nobody can see into, not even us.
/// @notice One contract for the whole game (SPEC §12). Burrow layouts, pantry/vault balances, raid routes
///         and raid outcomes are FHE-encrypted; levels, energy, trophies and shutters are public.
///
/// Privacy rules (SPEC §9.4, §12):
/// - A layout (7 two-bit lanes packed in a euint16) is readable by nobody but its owner.
/// - A raid exposes the crew's HP trajectory `hpAfter[0..5]` (saturating at 0) and the loot to the raider and
///   the defender, NEVER per-fork trap booleans. Forks after the crew falls read 0 and leak nothing.
/// - Only the stars are made publicly decryptable; `settle` verifies the KMS proof and moves trophies.
/// - The raid is one constant-cost transaction: same FHE ops whatever the route hits (no branching on secrets).
///
/// Game rules mirror `packages/rules` (constants.ts / resolveRaid.ts); the tests check they agree.
contract SqueakeasyGame is ZamaEthereumConfig {
    // ---------------------------------------------------------------------------------------------
    // Rules (SPEC §4; keep in sync with packages/rules/src/constants.ts)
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

    /// Upgrade keys: 0 trap damage, 1 crew HP, 2 pantry cap, 3 gold mine, 4 fourth layout slot.
    uint8 public constant UPGRADE_KEYS = 5;

    function trapDamage(uint8 level) public pure returns (uint8) {
        return [40, 50, 60, 70, 80][level];
    }

    function squadHp(uint8 level) public pure returns (uint8) {
        return [100, 120, 140, 160, 180][level];
    }

    function storeCap(uint8 level) public pure returns (uint32) {
        return [uint32(2000), 3000, 4500, 6500, 9000][level];
    }

    function productionPerHour(uint8 level) public pure returns (uint32) {
        return [uint32(120), 160, 210, 270, 340][level];
    }

    function upgradeMax(uint8 key) public pure returns (uint8) {
        return key == 4 ? 1 : 4;
    }

    function upgradeCost(uint8 key, uint8 level) public pure returns (uint32) {
        uint32 l = uint32(level) + 1;
        if (key == 0 || key == 1) return 250 * l;
        if (key == 2) return 200 * l;
        if (key == 3) return 300 * l;
        return 800;
    }

    /// Upgrade time in game minutes.
    function upgradeMinutes(uint8 key, uint8 level) public pure returns (uint32) {
        uint32 l = uint32(level) + 1;
        if (key == 0 || key == 1) return 60 * l;
        if (key == 2) return 90 * l;
        if (key == 3) return 120 * l;
        return 180;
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

    struct Player {
        bool registered;
        string name;
        uint8[5] levels;
        euint32 store;
        euint32 vault;
        uint64 accruedAt;
        uint8 energy;
        uint64 energyAt;
        uint32 trophies;
        uint64 shieldUntil;
        euint16[4] deck;
        bool[4] saved;
        uint8 next;
        Builder builder;
    }

    struct Camp {
        bool exists;
        uint8 trapLevel;
        euint16 layout;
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
        uint8 hpStart;
        uint8 trapDamage;
        euint16 route;
        /// The layout that defended (rivals only): readable by the defender, never by the raider.
        euint16 layout;
        euint8[6] hpAfter;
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
    event Rigged(address indexed player, uint8 slot, bool feeCharged);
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
        uint256 amount = (uint256(productionPerHour(p.levels[3])) * m) / 60;
        return amount > type(uint32).max ? type(uint32).max : uint32(amount);
    }

    function _accrue(address who) private {
        Player storage p = _players[who];
        uint32 amount = pendingProduction(who);
        if (amount == 0) return;
        uint64 m = (uint64(amount) * 60) / productionPerHour(p.levels[3]);
        p.accruedAt += m * secondsPerMinute;
        // Pantry never exceeds its cap (also what makes `cap - store` safe below).
        p.store = FHE.min(FHE.add(p.store, amount), storeCap(p.levels[2]));
        _own(p.store, who);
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
        _accrue(who);
        _syncEnergy(who);
    }

    // ---------------------------------------------------------------------------------------------
    // ACL helpers
    // ---------------------------------------------------------------------------------------------

    function _own(euint32 v, address owner) private {
        FHE.allowThis(v);
        FHE.allow(v, owner);
    }

    function _own16(euint16 v, address owner) private {
        FHE.allowThis(v);
        FHE.allow(v, owner);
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
        // Unsealed slots defend with a random layout ("auto-fill"); the owner may read their own deck.
        for (uint8 i = 0; i < MAX_DECK; i++) {
            p.deck[i] = FHE.randEuint16();
            _own16(p.deck[i], msg.sender);
        }
        _playerList.push(msg.sender);
        emit Registered(msg.sender, name);
    }

    function deckSize(address who) public view returns (uint8) {
        return BASE_DECK + _players[who].levels[4];
    }

    /// Seal `layout` (7 lanes, fork j at bits 2j..2j+1, gate at 12-13) into `slot`. Free on an empty slot or
    /// while the shutters are down; otherwise the re-rig fee is taken from the pantry, clamped to what is
    /// there (an encrypted balance can't make the transaction revert).
    function rig(uint8 slot, externalEuint16 encLayout, bytes calldata inputProof) external onlyRegistered {
        Player storage p = _players[msg.sender];
        if (slot >= deckSize(msg.sender)) revert BadSlot();
        _accrue(msg.sender);
        bool fee = p.saved[slot] && block.timestamp >= p.shieldUntil;
        if (fee) {
            p.store = FHE.sub(p.store, FHE.min(p.store, RERIG_FEE));
            _own(p.store, msg.sender);
        }
        // A fresh handle on every re-rig, so old ACL grants never cover the new layout.
        p.deck[slot] = FHE.fromExternal(encLayout, inputProof);
        _own16(p.deck[slot], msg.sender);
        p.saved[slot] = true;
        emit Rigged(msg.sender, slot, fee);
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
            euint32 room = FHE.sub(storeCap(p.levels[2]), p.store);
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

    /// Draw today's three camps (random layouts and stores). Anyone may call it once per day.
    function refreshCamps() public {
        uint64 day = currentDay();
        Camp[3] storage camps = _camps[day];
        if (camps[0].exists) return;
        for (uint8 i = 0; i < CAMPS_PER_DAY; i++) {
            Camp storage c = camps[i];
            c.exists = true;
            c.trapLevel = i == 2 ? 1 : 0;
            c.layout = FHE.randEuint16();
            // Pantry 250..761, vault 150..661 (power-of-two random bound, then an offset).
            c.store = FHE.add(FHE.randEuint32(512), uint32(250));
            c.vault = FHE.add(FHE.randEuint32(512), uint32(150));
            FHE.allowThis(c.layout);
            FHE.allowThis(c.store);
            FHE.allowThis(c.vault);
        }
        emit CampsRefreshed(day);
    }

    // ---------------------------------------------------------------------------------------------
    // Raids
    // ---------------------------------------------------------------------------------------------

    struct Outcome {
        euint8[6] hpAfter;
        euint32 slice;
        euint32 storeLoot;
        euint32 vaultLoot;
        ebool vaulted;
        euint8 stars;
    }

    /// The raid on ciphertext (concept.md "Contract sketch"): fixed loop, no branching on secrets.
    function _resolve(euint16 route, euint16 layout, uint8 hpStart, uint8 dmg, euint32 store, euint32 vault)
        private
        returns (Outcome memory o)
    {
        // A fork's two bits are 00 in `diff` exactly where the route walked into the trap.
        euint16 diff = FHE.xor(route, layout);
        euint8 zero8 = FHE.asEuint8(0);
        euint32 zero32 = FHE.asEuint32(0);
        euint8 hp = FHE.asEuint8(hpStart);
        o.slice = FHE.shr(store, uint8(3)); // 1/8 of the pantry per fork survived
        euint32 loot = zero32;
        for (uint8 j = 0; j < FORKS; j++) {
            ebool hit = FHE.eq(FHE.and(diff, uint16(3) << (2 * j)), uint16(0));
            // Saturating damage: hp - min(hp, dmg) when trapped.
            hp = FHE.sub(hp, FHE.select(hit, FHE.min(hp, dmg), zero8));
            o.hpAfter[j] = hp;
            loot = FHE.add(loot, FHE.select(FHE.gt(hp, uint8(0)), o.slice, zero32));
        }
        ebool alive = FHE.gt(hp, uint8(0));
        o.vaulted = FHE.and(alive, FHE.eq(FHE.and(diff, uint16(3) << 12), uint16(0)));
        o.storeLoot = loot;
        o.vaultLoot = FHE.select(o.vaulted, FHE.shr(vault, uint8(1)), zero32);
        // Stars: vault = 3; all six forks = 2; at least three forks = 1 (hpAfter is non-increasing).
        ebool alive3 = FHE.gt(o.hpAfter[2], uint8(0));
        o.stars = FHE.select(
            o.vaulted,
            FHE.asEuint8(3),
            FHE.select(alive, FHE.asEuint8(2), FHE.select(alive3, FHE.asEuint8(1), zero8))
        );
    }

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
        euint32 room = FHE.sub(storeCap(r.levels[2]), r.store);
        euint32 toStore = FHE.min(total, room);
        r.store = FHE.add(r.store, toStore);
        r.vault = FHE.add(r.vault, FHE.sub(total, toStore));
        _own(r.store, raider);
        _own(r.vault, raider);
    }

    function _record(
        Outcome memory o,
        euint16 route,
        address defender,
        bool camp,
        uint64 campDay,
        uint8 campIndex,
        uint8 slot,
        bool autoFilled,
        uint8 hpStart,
        uint8 dmg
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
        r.hpStart = hpStart;
        r.trapDamage = dmg;
        r.route = route;
        r.storeSlice = o.slice;
        r.storeLoot = o.storeLoot;
        r.vaultLoot = o.vaultLoot;
        r.vaulted = o.vaulted;
        r.stars = o.stars;
        // The replay data: raider and defender only. The route is the raider's own input; the defender
        // learns it after the raid (concept.md).
        address[2] memory who = [msg.sender, defender];
        for (uint8 k = 0; k < 2; k++) {
            address a = who[k];
            if (a == address(0)) continue;
            FHE.allow(route, a);
            FHE.allow(o.slice, a);
            FHE.allow(o.storeLoot, a);
            FHE.allow(o.vaultLoot, a);
            FHE.allow(o.vaulted, a);
            FHE.allow(o.stars, a);
        }
        // User decryption needs the contract on the ACL too, not only the user.
        FHE.allowThis(route);
        FHE.allowThis(o.slice);
        FHE.allowThis(o.storeLoot);
        FHE.allowThis(o.vaultLoot);
        FHE.allowThis(o.vaulted);
        FHE.allowThis(o.stars);
        for (uint8 j = 0; j < FORKS; j++) {
            r.hpAfter[j] = o.hpAfter[j];
            FHE.allowThis(o.hpAfter[j]);
            FHE.allow(o.hpAfter[j], msg.sender);
            if (defender != address(0)) FHE.allow(o.hpAfter[j], defender);
        }
        // Stars are public: they feed the trophy ledger via `settle`.
        FHE.makePubliclyDecryptable(o.stars);
        emit Raided(raidId, msg.sender, defender, camp, campDay, campIndex, slot, autoFilled);
    }

    /// Raid a rival burrow with an encrypted route (7 lanes packed like a layout). One transaction.
    function raid(address target, externalEuint16 encRoute, bytes calldata inputProof)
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

        Player storage me = _players[msg.sender];
        uint8 slot = d.next;
        bool autoFilled = !d.saved[slot];
        d.next = uint8((uint16(d.next) + 1) % deckSize(target));
        uint8 hpStart = squadHp(me.levels[1]);
        uint8 dmg = trapDamage(d.levels[0]);
        euint16 route = FHE.fromExternal(encRoute, inputProof);
        euint16 layout = d.deck[slot];
        Outcome memory o = _resolve(route, layout, hpStart, dmg, d.store, d.vault);

        d.store = FHE.sub(d.store, o.storeLoot);
        d.vault = FHE.sub(d.vault, o.vaultLoot);
        _own(d.store, target);
        _own(d.vault, target);
        _credit(msg.sender, FHE.add(o.storeLoot, o.vaultLoot));
        // Shutters go down on the defender: free re-rig and no raids for SHIELD_MIN.
        d.shieldUntil = uint64(block.timestamp) + uint64(SHIELD_MIN) * secondsPerMinute;
        raidId = _record(o, route, target, false, 0, 0, slot, autoFilled, hpStart, dmg);
        // The defender's report replays against the layout that defended (it may be re-rigged later).
        _raids[raidId].layout = layout;
        FHE.allow(layout, target);
    }

    /// Raid one of today's bandit camps.
    function raidCamp(uint8 campIndex, externalEuint16 encRoute, bytes calldata inputProof)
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

        uint8 hpStart = squadHp(_players[msg.sender].levels[1]);
        uint8 dmg = trapDamage(c.trapLevel);
        euint16 route = FHE.fromExternal(encRoute, inputProof);
        Outcome memory o = _resolve(route, c.layout, hpStart, dmg, c.store, c.vault);
        c.store = FHE.sub(c.store, o.storeLoot);
        c.vault = FHE.sub(c.vault, o.vaultLoot);
        FHE.allowThis(c.store);
        FHE.allowThis(c.vault);
        _credit(msg.sender, FHE.add(o.storeLoot, o.vaultLoot));
        raidId = _record(o, route, address(0), true, day, campIndex, 0, false, hpStart, dmg);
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
        uint8[5] levels;
        euint32 store;
        euint32 vault;
        uint32 pendingProduction;
        uint8 energy;
        uint64 energyNextAt;
        uint32 trophies;
        uint64 shieldUntil;
        euint16[4] deck;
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
        v.deck = p.deck;
        v.saved = p.saved;
        v.deckSize = deckSize(who);
        v.next = p.next;
        v.builderState = p.builder.state;
        v.builderKey = p.builder.key;
        v.builderStart = p.builder.start;
        v.builderDone = p.builder.done;
        v.builderPaid = p.builder.paid;
        // A finished build that nobody poked yet still reads as building until `done`; the UI uses `done`.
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
        uint8 trapLevel;
        bool clearedByCaller;
        euint32 store;
    }

    /// Today's camps; `store` is a sealed handle (nobody can read it) shown as the camp's "gold".
    function getCamps(address viewer) external view returns (uint64 day, CampView[3] memory out) {
        day = currentDay();
        for (uint8 i = 0; i < CAMPS_PER_DAY; i++) {
            Camp storage c = _camps[day][i];
            out[i] = CampView(c.exists, c.trapLevel, _campCleared[day][viewer][i], c.store);
        }
    }

    function raidCount() external view returns (uint256) {
        return _raids.length;
    }

    function getRaid(uint256 raidId) external view returns (Raid memory) {
        if (raidId >= _raids.length) revert UnknownRaid();
        return _raids[raidId];
    }
}
