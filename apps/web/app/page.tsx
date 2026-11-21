import { MascotMark } from '@/ui/Wordmark';
import { RAID_STEPS, RHYTHM, STEP_BADGE, TAGLINE, WHY_FHE, WHY_FHE_LEDE } from '@/copy';
import { LoopMap } from '@/ui/home/LoopMap';
import { LockGlyph } from '@/ui/common';
import styles from '@/ui/home/home.module.css';

export default function Home() {
  return (
    <main id="main" className="page">
      <section className={styles.hero}>
        <div className={styles.heroMark}>
          <MascotMark size={96} />
        </div>
        <div>
          <h1>Squeakeasy</h1>
          <p className={styles.tagline}>{TAGLINE}</p>
          <p className={styles.heroSub}>
            Hide traps in your burrow, tuck your gold behind the back door, and send your crew to raid rivals while they sleep. Every layout is
            encrypted, so nobody peeks. Not raiders, not the chain, not us.
          </p>
        </div>
      </section>

      <LoopMap />

      <section aria-labelledby="rhythm-title">
        <h2 id="rhythm-title" className="sr-only">
          How often you play
        </h2>
        <div className={styles.grid3}>
          {RHYTHM.map((r) => (
            <div key={r.badge} className="card">
              <span className="badge">{r.badge}</span>
              <h3 className={styles.cardTitle}>{r.title}</h3>
              <p>{r.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="tx-title" className={styles.section}>
        <h2 id="tx-title">One raid is one transaction</h2>
        <ol className={styles.seq}>
          {RAID_STEPS.map((s, i) => (
            <li key={s.title} className={`card ${styles.seqCard}`}>
              <span className={styles.seqNum} aria-hidden>
                {i + 1}
              </span>
              <span className={`badge ${s.kind}`}>
                {s.kind === 'enc' ? <LockGlyph /> : null}
                {STEP_BADGE[s.kind]}
              </span>
              <b>{s.title}</b>
              <span className="muted">{s.body}</span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="fhe-title" className={styles.section}>
        <h2 id="fhe-title">Why only FHE</h2>
        <p className="lede">{WHY_FHE_LEDE}</p>
        <div className={styles.fhe}>
          {WHY_FHE.map((w) => (
            <div key={w.title} className="card">
              <b className={styles.fheTitle}>{w.title}</b>
              <p className="muted">{w.body}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
