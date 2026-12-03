'use client';
// /raid (SPEC §6) as a game flow (docs/ui-revision.md): stage select (target slabs) → the crew step
// (three mice and their elements beside the target's public manifest, PIVOT §2.4) → route mode
// (the sealed board fills the screen, HUD floats around it) → a cinematic sealing band while
// raid() runs → a letterboxed replay with only the transport bar → a victory / defeat splash.
// Wide screens pin everything to the viewport; phones and narrow windows keep a scrolling column
// (portrait "dig down", SPEC §8.2) with a sticky command deck.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { budgetOf, CREW_HP, GUARD_DAMAGE, packRoute, PIECE_DAMAGE, pieceCount, type Crew, type SniffQuestion } from '@squeakeasy/rules/v2';
import { ELEMENT_LABEL } from '@/art/v2/contracts';
import { hashSeed } from '@/art/rng';
import { resultTrack, useMusic } from '@/audio/music';
import { sfx } from '@/audio/sfx';
import { css } from '@/art/tokens';
import { getClient } from '@/client';
import { PLAIN_CREW, type IntelDot, type RaidStage, type RevengeEntry, type SniffRecord, type TargetSummary } from '@/client/GameClient';
import { fakeHandle, shortHandle } from '@/client/handles';
import type { ReplayController } from '@/replay/ReplayController';
import { completeRoute, EMPTY_PICKS, intelPlacements, intelWords, pickedCount, pickLane, randomRoute, type RoutePicks } from '@/scene/routePicks';
import { hintWords, sniffHints } from '@/scene/sniffHints';
import { selectReducedMotion, useGame, useGameReady } from '@/store/useGame';
import { focusLost } from '@/ui/common/useRescueFocus';
import { ArrowBackIcon, PadlockIcon, PlayIcon } from '@/ui/icons';
import { HudButton, HudPanel, HudTile, InfoTip, LoadingMice, ScreenFrame, shake } from '@/ui/kit';
import { ReplayControls } from '@/ui/replay/ReplayControls';
import { ReplayLog } from '@/ui/replay/ReplayLog';
import { ResultCard } from '@/ui/replay/ResultCard';
import { ElementIcon, ManifestRow } from '@/ui/v2';
import { CrewPicker } from './CrewPicker';
import { crewSpoken, fitCrew } from './crewCopy';
import { RaidBackdrop, SealingVeil } from './RaidBackdrop';
import { findRevenge, launchCost, revengeParam } from './revengeFlow';
import { SniffPanel } from './SniffPanel';
import { sniffClosedReason } from './sniffCopy';
import type { RaidReplaySource } from './RaidScene';
import RaidSceneLazy from './RaidSceneLazy';
import { StageStepper } from './StageStepper';
import { TargetList } from './TargetList';
import { manifestLine, plural, targetAction } from './raidCopy';
import styles from './raid.module.css';

type View =
  | { kind: 'list' }
  | { kind: 'crew'; target: TargetSummary }
  | { kind: 'route'; target: TargetSummary }
  | { kind: 'running'; target: TargetSummary; stage: RaidStage | null }
  | { kind: 'replay'; target: TargetSummary; source: RaidReplaySource };

/** How long the finished stepper stays up before the replay starts (ms). */
const STEPS_DONE_HOLD = 450;
/** Matches the "wide" block in raid.module.css: everything pinned to the viewport. */
const WIDE_MQ = '(min-width: 1100px) and (min-height: 600px)';
const COLS = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'Door'] as const;

