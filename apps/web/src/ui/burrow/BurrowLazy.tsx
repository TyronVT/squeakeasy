'use client';
import dynamic from 'next/dynamic';
import { LoadingMice } from '@/ui/kit';
import styles from './burrow.module.css';

/** Pixi and GSAP are browser-only (SPEC §2): the burrow screen loads with SSR disabled. */
const BurrowLazy = dynamic(() => import('./Burrow'), {
  ssr: false,
  loading: () => (
    <div className={styles.bootLoading}>
      <LoadingMice label="Digging out your burrow" size={150} live />
    </div>
  ),
});

export default BurrowLazy;
