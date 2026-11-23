'use client';
// /raid (SPEC §6) as a game flow (docs/ui-revision.md): stage select (target slabs) → route mode
// (the sealed board fills the screen, HUD floats around it) → a cinematic sealing band while
// raid() runs → a letterboxed replay with only the transport bar → a victory / defeat splash.
// Wide screens pin everything to the viewport; phones and narrow windows keep a scrolling column
// (portrait "dig down", SPEC §8.2) with a sticky command deck.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { CREW_HP, packRoute, PIECE_DAMAGE } from '@squeakeasy/rules/v2';
import { hashSeed } from '@/art/rng';
import { resultTrack, useMusic } from '@/audio/music';
import { css } from '@/art/tokens';
import { getClient } from '@/client';
import { PLAIN_CREW, type IntelDot, type RaidStage, type TargetSummary } from '@/client/GameClient';
import { fakeHandle, shortHandle } from '@/client/handles';
import type { ReplayController } from '@/replay/ReplayController';
import { completeRoute, EMPTY_PICKS, intelPlacements, intelWords, pickedCount, pickLane, randomRoute, type RoutePicks } from '@/scene/routePicks';
import { selectReducedMotion, useGame, useGameReady } from '@/store/useGame';
import { focusLost, useRescueFocus } from '@/ui/common/useRescueFocus';
import { ArrowBackIcon, PadlockIcon, PlayIcon } from '@/ui/icons';
import { HudButton, HudPanel, HudTile, InfoTip, LoadingMice, ScreenFrame, shake } from '@/ui/kit';
import { ReplayControls } from '@/ui/replay/ReplayControls';
import { ReplayLog } from '@/ui/replay/ReplayLog';
import { ResultCard } from '@/ui/replay/ResultCard';
import { RaidBackdrop, SealingVeil } from './RaidBackdrop';
import type { RaidReplaySource } from './RaidScene';
import RaidSceneLazy from './RaidSceneLazy';
import { StageStepper } from './StageStepper';
import { TargetList } from './TargetList';
import { plural, survivableHits, targetAction } from './raidCopy';
import styles from './raid.module.css';

type View =
  | { kind: 'list' }
  | { kind: 'route'; target: TargetSummary }
  | { kind: 'running'; target: TargetSummary; stage: RaidStage | null }
  | { kind: 'replay'; target: TargetSummary; source: RaidReplaySource };

/** How long the finished stepper stays up before the replay starts (ms). */
const STEPS_DONE_HOLD = 450;
/** Matches the "wide" block in raid.module.css: everything pinned to the viewport. */
const WIDE_MQ = '(min-width: 1100px) and (min-height: 600px)';
const COLS = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'Door'] as const;