/** The board's intel dots as legend icons (same fills and glyphs as `intelLook` in routeBoard). */
function IntelDotIcon({ kind }: { kind: 'bang' | 'cross' | 'check' | 'shield' }): ReactElement {
  const ink = css('outline');
  const paper = css('uiPaper');
  const fill = kind === 'check' ? css('cipher') : kind === 'shield' ? css('good') : css('trapRed');
  return (
    <svg className={styles.legendDot} viewBox="0 0 24 24" aria-hidden focusable={false}>
      <circle cx="12" cy="12" r="10" fill={fill} stroke={ink} strokeWidth="2.5" />
      {kind === 'shield' && <path d="M12 5.6l5 2v4.6c0 3-2.2 5-5 6.2-2.8-1.2-5-3.2-5-6.2V7.6Z" fill={paper} stroke={ink} strokeWidth="1.8" strokeLinejoin="round" />}
      {kind === 'bang' && (
        <>
          <rect x="10.4" y="5.5" width="3.2" height="8" rx="1.6" fill={paper} />
          <circle cx="12" cy="17" r="1.9" fill={paper} />
        </>
      )}
      {kind === 'cross' && <path d="M8 8l8 8M16 8l-8 8" fill="none" stroke={paper} strokeWidth="3" strokeLinecap="round" />}
      {kind === 'check' && <path d="M7.5 12.3l3 3.2 6-6.5" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

function DiceIcon(): ReactElement {
  const ink = css('outline');
  return (
    <svg width={24} height={24} viewBox="0 0 32 32" aria-hidden focusable={false}>
      <rect x="4" y="4" width="24" height="24" rx="6" fill={css('uiPaper')} stroke={ink} strokeWidth="2.5" />
      <circle cx="11" cy="11" r="2.4" fill={ink} />
      <circle cx="21" cy="21" r="2.4" fill={ink} />
      <circle cx="16" cy="16" r="2.4" fill={ink} />
    </svg>
  );
}

/** Big chevrons behind the Launch tile label. */
function LaunchArt(): ReactElement {
  return (
    <svg viewBox="0 0 120 80" aria-hidden focusable={false}>
      <path d="M8 8l28 32-28 32h22l28-32L30 8Z M50 8l28 32-28 32h22l28-32L72 8Z" fill="currentColor" />
    </svg>
  );
}

/**
 * ScreenFrame renders the page <h1> in its title plate. Give it the id and tabindex the flow focuses
 * ("Pick a target" / "Raiding …"), and hand back a ref to it. (Kit gap: TopBar takes no heading props.)
 */
function useFrameHeading(id: string) {
  const ref = useRef<HTMLHeadingElement | null>(null);
  useLayoutEffect(() => {
    const h = document.querySelector<HTMLHeadingElement>('[data-testid="raid-frame"] h1');
    if (!h) return;
    if (h.id !== id) h.id = id;
    // (`tabIndex` reads -1 on a plain heading even without the attribute: check the attribute.)
    if (h.getAttribute('tabindex') !== '-1') h.setAttribute('tabindex', '-1');
    ref.current = h;
  });
  return ref;
}

/** "3/7" pick meter: one pip per column, the door last. */
function PickMeter({ picks }: { picks: RoutePicks }): ReactElement {
  const n = pickedCount(picks);
  return (
    <div className={styles.meter} data-full={n === 7 ? '' : undefined}>
      <span className={styles.meterNum} aria-hidden>
        <b key={n}>{n}</b>
        <span>/7</span>
      </span>
      <span className={styles.meterSide}>
        <span className={styles.meterPips} aria-hidden>
          {COLS.map((c, i) => (
            <span key={c} className={styles.meterPip} data-on={picks[i] != null ? '' : undefined} data-door={i === 6 ? '' : undefined}>
              {c}
            </span>
          ))}
        </span>
        <span className={styles.count} aria-live="polite">
          {n} of 7 picked
        </span>
      </span>
    </div>
  );
}

/** The route's rules line (briefing on narrow screens, the deck on wide ones). */
const ROUTE_LEDE =
  "Pick one lane per fork, then a back door. A fork may hold a trap, a guard or nothing at all, and one back door hides the vault. You can't see any of it.";

/** The chosen crew as three little medals (route briefing). */
function CrewLine({ crew }: { crew: Crew }): ReactElement {
  return (
    <p className={styles.crewLine} data-testid="route-crew">
      <span className={styles.crewLineCap}>Crew</span>
      <span className="sr-only">{crewSpoken(crew)}</span>
      {crew.map((e, i) => (
        <span key={i} className={styles.crewMedal} aria-hidden title={`Mouse ${i + 1}: ${ELEMENT_LABEL[e]}`}>
          <ElementIcon element={e} size={20} />
          {ELEMENT_LABEL[e]}
        </span>
      ))}
    </p>
  );
}

function RouteSent({ handle }: { handle: string | null }): ReactElement {
  return (
    <HudPanel title="Sealed orders" titleAs="h2" accent="cipher" enter={2} className={styles.sentPanel}>
      {handle ? (
        <p className={styles.small}>
          Your route is sealed before the crew sets off. Only you and the defender get to see it afterward.
          <InfoTip label="Your route on chain">
            The route is encrypted on your device. The chain only ever sees this handle:{' '}
            <span key={handle} className={styles.handle} data-testid="route-handle">
              <PadlockIcon size={16} />
              <code>{handle}</code>
            </span>
          </InfoTip>
        </p>
      ) : (
        <p className={styles.small}>Pick all 7 lanes first.</p>
      )}
    </HudPanel>
  );
}

export default function RaidPage(): ReactElement {
  const ready = useGameReady();
  const state = useGame((s) => s.state);
  const targets = useGame((s) => s.targets);
  const busy = useGame((s) => s.busy);
  const latency = useGame((s) => s.latency);
  const reducedMotion = useGame(selectReducedMotion);

  const [view, setView] = useState<View>({ kind: 'list' });
  const [picks, setPicks] = useState<RoutePicks>(EMPTY_PICKS);
  /** The crew in lead order. Starts plain; kept between raids on this page (refit to the unlocks). */
  const [crew, setCrew] = useState<Crew>(PLAIN_CREW);
  const [intel, setIntel] = useState<IntelDot[]>([]);
  /** The player's own sniff answers on this target's current seal (hints on the board). */
  const [sniffs, setSniffs] = useState<SniffRecord[]>([]);
  /** The revenge token this raid uses (PIVOT §2.6), or null for a normal raid. */
  const [revenge, setRevenge] = useState<RevengeEntry | null>(null);
  const [intelIds, setIntelIds] = useState<ReadonlySet<string>>(new Set());
  const [ctl, setCtl] = useState<ReplayController | null>(null);
  const [finished, setFinished] = useState(false);
  /** Real ciphertexts are randomised: a fresh nonce per raid keeps the fake handle from naming the route. */
  const [nonce, setNonce] = useState(0);
  const mounted = useRef(true);
  const resultRef = useRef<HTMLDivElement>(null);
  const titleRef = useFrameHeading(view.kind === 'list' ? 'raid-targets-title' : 'raid-title');
  // The target card's button leaves with the list, "Pick a route" with the crew step, Back with the
  // route: land on "Raiding …" (keyed on the view, so crew → route rescues too).
  useEffect(() => {
    if (view.kind !== 'crew' && view.kind !== 'route') return;
    const raf = requestAnimationFrame(() => {
      if (focusLost()) titleRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [view.kind, titleRef]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Leaving mid-replay: the HUD shows the settled numbers again.
      useGame.getState().releaseHud();
    };
  }, []);

  // Which targets we hold intel on (list view).
  useEffect(() => {
    if (!ready || view.kind !== 'list') return;
    let live = true;
    const c = getClient();
    void Promise.all(targets.map(async (t) => [t.id, (await c.getIntel(t.id)).length > 0] as const)).then((rows) => {
      if (live) setIntelIds(new Set(rows.filter(([, has]) => has).map(([id]) => id)));
    });
    return () => {
      live = false;
    };
  }, [ready, targets, view.kind]);

  const toList = useCallback(() => {
    useGame.getState().releaseHud();
    setView({ kind: 'list' });
    setCtl(null);
    setFinished(false);
    setPicks(EMPTY_PICKS);
    setIntel([]);
    setSniffs([]);
    setRevenge(null);
    window.scrollTo(0, 0);
    // "Find another target" / "Back" leave with this view: land on "Pick a target".
    requestAnimationFrame(() => {
      if (focusLost()) document.getElementById('raid-targets-title')?.focus({ preventScroll: true });
    });
  }, []);

  /** Open the crew step on a target; with a revenge token, energy and shutters don't apply. */
  const startRaid = useCallback(async (t: TargetSummary, token: RevengeEntry | null = null) => {
    const s = useGame.getState().state;
    if (!s || (!token && targetAction(t, s.energy, s.now).disabled)) return;
    setPicks(EMPTY_PICKS);
    setIntel([]);
    setSniffs([]);
    setRevenge(token);
    setCtl(null);
    setFinished(false);
    setCrew((c) => fitCrew(c, s.crewElements));
    setNonce(Math.floor(Math.random() * 2 ** 32));
    setView({ kind: 'crew', target: t });
    window.scrollTo(0, 0);
    const c = getClient();
    const [dots, asked] = await Promise.all([c.getIntel(t.id), c.getSniffs(t.id)]);
    if (mounted.current) {
      setIntel(dots);
      setSniffs(asked);
    }
    await useGame.getState().setPhase('raid');
  }, []);

  // `/raid?revenge=<raidId>` (from the defense report): straight into the crew step on that rival.
  const revengeHandled = useRef(false);
  useEffect(() => {
    if (!ready || !state || revengeHandled.current) return;
    revengeHandled.current = true;
    const id = revengeParam(window.location.search);
    if (!id) return;
    window.history.replaceState(window.history.state, '', window.location.pathname);
    const r = findRevenge(id, state.revenge, targets);
    if (!r.ok) {
      useGame.getState().say(r.problem, 'bad');
      return;
    }
    void startRaid(r.target, r.entry);
  }, [ready, state, targets, startRaid]);

  /** Ask the target's sealed layout one question; the answer joins the board hints. */
  const ask = useCallback(async (targetId: string, q: SniffQuestion): Promise<SniffRecord> => {
    const r = await useGame.getState().sniff(targetId, q);
    sfx.play('sniff');
    const record: SniffRecord = { question: r.question, answer: r.answer, at: r.at };
    if (mounted.current) setSniffs((list) => [...list, record]);
    return record;
  }, []);

  /** Crew step → route (and Back from the route to the crew; the picks stay). */
  const toStep = useCallback((kind: 'crew' | 'route') => {
    setView((v) => (v.kind === 'crew' || v.kind === 'route' ? { kind, target: v.target } : v));
    window.scrollTo(0, 0);
  }, []);

  const target = view.kind === 'list' ? null : view.target;
  const route = completeRoute(picks);

  const launch = useCallback(async () => {
    if (view.kind !== 'route' || !route) return;
    const t = view.target;
    shake(undefined, 5);
    setView({ kind: 'running', target: t, stage: null });
    try {
      const onStage = (stage: RaidStage) => {
        if (!mounted.current) return;
        setView((v) => (v.kind === 'running' && v.target.id === t.id ? { ...v, stage } : v));
      };
      const g = useGame.getState();
      const result = revenge ? await g.revenge(revenge.raidId, route, crew, onStage) : await g.raid(t.id, route, crew, onStage);
      if (!mounted.current) return;
      setView((v) => (v.kind === 'running' ? { ...v, stage: 'done' } : v));
      await new Promise((r) => setTimeout(r, STEPS_DONE_HOLD));
      if (!mounted.current) return;
      setView({ kind: 'replay', target: t, source: { result, targetId: t.id, targetName: t.name, manifest: t.manifest } });
      await useGame.getState().setPhase('replay');
    } catch (err) {
      if (!mounted.current) return;
      useGame.getState().say(err instanceof Error ? err.message : 'The raid did not go through', 'bad');
      toList();
    }
  }, [view, route, crew, revenge, toList]);

  // The replay finished: show the result (once per raid) and move the loop on.
  useEffect(() => {
    if (!ctl) return;
    const finish = () => {
      useGame.getState().releaseHud();
      setFinished((was) => {
        if (!was) void useGame.getState().setPhase('loot');
        return true;
      });
    };
    if (ctl.done) finish();
    return ctl.on('complete', finish);
  }, [ctl]);

  // Restart from the result: back into the cinema.
  useEffect(() => {
    if (!ctl) return;
    return ctl.on('change', () => {
      if (!ctl.done && ctl.playing) setFinished(false);
    });
  }, [ctl]);

  useEffect(() => {
    if (!finished) return;
    const el = resultRef.current;
    if (!el || window.matchMedia(WIDE_MQ).matches) return;
    const r = el.getBoundingClientRect();
    if (r.bottom > window.innerHeight || r.top < 0) el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest' });
  }, [finished, reducedMotion]);

  // Narrow screens: route picking ends far down the burrow. Bring the replay box into view.
  useEffect(() => {
    if (view.kind !== 'replay') return;
    if (window.matchMedia(WIDE_MQ).matches) return;
    const raf = requestAnimationFrame(() => {
      document.querySelector('[data-testid="raid-stage"]')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(raf);
  }, [view.kind, reducedMotion]);

  const intelAt = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of intelPlacements(intel)) m.set(`${p.col}:${p.lane}`, intelWords(p.kind));
    return m;
  }, [intel]);
  const hints = useMemo(() => sniffHints(sniffs), [sniffs]);

  const describe = useCallback(
    (col: number, lane: number) => {
      const words: string[] = [];
      if (picks[col] === lane) words.push('your pick');
      const i = intelAt.get(`${col}:${lane}`);
      if (i) words.push(i);
      const h = hintWords(hints, col, lane);
      if (h) words.push(h);
      return words.length ? words.join(', ') : null;
    },
    [picks, intelAt, hints],
  );

  const onPick = useCallback((col: number, lane: number) => setPicks((p) => pickLane(p, col, lane)), []);
  const seed = useMemo(() => (target ? hashSeed(`burrow:${target.id}`) % 100_000 : 1), [target]);

  // Casing the joint is the route's base track; the replay chases, the result plays its sting.
  useMusic(view.kind !== 'replay' ? null : finished ? resultTrack(view.source.result.outcome.stars >= 1) : 'chase');

  const cinema = view.kind === 'replay' && !finished;
  const frame = (title: string, kicker: string, children: ReactElement) => (
    <ScreenFrame
      title={title}
      kicker={kicker}
      variant="immersive"
      backdrop={<RaidBackdrop />}
      back={view.kind === 'list' || view.kind === 'replay'}
      className={cinema ? `${styles.frame} ${styles.cinema}` : styles.frame}
      bodyClassName={styles.layer}
      testId="raid-frame"
    >
      {children}
    </ScreenFrame>
  );

  if (!ready || !state) {
    return frame(
      'Pick a target',
      'Raid · stage select',
      <div className={styles.loading}>
        <LoadingMice label="Sniffing out targets" live />
      </div>,
    );
  }

  if (view.kind === 'list' || !target) {
    return frame(
      'Pick a target',
      'Raid · stage select',
      <TargetList
        state={state}
        targets={targets}
        intel={intelIds}
        busy={busy}
        onRaid={(t) => void startRaid(t)}
        onRevenge={(t, entry) => void startRaid(t, entry)}
      />,
    );
  }

  const camp = target.kind === 'camp';
  const kicker = revenge ? 'Revenge raid · free, shutters or not' : camp ? 'Bandit camp · new every day' : 'Rival burrow';
  // The target as the store has it now (sniffs left change after each sniff).
  const live = targets.find((t) => t.id === target.id) ?? target;
  // Camps keep no seal to sniff, and shutters keep every nose out (a revenge raid still walks in).
  const sniffClosed = sniffClosedReason(live, state.now);

  if (view.kind === 'crew') {
    return frame(
      `Raiding ${target.name}`,
      kicker,
      <section
        className={styles.flow}
        aria-labelledby="raid-title"
        data-testid="raid-flow"
        data-view="crew"
        data-kind={camp ? 'camp' : 'rival'}
        data-revenge={revenge ? '' : undefined}
      >
        {revenge ? (
          <p className={styles.revengeNote} data-testid="revenge-note">
            {revenge.rivalName} raided you. This one&apos;s on the house: no energy, and their shutters can&apos;t keep you out.
          </p>
        ) : null}
        <CrewPicker target={target} crew={crew} allowed={state.crewElements} onCrew={setCrew} />
        <div className={styles.crewDeck}>
          <HudButton variant="paper" icon={<ArrowBackIcon />} sound="back" onClick={toList}>
            Back
          </HudButton>
          <p className={styles.crewSummary} aria-live="polite" data-testid="crew-summary">
            Your crew: {crewSpoken(crew)}
          </p>
          <HudButton variant="play" size="lg" icon={<PlayIcon />} onClick={() => toStep('route')}>
            Pick a route
          </HudButton>
        </div>
      </section>,
    );
  }

  const sceneMode = view.kind === 'replay' ? 'replay' : view.kind === 'running' ? 'running' : 'route';
  const routeHandle = route ? shortHandle(fakeHandle(`${packRoute(route, crew)}#${nonce}`, 'route')) : null;
  const isRoute = view.kind === 'route';

  return frame(
    `Raiding ${target.name}`,
    kicker,
    <section
      className={styles.flow}
      aria-labelledby="raid-title"
      data-testid="raid-flow"
      data-view={view.kind}
      data-finished={finished ? '' : undefined}
      data-kind={camp ? 'camp' : 'rival'}
      data-revenge={revenge ? '' : undefined}
    >
      {/* Briefing + intel + the sealed route (route mode). A plain column: an <aside> here would be
          a complementary landmark nested in this section. */}
      {isRoute && (
        // On wide screens this column scrolls on its own: focusable, so the keyboard can scroll it
        // when nothing inside takes focus (a camp, or shutters down: no sniff panel).
        <div className={styles.side} role="group" aria-label="Raid briefing" tabIndex={0}>
          <div className={styles.brief2}>
            <p className={styles.briefSub}>
              {camp ? 'Contract-run bandit camp' : 'Rival burrow, owner offline'} · traps hit for {PIECE_DAMAGE}, guards for {GUARD_DAMAGE}, double when
              they beat the lead mouse · your crew has {CREW_HP} HP
            </p>
            <CrewLine crew={crew} />
            <div className={styles.briefManifest}>
              <ManifestRow manifest={target.manifest} label={`${target.name}'s pieces`} />
              <span className={styles.small}>{manifestLine(pieceCount(target.manifest), budgetOf(target.manifest))}</span>
            </div>
            <p className={styles.lede}>{ROUTE_LEDE}</p>
          </div>
          {sniffClosed ? (
            <p className={styles.sniffClosed} data-testid="sniff-closed">
              {sniffClosed}
            </p>
          ) : (
            <SniffPanel
              target={live}
              whiskers={state.whiskers}
              whiskersMax={state.whiskersMax}
              whiskersNextIn={state.whiskersNextIn}
              answers={sniffs}
              busy={busy}
              onAsk={(q) => ask(target.id, q)}
              className={styles.sniffPanel}
            />
          )}
          <HudPanel title="Your intel" titleAs="h2" accent={camp ? 'ops' : 'glow'} enter={1} className={styles.intelPanel}>
            {intel.length > 0 ? (
              <>
                <ul className={styles.legend}>
                  <li>
                    <IntelDotIcon kind="bang" /> trapped last time
                  </li>
                  <li>
                    <IntelDotIcon kind="shield" /> countered last time: something&apos;s there, your lead beat it
                  </li>
                  <li>
                    <IntelDotIcon kind="check" /> clear last time (at the back door: the vault)
                  </li>
                  <li>
                    <IntelDotIcon kind="cross" /> back door: no vault there
                  </li>
                </ul>
                <p className={styles.small}>
                  Dots mark only lanes you walked. {camp ? 'This camp runs 1 layout' : `This burrow rotates ${plural(target.deckSize, 'layout')}`} and
                  may have re-rigged, so the dots may describe a different layout.
                </p>
              </>
            ) : (
              <p className={styles.small}>None on this target. Each raid teaches you only the lanes you actually walk.</p>
            )}
          </HudPanel>
          <RouteSent handle={routeHandle} />
        </div>
      )}

      <RaidSceneLazy
        seed={seed}
        mode={sceneMode}
        picks={picks}
        intel={intel}
        hints={hints}
        onPick={onPick}
        describe={describe}
        replay={view.kind === 'replay' ? view.source : null}
        reducedMotion={reducedMotion}
        onController={setCtl}
        label={view.kind === 'replay' ? `Replay of your raid on ${target.name}` : `${target.name}'s sealed burrow`}
      />

      {isRoute && (
        <div className={styles.deck}>
          <div className={styles.deckRow}>
            <HudButton variant="paper" icon={<ArrowBackIcon />} sound="back" onClick={() => toStep('crew')}>
              Back
            </HudButton>
            <HudButton variant="ops" icon={<DiceIcon />} onClick={() => setPicks(randomRoute())}>
              Random route
            </HudButton>
            <p className={styles.deckLede}>{ROUTE_LEDE}</p>
            <PickMeter picks={picks} />
          </div>
          <div className={styles.launchWrap} data-ready={route && !busy ? '' : undefined}>
            <HudTile
              className={styles.launch}
              variant="play"
              size="lg"
              label={
                <>
                  Launch raid{' '}
                  <span className={styles.launchSub}>
                    <span className="sr-only">· </span>
                    {launchCost(!!revenge)}
                  </span>
                </>
              }
              icon={<PlayIcon />}
              art={<LaunchArt />}
              disabled={!route || busy}
              onClick={() => void launch()}
              style={{ '--i': 3 } as CSSProperties}
            />
          </div>
        </div>
      )}

      {view.kind === 'running' && (
        <div className={styles.sealing}>
          <SealingVeil />
          <div className={styles.sealingIn}>
            <StageStepper stage={view.stage} latency={latency} />
            <RouteSent handle={routeHandle} />
          </div>
        </div>
      )}

      {view.kind === 'replay' && (
        <>
          <div className={styles.letterTop} aria-hidden>
            <span className={styles.recDot} />
            <span className={styles.letterCap}>Replay</span>
            <span className={styles.letterName}>Raiding {target.name}</span>
          </div>
          <div className={`${styles.deck} ${styles.letterBottom}`}>
            {ctl ? (
              <ReplayControls controller={ctl} className={styles.transport} />
            ) : (
              <div className={styles.waiting}>
                <LoadingMice size={64} label="Rolling the tape" />
              </div>
            )}
          </div>
          {ctl && (
            <div className={styles.feed}>
              <ReplayLog controller={ctl} collapsible />
            </div>
          )}
          {finished && ctl && (
            <div ref={resultRef} className={styles.resultLayer}>
              <ResultCard plan={ctl.plan} breakdown spill={view.source.result.toVault} variant="splash">
                {view.source.result.revenge ? (
                  <p className={styles.revengeDone} data-testid="revenge-done">
                    Revenge served. That grudge is settled.
                  </p>
                ) : null}
                <p className={styles.small}>
                  Everyone can see that you raided and how many stars you got. The rest stays between you and the defender.
                  <InfoTip label="What’s public">
                    Public on chain: who raided whom, when, and the stars. Routes, traps and loot stayed encrypted.
                  </InfoTip>
                </p>
                <div className={styles.resultActions}>
                  <HudButton variant="play" size="lg" icon={<PlayIcon />} onClick={toList}>
                    Find another target
                  </HudButton>
                  <HudButton variant="ops" size="lg" href="/upgrades">
                    Spend on upgrades
                  </HudButton>
                </div>
              </ResultCard>
            </div>
          )}
        </>
      )}
    </section>,
  );
}
