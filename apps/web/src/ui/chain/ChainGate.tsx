'use client';
// Chain gate (M8): in chain mode nothing in the game works until a wallet is connected,
// on the right network, and has a burrow on chain. This full-screen dialog walks the player through
// those steps over the (blurred) game. Mounted once in the root layout; /dev pages aren't gated.
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import { chainMode, type ChainSession, type WalletKind } from '@/client';
import { chainConfig } from '@/client/chain/config';
import { DISCLAIMER } from '@/copy';
import { useGame, useGameReady } from '@/store/useGame';
import { PlayIcon } from '@/ui/icons';
import { MascotMark } from '@/ui/Wordmark';
import { trapTab, tabbables } from '@/ui/kit/focusTrap';
import { HudButton } from '@/ui/kit/HudButton';
import { InfoTip } from '@/ui/kit/InfoTip';
import { LoadingMice } from '@/ui/kit/LoadingMice';
import { WalletIcon } from './WalletIcon';
import { BURROW_NAME_MAX, checkBurrowName, nameBytes, shortAddress } from './format';
import styles from './gate.module.css';

/** What the gate's buttons do. The real gate uses the store; /dev/chain-gate passes fakes. */
export interface GateActions {
  connect(kind: WalletKind): Promise<void>;
  register(name: string): Promise<void>;
  disconnect(): Promise<void>;
}

const storeActions: GateActions = {
  connect: (kind) => useGame.getState().connectWallet(kind),
  register: (name) => useGame.getState().registerPlayer(name),
  disconnect: () => useGame.getState().disconnectWallet(),
};

export interface ChainGateProps {
  /** Render even on /dev pages (the /dev/chain-gate bench). */
  force?: boolean;
  actions?: GateActions;
}

/** Layout-level gate: shows while the chain session isn't "ready" (chain mode only). */
export function ChainGate({ force = false, actions = storeActions }: ChainGateProps): ReactElement | null {
  const pathname = usePathname() ?? '/';
  const ready = useGameReady();
  const chain = useGame((s) => s.chain);
  const busy = useGame((s) => s.busy);
  if (!force && pathname.startsWith('/dev/')) return null;
  // The tutorial is a wallet-free sandbox: the gate waits until it's done (or skipped).
  if (!force && pathname.startsWith('/tutorial')) return null;
  // Chain mode before the first session read (incl. the server render): hold the door shut, no flash
  // of an empty game. The mock has no session and is never gated.
  const loading = !force && chainMode() === 'fhevm' && !ready;
  if (!loading && (!chain || chain.status === 'ready')) return null;
  return <GateView session={loading ? null : chain} busy={busy} actions={actions} />;
}

/** After this long on "Check your wallet…", offer a way out (a wallet can sit on a request with no window). */
export const CONNECT_SLOW_MS = 12_000;

interface ViewProps {
  /** null: still finding out (first load). */
  session: ChainSession | null;
  busy: boolean;
  actions: GateActions;
}

interface Screen {
  kicker: string;
  title: string;
  lede: ReactNode;
  art: ReactNode;
  body?: ReactNode;
}

