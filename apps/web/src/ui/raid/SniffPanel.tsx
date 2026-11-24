'use client';
// The sniff panel on /raid (PIVOT §2.5, §2.9): before the crew sets off, ask the sealed burrow one
// question. Send a scout down a lane through F1–F3 or F4–F6 (1 whisker: which forks block it?), or
// ask whether the vault is in the top two lanes (2 whiskers). The question is public calldata; the
// answer is decrypted for the asker alone. Answers are listed here and pinned on the route board.
import { useEffect, useId, useMemo, useRef, useState, type ReactElement } from 'react';
import type { SniffRecord, TargetSummary } from '@/client/GameClient';
import { focusLost } from '@/ui/common/useRescueFocus';
import { HudButton, HudPanel, InfoTip, useFeedback } from '@/ui/kit';
import { PadlockIcon } from '@/ui/icons';
import { ScoutPickerChip, WhiskerCounter } from '@/ui/v2';
import {
  answerLine,
  answerMarks,
  askLabel,
  focusAfterSniff,
  regrowLine,
  sameQuestion,
  SCOUT_QUESTIONS,
  sniffChoice,
  sniffsLeftLine,
  VAULT_QUESTION,
  whiskerWord,
  type SniffChoice,
} from './sniffCopy';
import type { SniffQuestion } from '@squeakeasy/rules/v2';
import styles from './sniff.module.css';

export interface SniffPanelProps {
  target: TargetSummary;
  whiskers: number;
  whiskersMax: number;
  whiskersNextIn: number | null;
  /** The player's answers on this target's current seal, oldest first. */
  answers: readonly SniffRecord[];
  /** A transaction is in flight elsewhere (buttons disable). */
  busy?: boolean;
  /** Ask; resolves with the answer, rejects with a player-facing message. */
  onAsk(q: SniffQuestion): Promise<SniffRecord>;
  className?: string;
}

