'use client';
// Live flavour on the home HUD: the mascot's speech bubble (Arknights "Welcome home, Doctor!") and
// the burrow news ticker (last raid report, shutters, builder, energy, pantry, flavour lines).
import { UPGRADES } from '@squeakeasy/rules/v2';
import type { ReactElement, ReactNode } from 'react';
import { durationLabel } from '@/client';
import { HOME_NEWS_FLAVOUR } from '@/copy';
import { useHudState } from '@/ui/hud';
import { goldNum } from '@/ui/common';
import { MascotMark } from '@/ui/Wordmark';
import { Marquee } from '@/ui/kit';
import { greeting } from './homeState';
import styles from './home.module.css';

/** Mascot + speech bubble; the line types itself out whenever it changes. */
export function Greeting({ className }: { className?: string }): ReactElement {
  const s = useHudState();
  const line = greeting(s);
  return (
    <figure className={className ? `${styles.greet} ${className}` : styles.greet}>
      <span className={styles.greetFace} aria-hidden>
        <MascotMark size={40} />
      </span>
      <figcaption className={styles.bubble}>
        <span className={styles.bubbleWho}>Crew chief</span>
        {/* `key` restarts the type-on when the line changes. Ambient flavour: no live region. */}
        <span className={styles.bubbleText} key={line}>
          {line}
        </span>
      </figcaption>
    </figure>
  );
}

const Gold = ({ children }: { children: ReactNode }) => <b className={styles.newsGold}>{children}</b>;

/** Burrow news crawl. */
export function NewsTicker({ className }: { className?: string }): ReactElement {
  const s = useHudState();
  const items: ReactNode[] = [];
  if (s) {
    const r = s.report;
    if (r) {
      const lost = r.outcome.storeLoot + r.outcome.vaultLoot;
      items.push(
        <span key="report">
          {s.reportUnseen ? 'New report: ' : 'Last raid: '}
          <b>{r.attacker}</b> hit your burrow for {r.outcome.stars} of 3 stars, <Gold>{goldNum(lost)} gold</Gold> lost
        </span>,
      );
    } else {
      items.push(<span key="report">No raids on your burrow yet. The traps are getting bored</span>);
    }
    const down = s.shieldUntil > s.now;
    items.push(
      <span key="shutters">{down ? `Shutters down for ${durationLabel(s.shieldUntil - s.now)}: re-rig for free` : 'Shutters up: raiders can get in'}</span>,
    );
    const job = s.builder;
    items.push(
      <span key="builder">
        {job
          ? `Builder at work: ${UPGRADES[job.key].name} → level ${s.levels[job.key] + 2}, ${durationLabel(Math.max(0, job.done - s.now))} left`
          : 'Builder is free: pick an upgrade'}
      </span>,
    );
    items.push(
      <span key="energy">
        {s.energy}/{s.energyMax} energy{s.energyNextIn != null ? `, +1 in ${durationLabel(s.energyNextIn)}` : ': go raid someone'}
      </span>,
    );
    items.push(
      <span key="pantry">
        <Gold>+{goldNum(s.productionPerHour)} gold/h</Gold> piling up in the pantry
      </span>,
    );
  }
  for (const f of HOME_NEWS_FLAVOUR) items.push(<span key={f}>{f}</span>);

  return (
    <div className={className ? `${styles.news} ${className}` : styles.news}>
      <span className={styles.newsTag} aria-hidden>
        <span className={styles.newsDot} />
        Burrow news
      </span>
      <Marquee className={styles.marquee} items={items} speed={55} label="Burrow news" />
    </div>
  );
}
