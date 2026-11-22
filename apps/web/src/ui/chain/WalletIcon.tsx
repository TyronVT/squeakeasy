import type { ReactElement } from 'react';

/** A wallet: ink outline, paper flap, a coin-slot stud (procedural, fixed palette so it reads on any fill). */
export function WalletIcon({ size = 24 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable={false}>
      <path d="M3.5 7.5h15a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-15a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1Z" fill="#a0633f" stroke="#2b1a14" strokeWidth={2} strokeLinejoin="round" />
      <path d="M4 7.5 15.5 3.6a1.3 1.3 0 0 1 1.7 1.2v2.7" fill="none" stroke="#2b1a14" strokeWidth={2} strokeLinejoin="round" />
      <rect x="14" y="11.5" width="7.5" height="5" rx="1.6" fill="#fbf4e6" stroke="#2b1a14" strokeWidth={2} />
      <circle cx="16.6" cy="14" r="1.1" fill="#2b1a14" />
    </svg>
  );
}