function IntelDotIcon({ kind }: { kind: 'bang' | 'cross' | 'check' }): ReactElement {
  const ink = css('outline');
  const paper = css('uiPaper');
  return (
    <svg className={styles.legendDot} viewBox="0 0 24 24" aria-hidden focusable={false}>
      <circle cx="12" cy="12" r="10" fill={kind === 'check' ? css('cipher') : css('trapRed')} stroke={ink} strokeWidth="2.5" />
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
  const [intel, setIntel] = useState<IntelDot[]>([]);
  const [intelIds, setIntelIds] = useState<ReadonlySet<string>>(new Set());
  const [ctl, setCtl] = useState<ReplayController | null>(null);
  const [finished, setFinished] = useState(false);
  /** Real ciphertexts are randomised: a fresh nonce per raid keeps the fake handle from naming the route. */
  const [nonce, setNonce] = useState(0);
  const mounted = useRef(true);
  const resultRef = useRef<HTMLDivElement>(null);
  const titleRef = useFrameHeading(view.kind === 'list' ? 'raid-targets-title' : 'raid-title');
  // The target card's button leaves with the list: land on "Raiding …" (the board is the next tab stop).
  useRescueFocus(titleRef, view.kind === 'route');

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
    window.scrollTo(0, 0);
    // "Find another target" / "Back" leave with this view: land on "Pick a target".
    requestAnimationFrame(() => {
      if (focusLost()) document.getElementById('raid-targets-title')?.focus({ preventScroll: true });
    });
  }, []);

  const startRaid = useCallback(async (t: TargetSummary) => {
    const s = useGame.getState().state;
    if (!s || targetAction(t, s.energy, s.now).disabled) return;
    setPicks(EMPTY_PICKS);
    setIntel([]);
    setCtl(null);
    setFinished(false);
    setNonce(Math.floor(Math.random() * 2 ** 32));
    setView({ kind: 'route', target: t });
    window.scrollTo(0, 0);
    const dots = await getClient().getIntel(t.id);
    if (mounted.current) setIntel(dots);
    await useGame.getState().setPhase('raid');
  }, []);

  const target = view.kind === 'list' ? null : view.target;
  const route = completeRoute(picks);

  const launch = useCallback(async () => {
    if (view.kind !== 'route' || !route) return;
    const t = view.target;
    shake(undefined, 5);
    setView({ kind: 'running', target: t, stage: null });
    try {
      // P4 foundation: a plain crew until the crew picker lands.
      const result = await useGame.getState().raid(t.id, route, PLAIN_CREW, (stage) => {
        if (!mounted.current) return;
        setView((v) => (v.kind === 'running' && v.target.id === t.id ? { ...v, stage } : v));
      });
      if (!mounted.current) return;
      setView((v) => (v.kind === 'running' ? { ...v, stage: 'done' } : v));
      await new Promise((r) => setTimeout(r, STEPS_DONE_HOLD));
      if (!mounted.current) return;
      setView({ kind: 'replay', target: t, source: { result, targetId: t.id, targetName: t.name } });
      await useGame.getState().setPhase('replay');
    } catch (err) {
      if (!mounted.current) return;
      useGame.getState().say(err instanceof Error ? err.message : 'The raid did not go through', 'bad');
      toList();
    }
  }, [view, route, toList]);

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

  const describe = useCallback(
    (col: number, lane: number) => {
      const words: string[] = [];
      if (picks[col] === lane) words.push('your pick');
      const i = intelAt.get(`${col}:${lane}`);
      if (i) words.push(i);
      return words.length ? words.join(', ') : null;
    },
    [picks, intelAt],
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
      <TargetList state={state} targets={targets} intel={intelIds} busy={busy} onRaid={(t) => void startRaid(t)} />,
    );
  }

  const hp = CREW_HP;
  const dmg = PIECE_DAMAGE;
  const hits = survivableHits(hp, dmg);
  const camp = target.kind === 'camp';
  const sceneMode = view.kind === 'replay' ? 'replay' : view.kind === 'running' ? 'running' : 'route';
  const routeHandle = route ? shortHandle(fakeHandle(`${packRoute(route, PLAIN_CREW)}#${nonce}`, 'route')) : null;
  const isRoute = view.kind === 'route';

  return frame(
    `Raiding ${target.name}`,
    camp ? 'Bandit camp · new every day' : 'Rival burrow',
    <section
      className={styles.flow}
      aria-labelledby="raid-title"
      data-testid="raid-flow"
      data-view={view.kind}
      data-finished={finished ? '' : undefined}
      data-kind={camp ? 'camp' : 'rival'}
    >
      {/* Briefing + intel + the sealed route (route mode). A plain column: an <aside> here would be
          a complementary landmark nested in this section. */}
      {isRoute && (
        <div className={styles.side}>
          <div className={styles.brief2}>
            <p className={styles.briefSub}>
              {camp ? 'Contract-run bandit camp' : 'Rival burrow, owner offline'} · traps hit for {dmg} · your crew has {hp} HP, so it survives{' '}
              {plural(hits, 'hit')}
            </p>
            <p className={styles.lede}>
              Pick one lane per fork, then a back door. Every fork hides one trap, and one back door hides the vault. You can&apos;t see any of it.
            </p>
          </div>
          <HudPanel title="Your intel" titleAs="h2" accent={camp ? 'ops' : 'glow'} enter={1} className={styles.intelPanel}>
            {intel.length > 0 ? (
              <>
                <ul className={styles.legend}>
                  <li>
                    <IntelDotIcon kind="bang" /> trapped last time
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
            <HudButton variant="paper" icon={<ArrowBackIcon />} sound="back" onClick={toList}>
              Back
            </HudButton>
            <HudButton variant="ops" icon={<DiceIcon />} onClick={() => setPicks(randomRoute())}>
              Random route
            </HudButton>
            <p className={styles.deckLede}>
              Pick one lane per fork, then a back door. Every fork hides one trap, and one back door hides the vault. You can&apos;t see any of it.
            </p>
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
                    <span className="sr-only">· </span>1 energy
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
