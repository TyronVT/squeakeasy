import { Fragment, type ReactElement } from 'react';
import { shortHandle } from '@/client/handles';
import { LockGlyph } from './glyphs';
import styles from './common.module.css';

export interface HandleProps {
  /** A ciphertext handle, full (`0x` + 64 hex) or already short (`0x7f3a…c1`). */
  value: string;
  /** Screen-reader prefix, e.g. "Pantry". Defaults to "Encrypted". */
  label?: string;
  className?: string;
}

/**
 * A sealed value's handle chip, in cipher teal (SPEC §7.2: teal is for encryption visuals only).
 * Long handles are shortened; the full one is in the tooltip.
 */
export function Handle({ value, label = 'Encrypted', className }: HandleProps): ReactElement {
  const short = value.length > 14 ? shortHandle(value) : value;
  return (
    <code className={className ? `${styles.handle} ${className}` : styles.handle} title={value} data-handle="">
      <LockGlyph />
      <span className="sr-only">{label}, handle </span>
      {short}
    </code>
  );
}

/** Matches a handle inside free text: short (`0x1a2b…cd`) or long hex. */
const HANDLE_RE = /0x[0-9a-fA-F]{2,}…[0-9a-fA-F]{1,}|0x[0-9a-fA-F]{8,}/g;

/** Free text with every `0x…` handle rendered as a teal chip (chain log, receipts). */
export function HandleText({ text }: { text: string }): ReactElement {
  const parts: (string | { h: string })[] = [];
  let last = 0;
  for (const m of text.matchAll(HANDLE_RE)) {
    const i = m.index ?? 0;
    if (i > last) parts.push(text.slice(last, i));
    parts.push({ h: m[0] });
    last = i + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>{typeof p === 'string' ? p : <Handle value={p.h} />}</Fragment>
      ))}
    </>
  );
}