export function GateView({ session, busy, actions }: ViewProps): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const titleId = `${id}-title`;
  const ledeId = `${id}-lede`;
  const status = session?.status ?? 'loading';
  const chainName = session?.chainName ?? chainConfig().chainName;
  const chainId = session?.chainId ?? chainConfig().chainId;
  // Which connect button was pressed (for its spinner and for "Try again").
  const [lastKind, setLastKind] = useState<WalletKind | null>(null);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    setSlow(false);
    if (status !== 'connecting') return;
    const t = window.setTimeout(() => setSlow(true), CONNECT_SLOW_MS);
    return () => window.clearTimeout(t);
  }, [status]);

  // Modal for as long as it shows: Tab cycles inside, focus that wanders out (a page behind calling
  // .focus()) comes straight back, the page behind doesn't scroll. No Escape: there's nothing behind
  // the gate to go back to until the wallet is sorted.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const root = document.documentElement;
    const prevOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      trapTab(e, el);
    };
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target as Node | null;
      if (!t || el.contains(t)) return;
      focusFirst(el);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocusIn);
      root.style.overflow = prevOverflow;
    };
  }, []);

  // Initial focus, and again on every step: the step's main control, else the dialog itself.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => focusFirst(el));
    return () => cancelAnimationFrame(raf);
  }, [status]);

  const connect = (kind: WalletKind) => {
    setLastKind(kind);
    void actions.connect(kind);
  };

  const screen = ((): Screen => {
    switch (status) {
      case 'loading':
        return {
          kicker: 'Squeakeasy',
          title: 'Finding your burrow…',
          lede: `Checking ${chainName} for your wallet.`,
          art: <LoadingMice size={150} tone="ink" />,
        };
      case 'connecting':
        return {
          kicker: 'Wallet',
          title: 'Check your wallet…',
          lede: 'Approve the request in your wallet to let your crew in.',
          art: <LoadingMice size={150} tone="ink" />,
          body: slow ? (
            <>
              <p className={styles.hint} data-testid="connect-slow">
                Still nothing? Your wallet may be holding the request behind its toolbar icon. Or start over.
              </p>
              <div className={styles.actions}>
                <HudButton variant="paper" size="md" block sound="back" onClick={() => void actions.disconnect()}>
                  Start over
                </HudButton>
              </div>
            </>
          ) : undefined,
        };
      case 'wrongNetwork':
        return {
          kicker: 'Wallet',
          title: 'Wrong network',
          lede: `Your wallet is on another network. Your burrow lives on ${chainName}.`,
          art: <Art />,
          body: (
            <>
              {session?.error ? <p className={styles.error}>{session.error}</p> : null}
              <div className={styles.actions}>
                <HudButton variant="play" size="lg" block icon={<PlayIcon />} loading={busy} data-autofocus="" onClick={() => connect('injected')}>
                  Switch to {chainName}
                </HudButton>
                <HudButton variant="paper" size="md" block sound="back" disabled={busy} onClick={() => void actions.disconnect()}>
                  Use a different wallet
                </HudButton>
              </div>
            </>
          ),
        };
      case 'unregistered':
        return {
          kicker: 'First visit',
          title: 'Name your burrow',
          lede: 'Pick the name rivals will see on the raid board. Digging it costs one transaction.',
          art: <Art />,
          body: <NameForm address={session?.address} busy={busy} onSubmit={(name) => void actions.register(name)} onSwitch={() => void actions.disconnect()} />,
        };
      case 'error':
        return {
          kicker: 'Uh oh',
          title: 'Couldn’t reach your burrow',
          lede: 'Something went wrong talking to the chain.',
          art: <Art />,
          body: (
            <>
              <p className={styles.error}>{session?.error ?? 'No answer from the chain. Check your connection and try again.'}</p>
              <div className={styles.actions}>
                <HudButton
                  variant="play"
                  size="lg"
                  block
                  loading={busy}
                  data-autofocus=""
                  onClick={() => (lastKind ? connect(lastKind) : void actions.disconnect())}
                >
                  Try again
                </HudButton>
                <HudButton variant="paper" size="md" block sound="back" disabled={busy} onClick={() => void actions.disconnect()}>
                  Start over
                </HudButton>
              </div>
            </>
          ),
        };
      default: {
        // 'disconnected' (and 'ready', which never renders: the gate is gone by then).
        const injected = !!session?.hasInjected;
        const dev = !!session?.canUseDevWallet;
        return {
          kicker: 'Squeakeasy',
          title: 'Connect a wallet to dig in',
          lede: (
            <>
              Your burrow lives on {chainName}, and your wallet is the key to it.
              <InfoTip label="Why a wallet">
                Gold and layouts are stored encrypted on {chainName}, and only your wallet can decrypt them.
              </InfoTip>
            </>
          ),
          art: <Art />,
          body: (
            <div className={styles.actions}>
              <HudButton
                variant="play"
                size="lg"
                block
                icon={<WalletIcon />}
                disabled={!injected || (busy && lastKind !== 'injected')}
                loading={busy && lastKind === 'injected'}
                aria-describedby={`${id}-inj`}
                data-autofocus={injected ? '' : undefined}
                onClick={() => connect('injected')}
              >
                Connect wallet
              </HudButton>
              <p id={`${id}-inj`} className={styles.hint}>
                {injected ? 'MetaMask, Rabby or any browser wallet.' : 'No browser wallet found. Install one (MetaMask, Rabby…) and reload this page.'}
              </p>
              {dev ? (
                <>
                  <HudButton
                    variant="ops"
                    size="lg"
                    block
                    disabled={busy && lastKind !== 'dev'}
                    loading={busy && lastKind === 'dev'}
                    aria-describedby={`${id}-dev`}
                    data-autofocus={injected ? undefined : ''}
                    onClick={() => connect('dev')}
                  >
                    Use local dev wallet
                  </HudButton>
                  <p id={`${id}-dev`} className={styles.hint}>
                    Local chain only: a Hardhat test account with test ETH for gas. Its key is public, so never use it anywhere real.
                  </p>
                </>
              ) : null}
              <p className={styles.hint} data-testid="gate-disclaimer">{DISCLAIMER}</p>
            </div>
          ),
        };
      }
    }
  })();

  return (
    <div className={styles.root} data-testid="chain-gate" data-status={status}>
      <div className={styles.scrim} aria-hidden />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={ledeId}
        aria-busy={status === 'loading' || status === 'connecting' ? true : undefined}
        tabIndex={-1}
        className={styles.dialog}
      >
        <div className={styles.frame}>
          <div className={styles.ribbon}>
            <span className={styles.kicker}>{screen.kicker}</span>
            <h2 id={titleId} className={styles.title}>
              {screen.title}
            </h2>
          </div>
          <div key={status} className={styles.body}>
            <div className={styles.art} aria-hidden>
              {screen.art}
            </div>
            <p id={ledeId} className={styles.lede}>
              {screen.lede}
            </p>
            {screen.body}
          </div>
          <div className={styles.chain}>
            <span className={styles.chainDot} aria-hidden />
            <span>
              <span className={styles.chainLabel}>Game chain</span> <b data-testid="chain-gate-chain">{chainName}</b>{' '}
              <span className={styles.chainId}>· id {chainId}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Focus the step's main control (`data-autofocus`), else the first control, else the dialog. */
function focusFirst(box: HTMLElement): void {
  const pick = box.querySelector<HTMLElement>('[data-autofocus]:not([disabled])') ?? tabbables(box)[0] ?? box;
  pick.focus({ preventScroll: true });
}

function NameForm({
  address,
  busy,
  onSubmit,
  onSwitch,
}: {
  address?: string;
  busy: boolean;
  onSubmit(name: string): void;
  onSwitch(): void;
}): ReactElement {
  const id = useId();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const used = nameBytes(value.trim());
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const check = checkBurrowName(value);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    onSubmit(check.name);
  };
  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      {address ? (
        <p className={styles.wallet}>
          <span className={styles.walletLabel}>Wallet</span>{' '}
          <code title={address}>
            <span aria-hidden>{shortAddress(address)}</span>
            <span className="sr-only">{address}</span>
          </code>
        </p>
      ) : null}
      <label className={styles.label} htmlFor={`${id}-name`}>
        Burrow name
      </label>
      <div className={styles.inputRow}>
        <input
          id={`${id}-name`}
          className={styles.input}
          name="burrow-name"
          autoComplete="off"
          spellCheck={false}
          placeholder="e.g. Cheddar Vault"
          value={value}
          readOnly={busy}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err ${id}-hint` : `${id}-hint`}
          data-autofocus=""
          onChange={(e) => {
            setValue(e.target.value);
            if (error && checkBurrowName(e.target.value).ok) setError(null);
          }}
        />
        <span className={styles.count} data-over={used > BURROW_NAME_MAX ? '' : undefined} aria-hidden>
          {used}/{BURROW_NAME_MAX}
        </span>
      </div>
      <p id={`${id}-hint`} className={styles.hint}>
        1 to {BURROW_NAME_MAX} characters.
      </p>
      {error ? (
        <p id={`${id}-err`} className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.actions}>
        <HudButton type="submit" variant="play" size="lg" block icon={<PlayIcon />} loading={busy && 'Digging…'}>
          Dig my burrow
        </HudButton>
        <HudButton variant="paper" size="md" block sound="back" disabled={busy} onClick={onSwitch}>
          Use a different wallet
        </HudButton>
      </div>
    </form>
  );
}

/** The mascot peeking over its padlock, on a lantern-lit tunnel mouth. */
function Art(): ReactElement {
  return (
    <span className={styles.mouth}>
      <MascotMark size={84} />
    </span>
  );
}
