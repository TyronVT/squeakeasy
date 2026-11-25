'use client';
// "Pick a target" as a stage-select screen (docs/ui-revision.md): target cards pinned up in a
// staggered strip. Rivals are paper WANTED posters, bandit camps are ops-blue case folders. Hover / focus / tap selects a
// slab: it zooms and opens its dossier; clicking the slab starts the raid (same as its Raid button). Balances stay sealed (SPEC §7.2: cipher teal handle chip),
// so you choose on trophies and on the public manifest (PIVOT §2.3: piece kinds and counts, never
// where they sit).
import { useState, type CSSProperties, type MouseEvent, type ReactElement } from 'react';
import { budgetOf, CREW_HP, GUARD_DAMAGE, PIECE_DAMAGE, pieceCount } from '@squeakeasy/rules/v2';
import { css } from '@/art/tokens';
import type { PlayerState, RevengeEntry, TargetSummary } from '@/client/GameClient';
import { BoltIcon, PadlockIcon, PlayIcon, TrophyIcon } from '@/ui/icons';
import { HudButton } from '@/ui/kit';
import { ManifestRow } from '@/ui/v2';
import { manifestLine, plural, targetAction, trophyBand } from './raidCopy';
import { revengeCardLine, revengeOn } from './revengeFlow';
import styles from './raid.module.css';

export interface TargetListProps {
  state: PlayerState;
  targets: readonly TargetSummary[];
  /** Target ids with intel from a past raid. */
  intel: ReadonlySet<string>;
  busy: boolean;
  onRaid(t: TargetSummary): void;
  /** Hit back at a rival who raided you (their card offers it while your newest grudge on them is ready). */
  onRevenge(t: TargetSummary, entry: RevengeEntry): void;
}

const O = css('outline');

/** Rival: a grassy burrow mound with a round door and a pair of ears peeking out. */
function RivalArt(): ReactElement {
  return (
    <svg viewBox="0 0 120 100" aria-hidden focusable={false}>
      <path d="M4 92c6-30 26-52 56-52s50 22 56 52Z" fill={css('soil1')} stroke={O} strokeWidth="4" strokeLinejoin="round" />
      <path d="M12 70c14-20 30-28 48-28s34 8 48 28" fill="none" stroke={css('grass')} strokeWidth="9" strokeLinecap="round" />
      <ellipse cx="60" cy="80" rx="17" ry="15" fill={css('bedrock')} stroke={O} strokeWidth="4" />
      <circle cx="50" cy="66" r="7" fill={css('mouseFur')} stroke={O} strokeWidth="3.5" />
      <circle cx="70" cy="66" r="7" fill={css('mouseFur')} stroke={O} strokeWidth="3.5" />
      <circle cx="50" cy="66" r="3.4" fill={css('mouseEar')} />
      <circle cx="70" cy="66" r="3.4" fill={css('mouseEar')} />
      <ellipse cx="55" cy="80" rx="2.6" ry="3.2" fill={css('eyeWhite')} />
      <ellipse cx="65" cy="80" rx="2.6" ry="3.2" fill={css('eyeWhite')} />
      <circle cx="55.6" cy="81" r="1.5" fill={css('pupil')} />
      <circle cx="65.6" cy="81" r="1.5" fill={css('pupil')} />
    </svg>
  );
}

/** Bandit camp: a patched tent under a striped pennant. */
function CampArt(): ReactElement {
  return (
    <svg viewBox="0 0 120 100" aria-hidden focusable={false}>
      <path d="M60 10v26" stroke={O} strokeWidth="4" strokeLinecap="round" />
      <path d="M60 12h30l-8 8 8 8H60Z" fill={css('uiPaper')} stroke={O} strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M66 12v16M74 12v16" stroke={css('bandit')} strokeWidth="4" />
      <path d="M10 92 60 30l50 62Z" fill={css('mouseFur')} stroke={O} strokeWidth="4" strokeLinejoin="round" />
      <path d="M60 30 46 92h28Z" fill={css('bedrock')} stroke={O} strokeWidth="4" strokeLinejoin="round" />
      <path d="M24 74l12-4M86 66l10 6" stroke={O} strokeWidth="3" strokeLinecap="round" />
      <rect x="80" y="70" width="12" height="10" rx="2" fill={css('soil1')} stroke={O} strokeWidth="3" />
    </svg>
  );
}

