'use client';
// /raid (SPEC §6): target cards → route mode (sealed board, one lane per column, intel dots) →
// stage stepper while raid() runs → replay on the same Pixi scene → result card.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import Link from 'next/link';
import { packColumns, SQUAD_HP } from '@squeakeasy/rules';
import { hashSeed } from '@/art/rng';
import { css } from '@/art/tokens';
import { getClient } from '@/client';
import type { IntelDot, RaidStage, TargetSummary } from '@/client/GameClient';
import { fakeHandle, shortHandle } from '@/client/handles';
import type { ReplayController } from '@/replay/ReplayController';
import { completeRoute, EMPTY_PICKS, intelPlacements, intelWords, pickedCount, pickLane, randomRoute, type RoutePicks } from '@/scene/routePicks';
import { selectReducedMotion, useGame, useGameReady } from '@/store/useGame';
import { focusLost, useRescueFocus } from '@/ui/common/useRescueFocus';
import { PadlockIcon } from '@/ui/icons';
import { ReplayControls } from '@/ui/replay/ReplayControls';
import { ReplayLog } from '@/ui/replay/ReplayLog';
import { ResultCard } from '@/ui/replay/ResultCard';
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
  const titleRef = useRef<HTMLHeadingElement>(null);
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

  const startRaid = useCallback(
    async (t: TargetSummary) => {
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
    },
    [],
  );

  const target = view.kind === 'list' ? null : view.target;
  const route = completeRoute(picks);

  const launch = useCallback(async () => {
    if (view.kind !== 'route' || !route) return;
    const t = view.target;
    setView({ kind: 'running', target: t, stage: null });
    try {
      const result = await useGame.getState().raid(t.id, route, (stage) => {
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

  useEffect(() => {
    if (!finished) return;
    const el = resultRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.bottom > window.innerHeight || r.top < 0) el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest' });
  }, [finished, reducedMotion]);

  // Phones: route picking ends far down the burrow. Bring the stepper, then the replay box, into view.
  useEffect(() => {
    if (view.kind !== 'running' && view.kind !== 'replay') return;
    if (!window.matchMedia('(max-width: 719px)').matches) return;
    const id = view.kind === 'running' ? 'raid-stepper' : 'raid-stage';
    const raf = requestAnimationFrame(() => {
      document.querySelector(`[data-testid="${id}"]`)?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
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

  if (!ready || !state) {
    return (
      <p className={styles.loading} role="status">
        Sniffing out targets…
      </p>
    );
  }

  if (view.kind === 'list' || !target) {
    return <TargetList state={state} targets={targets} intel={intelIds} busy={busy} onRaid={(t) => void startRaid(t)} />;
  }

  const hp = SQUAD_HP[state.levels.hp] ?? SQUAD_HP[0];
  const dmg = target.trapDamage;
  const hits = survivableHits(hp, dmg);
  const camp = target.kind === 'camp';
  const sceneMode = view.kind === 'replay' ? 'replay' : view.kind === 'running' ? 'running' : 'route';
  const routeHandle = route ? shortHandle(fakeHandle(`${packColumns(route)}#${nonce}`, 'route')) : null;
  const n = pickedCount(picks);

  return (
    <section aria-labelledby="raid-title" data-testid="raid-flow" data-view={view.kind}>
      <header className={styles.head}>
        <h1 id="raid-title" className={styles.title} ref={titleRef} tabIndex={-1}>
          Raiding {target.name}
        </h1>
        <p className={styles.sub}>
          {camp ? 'Contract-run bandit camp' : 'Rival burrow, owner offline'} · traps hit for {dmg} · your crew has {hp} HP, so it survives{' '}
          {plural(hits, 'hit')}
        </p>
      </header>

      <div className={styles.cols} data-view={view.kind}>
        <div className={styles.mainCol}>
          <p className={styles.lede}>
            {view.kind === 'route'
              ? "Pick one lane per fork, then a back door. Every fork hides one trap, and one back door hides the vault. You can't see any of it."
              : view.kind === 'running'
                ? 'Your route is on its way, sealed. Nobody can read it, not even us.'
                : "Each fork you reach is revealed to you alone. Lanes you didn't walk stay sealed, even to you."}
          </p>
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

          {view.kind === 'route' && (
            <div className={styles.row}>
              <button type="button" className={styles.btn} onClick={toList}>
                Back
              </button>
              <button type="button" className={styles.btn} onClick={() => setPicks(randomRoute())}>
                Random route
              </button>
              <button type="button" className={`${styles.btn} ${styles.pri}`} disabled={!route || busy} onClick={() => void launch()}>
                Launch raid · 1 energy
              </button>
              <span className={styles.count} aria-live="polite">
                {n} of 7 picked
              </span>
            </div>
          )}
          {view.kind === 'replay' &&
            (ctl ? <ReplayControls controller={ctl} /> : <p className={styles.waiting}>Rolling the tape…</p>)}
        </div>

        {/* A plain column: an <aside> here would be a complementary landmark nested in this section. */}
        <div className={styles.aside}>
          {view.kind === 'route' && (
            <section className={styles.side} aria-labelledby="raid-intel-title">
              <h2 id="raid-intel-title" className={styles.sideTitle}>
                Your intel
              </h2>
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
                    Dots mark only lanes you walked. {camp ? 'This camp runs 1 layout' : `This burrow rotates ${plural(target.deckSize, 'layout')}`}{' '}
                    and may have re-rigged, so the dots may describe a different layout.
                  </p>
                </>
              ) : (
                <p className={styles.small}>None on this target. Each raid teaches you only the lanes you actually walk.</p>
              )}
            </section>
          )}

          {view.kind === 'running' && <StageStepper stage={view.stage} latency={latency} />}

          {(view.kind === 'route' || view.kind === 'running') && (
            <section className={styles.side} aria-labelledby="raid-sent-title">
              <h2 id="raid-sent-title" className={styles.sideTitle}>
                Your route as sent
              </h2>
              <p className={styles.small}>Encrypted on your device before it leaves.</p>
              {routeHandle ? (
                <p className={styles.goldRow}>
                  <span className={styles.handle} data-testid="route-handle">
                    <PadlockIcon size={18} />
                    <code>{routeHandle}</code>
                  </span>
                </p>
              ) : (
                <p className={styles.small}>Pick all 7 lanes first.</p>
              )}
            </section>
          )}

          {view.kind === 'replay' && finished && ctl && (
            <div ref={resultRef}>
              <ResultCard plan={ctl.plan} breakdown spill={view.source.result.toVault}>
                <p className={styles.small}>Public on chain: who raided whom, when, and the stars. Everything else stayed encrypted.</p>
                <div className={styles.row}>
                  <button type="button" className={`${styles.btn} ${styles.pri}`} onClick={toList}>
                    Find another target
                  </button>
                  <Link prefetch={false} href="/upgrades" className={styles.btn}>
                    Spend on upgrades
                  </Link>
                </div>
              </ResultCard>
            </div>
          )}
          {view.kind === 'replay' && ctl && <ReplayLog controller={ctl} />}
        </div>
      </div>
    </section>
  );
}
