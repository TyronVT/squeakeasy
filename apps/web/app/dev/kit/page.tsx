import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import KitShowcase from './KitShowcase';

export const metadata: Metadata = { title: 'Kit' };

/** HUD kit showcase (docs/ui-revision.md): every kit component in every variant and state. Dev only. */
export default async function KitPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const q = await searchParams;
  return <KitShowcase menu={q.menu === '1'} />;
}
