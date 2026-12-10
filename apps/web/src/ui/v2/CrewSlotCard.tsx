'use client';
import type { ReactElement } from 'react';
import { ELEMENT_LABEL, type CrewSlotCardProps } from '@/art/v2/contracts';
import { SceneMouse, type Headpiece } from '@/ui/scenes/SceneMouse';
import { ElementIcon } from './ElementIcon';
import { KnotGlyph, TackGlyph } from './glyphs';
import { pressed, useLock } from './lock';
import { elementLockReason, leadsLabel, leadsSpoken, SLOT_LOCK_REASON } from './logic';
import styles from './uiKitV2.module.css';

export interface CrewSlotCardExtraProps {
  /** Why it is locked (default: the Crew elements level its element comes with). */
  lockedReason?: string;
}

/** Who's who, as on the home splash: the leader's lamp, the scout's goggles, the tank's pot. */
const HATS: readonly Headpiece[] = ['lamp', 'goggles', 'pot'];

/**
 * The crew mouse, feet on the card, its element as a medal at its feet. Picking the card replays a
 * hop, a happy nod and a tail swish (CSS on `[data-state='selected']`).
 */
function CrewMouse({ index, selected }: { index: number; selected: boolean }): ReactElement {
  return (
    <svg className={styles.crewMouse} width={80} height={88} viewBox="-30 -72 60 76" aria-hidden focusable={false}>
      <ellipse cx={0} cy={1} rx={18} ry={3.5} fill="rgba(43, 26, 20, 0.18)" />
      <SceneMouse
        x={0}
        y={0}
        headpiece={HATS[index % HATS.length]}
        face={selected ? 'happy' : 'neutral'}
        frontArm={18}
        backArm={-8}
        className={`${styles.pivot} ${styles.mouseHop}`}
        headClass={`${styles.pivot} ${styles.mouseNod}`}
        tailClass={`${styles.pivot} ${styles.mouseSwish}`}
      />
    </svg>
  );
}

/**
 * A paper card pinned with a brass tack: crew mouse 1–3, its element, and the forks it leads.
 * An empty slot shows a dashed ring to drop a mouse in. Locked: dimmed, the tack swapped for a knot.
 */
export function CrewSlotCard({ index, element, state = 'default', onSelect, lockedReason }: CrewSlotCardProps & CrewSlotCardExtraProps): ReactElement {
  const interactive = onSelect != null;
  const reason = lockedReason ?? (element ? elementLockReason(element) : SLOT_LOCK_REASON);
  const lock = useLock(state, reason, interactive);

  const inner = (
    <>
      <span className={styles.cardPin} aria-hidden>
        {lock.locked ? <KnotGlyph size={22} className={styles.knot} /> : <TackGlyph size={18} />}
      </span>
      <span className={styles.cardTitle}>Mouse {index + 1}</span>
      {element ? (
        <span className={styles.portrait} aria-hidden>
          <CrewMouse index={index} selected={state === 'selected'} />
          <span className={`${styles.medal} ${styles.medalBadge}`}>
            <ElementIcon element={element} size={22} />
          </span>
        </span>
      ) : (
        <span className={styles.medal} data-empty="" aria-hidden />
      )}
      <span className={styles.cardElement}>{element ? ELEMENT_LABEL[element] : 'Empty slot'}</span>
      <span className={styles.cardLeads}>
        <span aria-hidden>{leadsLabel(index)}</span>
        <span className="sr-only">, {leadsSpoken(index)}</span>
      </span>
    </>
  );

  return (
    <span className={styles.wrap}>
      {interactive ? (
        <button
          type="button"
          className={styles.card}
          data-state={state}
          data-empty={element ? undefined : ''}
          {...pressed(state, true)}
          {...lock.a11y}
          onClick={() => {
            if (!lock.locked) onSelect(index);
          }}
        >
          {inner}
        </button>
      ) : (
        <span className={styles.card} data-state={state} data-empty={element ? undefined : ''} {...lock.a11y}>
          {inner}
        </span>
      )}
      {lock.note}
    </span>
  );
}
