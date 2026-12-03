'use client';
// /dev/chain-gate: the chain gate with a fake session in the store, one status per URL
// (?status=disconnected|connecting|wrongNetwork|unregistered|error|ready, ?injected=0, ?devwallet=0,
// ?error=…, ?waiting=1 for a wallet prompt left unanswered). The buttons walk a fake flow so the whole
// gate can be clicked through on the mock.
import Link from 'next/link';
import { useEffect, type ReactElement } from 'react';
import type { ChainSession, ChainSessionStatus } from '@/client';
import { useGame } from '@/store/useGame';
import { ChainGate, type GateActions } from './ChainGate';

const STATUSES: ChainSessionStatus[] = ['disconnected', 'connecting', 'wrongNetwork', 'unregistered', 'error', 'ready'];
const ADDRESS = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' as const;

function isStatus(s: string | undefined): s is ChainSessionStatus {
  return !!s && (STATUSES as string[]).includes(s);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ChainGateDev({
  status,
  injected,
  devWallet,
  error,
  waiting = false,
}: {
  status?: string;
  injected: boolean;
  devWallet: boolean;
  error?: string;
  waiting?: boolean;
}): ReactElement {
  const start: ChainSessionStatus = isStatus(status) ? status : 'disconnected';

  useEffect(() => {
    const base: ChainSession = {
      status: start,
      chainId: 31337,
      chainName: 'Local Hardhat',
      hasInjected: injected,
      canUseDevWallet: devWallet,
      walletWaiting: waiting,
    };
    const extra: Partial<ChainSession> =
      start === 'wrongNetwork'
        ? { address: ADDRESS, error: error ?? 'Your wallet is on Ethereum Mainnet (chain 1).' }
        : start === 'error'
          ? { error: error ?? 'Could not reach the local node at http://127.0.0.1:8545. Is `hardhat node` running?' }
          : start === 'unregistered'
            ? { address: ADDRESS }
            : start === 'ready'
              ? { address: ADDRESS, name: 'Cheddar Vault' }
              : {};
    // Settings → Disconnect calls the store action, which is a no-op on the mock: fake it here too.
    const realDisconnect = useGame.getState().disconnectWallet;
    const fakeDisconnect = async () => {
      const c = useGame.getState().chain;
      if (c) useGame.setState({ chain: { ...c, status: 'disconnected', address: undefined, name: undefined, error: undefined, walletWaiting: false } });
    };
    useGame.setState({ chain: { ...base, ...extra }, busy: false, disconnectWallet: fakeDisconnect });
    return () => useGame.setState({ chain: null, busy: false, disconnectWallet: realDisconnect });
  }, [start, injected, devWallet, error, waiting]);

  const patch = (p: Partial<ChainSession>) => {
    const c = useGame.getState().chain;
    if (c) useGame.setState({ chain: { ...c, ...p } });
  };
  const actions: GateActions = {
    async connect() {
      useGame.setState({ busy: true });
      patch({ status: 'connecting', error: undefined });
      await wait(1200);
      patch({ status: 'unregistered', address: ADDRESS });
      useGame.setState({ busy: false });
    },
    async register(name) {
      useGame.setState({ busy: true });
      await wait(1500);
      patch({ status: 'ready', name });
      useGame.setState({ busy: false });
      useGame.getState().say('Your burrow is dug. Welcome!', 'good');
    },
    disconnect: () => useGame.getState().disconnectWallet(),
  };

  return (
    <main id="main" className="page" style={{ maxWidth: 640, margin: '120px auto 40px' }}>
      <h1>Chain gate bench</h1>
      <p>Pick a session status. The gate covers this page until the status is “ready”.</p>
      <ul>
        {STATUSES.map((s) => (
          <li key={s}>
            <Link href={`/dev/chain-gate?status=${s}`} prefetch={false}>
              {s}
            </Link>
          </li>
        ))}
        <li>
          <Link href="/dev/chain-gate?status=connecting&waiting=1" prefetch={false}>
            connecting, wallet sitting on the request
          </Link>
        </li>
        <li>
          <Link href="/dev/chain-gate?status=ready&waiting=1" prefetch={false}>
            ready, wallet waiting on a signature
          </Link>
        </li>
        <li>
          <Link href="/dev/chain-gate?status=disconnected&injected=0" prefetch={false}>
            disconnected, no browser wallet
          </Link>
        </li>
      </ul>
      <ChainGate force actions={actions} />
    </main>
  );
}