/** Why a slab can't be raided, stamped across it. */
function stampFor(label: string): string | null {
  if (label.startsWith('Cleared')) return 'Cleared';
  if (label.startsWith('Shutters')) return 'Shutters down';
  if (label.startsWith('Out of')) return 'No energy';
  return null;
}

/** "Pick a target" (prototype `targetList`): balances stay sealed, so you choose on trophies and the manifest. */
export function TargetList({ state, targets, intel, busy, onRaid, onRevenge }: TargetListProps): ReactElement {
  const { lo, hi } = trophyBand(state.trophies);
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <section className={styles.select} aria-labelledby="raid-targets-title" data-testid="raid-targets">
      <div className={styles.brief}>
        <span className={styles.briefIcon} aria-hidden>
          <TrophyIcon size={26} />
        </span>
        <p className={styles.briefText}>
          Matchmaking band {lo}–{hi} trophies · {plural(state.energy, 'energy', 'energy')} left · camps refresh daily
        </p>
        <span className={styles.energyPips} aria-hidden>
          {Array.from({ length: 5 }, (_, i) => (
            <span key={i} className={styles.energyPip} data-on={i < state.energy ? '' : undefined}>
              <BoltIcon size={16} />
            </span>
          ))}
        </span>
        <span className={styles.legend2} aria-hidden>
          <span className={styles.legendChip} data-kind="rival">
            Rival
          </span>
          <span className={styles.legendChip} data-kind="camp">
            Bandit camp
          </span>
        </span>
      </div>

      <ul className={styles.track} data-has-selection={selected ? '' : undefined}>
        {targets.map((t, i) => {
          const camp = t.kind === 'camp';
          const action = targetAction(t, state.energy, state.now);
          const stamp = stampFor(action.label);
          const titleId = `target-${t.id}`;
          const points = budgetOf(t.manifest);
          const pieces = pieceCount(t.manifest);
          const pick = () => setSelected(t.id);
          const open = !action.disabled && !busy;
          // The whole card is the way in: a mouse click raids at once (hover already picked it); a tap
          // picks the card first and raids on the second tap. Its own buttons handle themselves.
          const onCard = (e: MouseEvent<HTMLLIElement>) => {
            if ((e.target as Element).closest('button, a')) return;
            const touch = (e.nativeEvent as PointerEvent).pointerType === 'touch';
            if (open && (!touch || selected === t.id)) onRaid(t);
            else pick();
          };
          // Revenge ignores shutters and costs no energy, so it stays open when the raid button doesn't.
          const grudge = camp ? null : revengeOn(t.id, state.revenge);
          const grudgeId = `target-${t.id}-grudge`;
          return (
            <li
              key={t.id}
              className={styles.card}
              aria-labelledby={titleId}
              data-testid="target-card"
              data-target={t.id}
              data-kind={camp ? 'camp' : 'rival'}
              data-selected={selected === t.id ? '' : undefined}
              data-locked={action.disabled && !grudge ? '' : undefined}
              data-revenge={grudge ? '' : undefined}
              data-open={open ? '' : undefined}
              style={{ '--i': i } as CSSProperties}
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') pick();
              }}
              onFocus={pick}
              onClick={onCard}
            >
              {/* Rival: the poster's two tacks. Camp: the case folder's tab. */}
              <span className={styles.cardPin} aria-hidden>
                {camp ? 'Case file' : null}
              </span>
              <span className={styles.cardBg} aria-hidden />
              <span className={styles.cardArt} aria-hidden>
                {camp ? <CampArt /> : <RivalArt />}
              </span>
              <span className={styles.cardIndex} aria-hidden>
                {String(i + 1).padStart(2, '0')}
              </span>
              {stamp ? (
                <span className={styles.stamp} aria-hidden>
                  {stamp}
                </span>
              ) : null}

              <div className={styles.cardBody}>
                <span className={`${styles.badge} ${camp ? styles.badgeCamp : styles.badgeRival}`}>{camp ? 'Bandit camp' : 'Rival'}</span>
                <h2 id={titleId} className={styles.cardName}>
                  {t.name}
                </h2>

                <div className={styles.cardStats} aria-hidden>
                  <span className={styles.bigStat}>
                    {camp ? (
                      <>
                        <span className={styles.bigNum}>{pieces}</span>
                        <span className={styles.bigCap}>{pieces === 1 ? 'piece rigged' : 'pieces rigged'}</span>
                      </>
                    ) : (
                      <>
                        <span className={styles.bigNum}>
                          <TrophyIcon size={24} /> {t.trophies}
                        </span>
                        <span className={styles.bigCap}>trophies</span>
                      </>
                    )}
                  </span>
                </div>

                <p className={styles.meta}>
                  {camp ? (
                    'Contract-run · 1 random layout'
                  ) : (
                    <>
                      {/* The trophy stat above is decorative: say it here. */}
                      <span className="sr-only">{t.trophies} trophies · </span>
                      {plural(t.deckSize, 'rotating layout')}
                    </>
                  )}
                </p>
                {/* The public manifest: piece tags with counts. Positions and the vault stay sealed. */}
                <div className={styles.cardManifest} data-testid="target-manifest">
                  <ManifestRow manifest={t.manifest} label={`${t.name}'s pieces`} />
                </div>
                <p className={styles.manifestLine} data-testid="target-manifest-line">
                  {manifestLine(pieces, points)}
                </p>
                <p className={styles.goldRow}>
                  <span className={styles.goldLabel}>Gold:</span>
                  <span className={styles.handle} data-testid="target-gold" title="Encrypted balance: nobody can read it">
                    <PadlockIcon size={18} />
                    <code>{t.sealedHandle}</code>
                  </span>
                </p>
                <p className={styles.intelLine} data-has={intel.has(t.id) ? '' : undefined} data-testid="target-intel">
                  {intel.has(t.id) ? 'You have intel from a past raid.' : 'No intel yet.'}
                </p>

                {/* The dossier opens on the selected slab (always open on touch screens). */}
                <div className={styles.dossier}>
                  <div className={styles.dossierIn}>
                    <span>
                      Traps hit for <b>{PIECE_DAMAGE}</b>, guards for <b>{GUARD_DAMAGE}</b>
                    </span>
                    <span>
                      Your crew has <b>{CREW_HP} HP</b>
                    </span>
                    <span>{camp ? 'One raid a day' : 'Shutters drop after a raid'}</span>
                  </div>
                </div>

                <HudButton
                  className={styles.cardCta}
                  variant={action.disabled ? 'paper' : 'play'}
                  size="md"
                  block
                  icon={action.disabled ? undefined : <PlayIcon />}
                  disabled={action.disabled || busy}
                  onClick={() => onRaid(t)}
                  aria-describedby={titleId}
                >
                  {action.label}
                </HudButton>
                {grudge ? (
                  <div className={styles.cardGrudge} data-testid="target-revenge">
                    <p id={grudgeId} className={styles.cardGrudgeLine}>
                      {revengeCardLine(grudge)}
                    </p>
                    <HudButton
                      variant="danger"
                      size="md"
                      block
                      sound="confirm"
                      icon={<PlayIcon />}
                      disabled={busy}
                      onClick={() => onRevenge(t, grudge)}
                      aria-describedby={`${titleId} ${grudgeId}`}
                      testId="target-revenge-go"
                    >
                      Take revenge · free
                    </HudButton>
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <p className={styles.note}>
        Rival names and burrows are sample data. Balances are hidden, so you choose on trophies and what&apos;s rigged, not on wealth.
      </p>
    </section>
  );
}
