'use client';
// The crew step of /raid (PIVOT §2.1, §2.4): three mice pinned up in lead order, an element tray
// for the picked mouse, and the target's case file (its public manifest and the matchups it
// touches) beside them. The case file restates BEATS and PIECES for the pieces the manifest holds:
// where they sit stays sealed, so nothing here predicts what the crew will meet.
import { useId, useMemo, useState, type CSSProperties, type ReactElement } from 'react';
import { budgetOf, pieceCount, type Crew, type Element } from '@squeakeasy/rules/v2';
import { ELEMENT_LABEL } from '@/art/v2/contracts';
import type { TargetSummary } from '@/client/GameClient';
import { PadlockIcon } from '@/ui/icons';
import { HudPanel, useFeedback } from '@/ui/kit';
import { CrewSlotCard, ElementIcon, ManifestRow } from '@/ui/v2';
import { CREW_INDEXES, elementChoices, elementHint, matchupNotes, withSlot, type CrewIndex, type ElementChoice } from './crewCopy';
import { manifestLine } from './raidCopy';
import styles from './raid.module.css';

export interface CrewPickerProps {
  target: TargetSummary;
  crew: Crew;
  /** The player's unlocked crew elements (`PlayerState.crewElements`). */
  allowed: readonly Element[];
  onCrew(crew: Crew): void;
}

/** One element on the tray: a paper ticket with an enamel medal. Locked ones stay focusable and say why. */
export function ElementToken({ choice, on, onPick }: { choice: ElementChoice; on: boolean; onPick(e: Element): void }): ReactElement {
  const { element, locked, reason } = choice;
  const id = useId();
  const fb = useFeedback();
  return (
    <span className={styles.tokenWrap}>
      <button
        type="button"
        className={styles.token}
        data-element={element}
        data-locked={locked ? '' : undefined}
        aria-pressed={on}
        aria-disabled={locked || undefined}
        aria-describedby={locked ? id : undefined}
        title={reason ?? undefined}
        data-testid="crew-element"
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') fb.hover();
        }}
        onClick={() => {
          if (locked) {
            fb.press('deny');
            return;
          }
          fb.press('tap');
          onPick(element);
        }}
      >
        <span className={styles.tokenMedal} aria-hidden>
          <ElementIcon element={element} size={30} />
        </span>
        <span className={styles.tokenText}>
          <b>{ELEMENT_LABEL[element]}</b>
          <small>{locked ? 'Not yet' : elementHint(element)}</small>
        </span>
        {locked ? (
          <span className={styles.tokenLock} aria-hidden>
            <PadlockIcon size={16} />
          </span>
        ) : null}
      </button>
      {locked ? (
        <span id={id} className={styles.tokenNote}>
          {reason}
        </span>
      ) : null}
    </span>
  );
}

export function CrewPicker({ target, crew, allowed, onCrew }: CrewPickerProps): ReactElement {
  const [active, setActive] = useState<CrewIndex>(0);
  const fb = useFeedback();
  const choices = useMemo(() => elementChoices(allowed), [allowed]);
  const notes = useMemo(() => matchupNotes(target.manifest), [target.manifest]);
  const camp = target.kind === 'camp';
  const pieces = pieceCount(target.manifest);
  const points = budgetOf(target.manifest);

  return (
    <div className={styles.crewStep} data-testid="crew-step">
      <section className={styles.roster} aria-labelledby="crew-title" data-testid="crew-picker">
        <h2 id="crew-title" className={styles.rosterTitle}>
          Pick your crew
        </h2>
        <p className={styles.rosterLede}>
          Three mice, single file. Whoever leads at a fork meets what&apos;s there first. Tap a mouse, then hand it an element.
        </p>
        <ol className={styles.crewSlots} aria-label="Your crew, in lead order">
          {CREW_INDEXES.map((i) => (
            <li key={i} style={{ '--i': i } as CSSProperties} data-testid="crew-slot" data-element={crew[i]}>
              <CrewSlotCard
                index={i}
                element={crew[i]}
                state={active === i ? 'selected' : 'default'}
                onSelect={(n) => {
                  fb.press('tap');
                  setActive(n);
                }}
              />
            </li>
          ))}
        </ol>
        <div className={styles.tray} role="group" aria-labelledby="crew-tray-title">
          <p id="crew-tray-title" className={styles.trayTitle}>
            Mouse {active + 1} carries
          </p>
          <ul className={styles.trayRow}>
            {choices.map((c) => (
              <li key={c.element}>
                <ElementToken choice={c} on={crew[active] === c.element} onPick={(e) => onCrew(withSlot(crew, active, e))} />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <HudPanel
        title="What's rigged"
        titleAs="h2"
        kicker={camp ? 'Bandit camp case file' : `${target.name}'s case file`}
        accent={camp ? 'ops' : 'glow'}
        enter={1}
        className={styles.casePanel}
        testId="crew-manifest"
      >
        <ManifestRow manifest={target.manifest} label={`${target.name}'s pieces`} />
        <p className={styles.small}>{manifestLine(pieces, points)}. Which fork each one guards stays sealed.</p>
        {notes.length > 0 ? (
          <ul className={styles.notes} aria-label="Matchups">
            {notes.map((n) => {
              const yours = n.kind !== 'steady' && crew.includes(n.element);
              const lockedEl = n.kind === 'counter' && !allowed.includes(n.element);
              return (
                <li key={n.text} data-kind={n.kind} data-yours={yours ? '' : undefined}>
                  <span className={styles.noteIcon} aria-hidden>
                    <ElementIcon element={n.element} size={22} />
                  </span>
                  <span>
                    {n.text}
                    {yours ? ' ' : null}
                    {yours ? <span className={styles.noteTag}>{n.kind === 'weak' ? 'in your crew' : 'yours'}</span> : null}
                    {lockedEl ? <span className={styles.noteSoft}> · not unlocked yet</span> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}
        <p className={styles.small}>Plain mice never counter and are never weak.</p>
      </HudPanel>
    </div>
  );
}
