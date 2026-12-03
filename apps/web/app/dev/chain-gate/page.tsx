import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ChainGateDev } from '@/ui/chain/ChainGateDev';

export const metadata: Metadata = { title: 'Chain gate' };

/** M8 chain gate bench: every session status with a fake store session. Dev only. */
export default async function ChainGatePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === 'string' ? (q[k] as string) : undefined);
  return <ChainGateDev status={one('status')} injected={one('injected') !== '0'} devWallet={one('devwallet') !== '0'} error={one('error')} waiting={one('waiting') === '1'} />;
}