/** A scout's stop sign (blocked) or chalk tick (clear), like the board's markers. Decorative. */
export function ScoutMarkGlyph({ mark, size = 20 }: { mark: 'blocked' | 'clear'; size?: number }): ReactElement {
  return (
    <svg className={styles.mark} data-mark={mark} width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable={false}>
      {mark === 'blocked' ? (
        <>
          <path d="M8.3 2.5h7.4l5.3 5.3v7.4l-5.3 5.3H8.3L3 15.2V7.8Z" fill="var(--bad)" stroke="var(--ui-ink)" strokeWidth="2" strokeLinejoin="round" />
          <path d="M8 11.5h8" stroke="var(--ui-paper)" strokeWidth="3" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="10" fill="var(--ui-ink)" />
          <path d="M6.8 12.4l3.3 3.5 7.1-7.6" fill="none" stroke="var(--ui-paper)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

/** The vault answer's paper tag: a check for yes, a cross for no. Decorative. */
export function VaultTagGlyph({ yes, size = 22 }: { yes: boolean; size?: number }): ReactElement {
  return (
    <svg className={styles.mark} width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable={false}>
      <path d="M8 2.5h8l3 3v15.5H5V5.5Z" fill="var(--ui-paper)" stroke="var(--ui-ink)" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="12" cy="6.2" r="1.4" fill="var(--ui-ink)" />
      {yes ? (
        <path d="M8.3 14l2.6 2.7 4.8-5.2" fill="none" stroke="var(--good-text)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M9 11l6 6M15 11l-6 6" fill="none" stroke="var(--bad-text)" strokeWidth="2.6" strokeLinecap="round" />
      )}
    </svg>
  );
}

/** One answer in the notebook. */
function AnswerRow({ record }: { record: SniffRecord }): ReactElement {
  const { asked, heard } = answerLine(record.question, record.answer);
  const marks = answerMarks(record.question, record.answer);
  return (
    <li className={styles.answer} data-testid="sniff-answer" data-family={record.question.family}>
      <span className={styles.asked}>{asked}</span>
      <span className={styles.heard}>
        {marks.length > 0 ? (
          <span className={styles.marks} aria-hidden>
            {marks.map((m) => (
              <span key={m.fork} className={styles.markCell} data-mark={m.mark}>
                <ScoutMarkGlyph mark={m.mark} />
                {m.label}
              </span>
            ))}
          </span>
        ) : (
          <VaultTagGlyph yes={record.answer === 1} />
        )}
        <span>{heard}</span>
      </span>
    </li>
  );
}

export function SniffPanel(props: SniffPanelProps): ReactElement {
  const { target, whiskers, whiskersMax, whiskersNextIn, answers, busy = false, onAsk, className } = props;
  const [picked, setPicked] = useState<SniffQuestion | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The latest answer, read out once by the status line. */
  const [heard, setHeard] = useState('');
  /** Bumped each time a sniff settles, so focus can be rescued after the re-render. */
  const [settled, setSettled] = useState(0);
  const askRef = useRef<HTMLButtonElement>(null);
  const notebookRef = useRef<HTMLElement>(null);
  const fb = useFeedback();
  const ids = { scouts: useId(), vault: useId(), why: useId(), answers: useId() };
  const budget = { whiskers, sniffsLeft: target.sniffsLeft };

  const scouts = useMemo(
    () => SCOUT_QUESTIONS.map((q) => sniffChoice(q, { whiskers, sniffsLeft: target.sniffsLeft }, answers)),
    [whiskers, target.sniffsLeft, answers],
  );
  const vault = sniffChoice(VAULT_QUESTION, budget, answers);
  const choice: SniffChoice | null = picked ? sniffChoice(picked, budget, answers) : null;
  const blocked = !choice || !!choice.problem || pending || busy;

  const pick = (c: SniffChoice) => {
    setError(null);
    if (c.problem) {
      fb.press('deny');
      return;
    }
    fb.press('tap');
    setPicked((p) => (sameQuestion(p, c.question) ? null : c.question));
  };

  const ask = async () => {
    if (!choice || choice.problem || pending) return;
    setPending(true);
    setError(null);
    setHeard('');
    try {
      const r = await onAsk(choice.question);
      setPicked(null);
      setHeard(answerLine(r.question, r.answer).heard);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That sniff did not go through.');
    } finally {
      setPending(false);
      setSettled((n) => n + 1);
    }
  };

  // Ask disables itself while the sniff runs (and stays disabled once its question is answered), so
  // Chromium drops focus to <body>. Put keyboard and screen-reader users back where they were.
  useEffect(() => {
    if (!settled) return;
    const raf = requestAnimationFrame(() => {
      if (!focusLost()) return;
      const ask = askRef.current;
      const to = focusAfterSniff(!!ask && !ask.disabled);
      (to === 'ask' ? ask : notebookRef.current)?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [settled]);

  return (
    <HudPanel
      title="Sniff it out"
      titleAs="h2"
      kicker="Before you go"
      accent="ops"
      enter={1}
      className={`${styles.panel} ${className ?? ''}`}
      testId="sniff-panel"
    >
      <p className={styles.lede}>
        Ask the sealed burrow one question. Everyone sees what you asked; only you can read the answer.
        <InfoTip label="How a sniff stays private">
          The question goes on chain as plain calldata, so {target.kind === 'camp' ? 'anyone' : target.name} can see you sniffed. The contract
          answers on the encrypted layout and seals the answer to your wallet alone.
        </InfoTip>
      </p>

      <div className={styles.tin}>
        <WhiskerCounter have={whiskers} max={whiskersMax} spend={choice && !choice.problem ? choice.cost : 0} />
        <div className={styles.tinText}>
          <span className={styles.left} data-testid="sniffs-left">
            {sniffsLeftLine(target.sniffsLeft)}
          </span>
          <span className={styles.soft}>{regrowLine(whiskersNextIn)}</span>
        </div>
      </div>

      <div className={styles.group} role="group" aria-labelledby={ids.scouts}>
        <p id={ids.scouts} className={styles.groupTitle}>
          Send a scout · {whiskerWord(1)}
        </p>
        <p className={styles.soft}>It runs one lane through three forks and tells you which ones block it.</p>
        <ul className={styles.pegs}>
          {scouts.map((c) => {
            const q = c.question as Extract<SniffQuestion, { family: 'scout' }>;
            return (
              <li key={`${q.lane}-${q.from}`} data-testid="sniff-scout">
                <ScoutPickerChip
                  lane={q.lane}
                  from={q.from}
                  state={c.problem ? 'locked' : sameQuestion(picked, q) ? 'selected' : 'default'}
                  lockedReason={c.problem ?? undefined}
                  onSelect={() => pick(c)}
                />
              </li>
            );
          })}
        </ul>
      </div>

      <div className={styles.group} role="group" aria-labelledby={ids.vault}>
        <p id={ids.vault} className={styles.groupTitle}>
          Or ask about the vault · {whiskerWord(vault.cost)}
        </p>
        <span className={styles.vaultWrap}>
          <button
            type="button"
            className={styles.vaultTag}
            data-testid="sniff-vault"
            aria-pressed={sameQuestion(picked, VAULT_QUESTION)}
            aria-disabled={vault.problem ? true : undefined}
            aria-describedby={vault.problem ? ids.why : undefined}
            title={vault.problem ?? undefined}
            onClick={() => pick(vault)}
          >
            <span className={styles.vaultHole} aria-hidden />
            <span className={styles.vaultText}>
              <b>Is the vault in the top two lanes?</b>
              <small>{vault.problem ? 'Not now' : whiskerWord(vault.cost)}</small>
            </span>
          </button>
          {vault.problem ? (
            <span id={ids.why} className={styles.why}>
              {vault.problem}
            </span>
          ) : null}
        </span>
      </div>

      <div className={styles.askRow}>
        <HudButton ref={askRef} variant="ops" onClick={() => void ask()} disabled={blocked} testId="sniff-ask" sound={false}>
          {askLabel(choice, pending)}
        </HudButton>
        <p className={styles.status} aria-live="polite" data-testid="sniff-status">
          {error ?? (pending ? 'Sniffing about…' : heard)}
        </p>
      </div>

      <section ref={notebookRef} tabIndex={-1} className={styles.notebook} aria-labelledby={ids.answers}>
        <h3 id={ids.answers} className={styles.groupTitle}>
          <PadlockIcon size={14} /> Only you can read these
        </h3>
        {answers.length > 0 ? (
          <ol className={styles.answers} data-testid="sniff-answers">
            {answers.map((r, i) => (
              <AnswerRow key={`${i}-${r.at}`} record={r} />
            ))}
          </ol>
        ) : (
          <p className={styles.soft}>
            No answers yet. Whatever you sniff out gets pinned on the board too.
          </p>
        )}
      </section>
    </HudPanel>
  );
}

export default SniffPanel;
