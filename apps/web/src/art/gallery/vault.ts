'use client';
import { Container, Graphics } from 'pixi.js';
import gsap from 'gsap';
import type { GalleryCtx, GalleryEntry, GalleryItem, SilhouetteUnit } from '@/dev/gallery/types';
import { Coin, COIN_R } from '../Coin';
import { Pen } from '../pen';
import { C } from '../tokens';
import { Vault, type VaultState } from '../Vault';

const W = 190;
const H = 160;
const SECTION = 'Vault';

/** Soil cutaway behind the vault so it reads in context. Drawn once, never per frame. */
function backdrop(): Graphics {
  const g = new Graphics();
  const pen = new Pen(g, 0, () => 0.5);
  const x0 = -W / 2 + 3;
  const w = W - 6;
  const top = -H + 14;
  pen.roundRect(x0, top, w, H - 4, 8, { fill: C.soil1, outline: 0 });
  // Deeper stratum with a wavy top edge.
  const band: number[] = [];
  for (let i = 0; i <= 12; i++) {
    const x = x0 + (w * i) / 12;
    band.push(x, -96 + Math.sin(i * 1.3) * 4);
  }
  pen.poly([...band, x0 + w, -2, x0, -2], { fill: C.soil2, outline: 0 });
  // Pebbles and a root, kept clear of the arch.
  pen.ellipse(-78, -122, 6, 4, { fill: C.pebble, outline: 2 });
  pen.ellipse(80, -66, 5, 3.5, { fill: C.pebble, outline: 2 });
  pen.ellipse(-80, -44, 4, 3, { fill: C.pebble, outline: 2 });
  pen.line([62, top + 2, 70, top + 14, 66, top + 24, 76, top + 34], { width: 3, color: C.root });
  // Tunnel floor.
  pen.roundRect(x0, -4, w, 14, 7, { fill: C.laneFloor, outline: 0 });
  pen.line([x0 + 4, -4, x0 + w - 4, -4], { width: 2.5, color: C.laneWall });
  return g;
}

function scene(ctx: GalleryCtx): { view: Container; vault: Vault } {
  const view = new Container();
  const vault = new Vault(ctx.kit);
  view.addChild(backdrop(), vault);
  return { view, vault };
}

function stateEntry(state: VaultState, label: string): GalleryEntry {
  return {
    id: `vault-${state}`,
    section: SECTION,
    label,
    width: W,
    height: H,
    create(ctx) {
      const { view, vault } = scene(ctx);
      vault.setState(state);
      return { view, destroy: () => vault.reset() };
    },
  };
}

function liveEntry(): GalleryEntry {
  return {
    id: 'vault-live',
    section: SECTION,
    label: 'Vault (live)',
    width: W,
    height: H,
    create(ctx): GalleryItem {
      const { view, vault } = scene(ctx);
      const run = (fn: () => void) => () => {
        vault.reducedMotion = ctx.settings.reducedMotion;
        fn();
      };
      return {
        view,
        actions: [
          { label: 'Rattle', run: run(() => vault.rattle()) },
          { label: 'Open (loot)', run: run(() => vault.open(true)) },
          { label: 'Open (empty)', run: run(() => vault.open(false)) },
          { label: 'Reset', run: run(() => vault.reset()) },
        ],
        destroy: () => vault.reset(),
      };
    },
  };
}

function coinEntry(): GalleryEntry {
  return {
    id: 'coin',
    section: SECTION,
    label: 'Coins',
    width: 130,
    height: H,
    create(ctx) {
      const view = new Container();
      const big = new Coin(ctx.kit);
      big.scale.set(2);
      big.position.set(0, -COIN_R * 2 - 56);
      view.addChild(big);
      [-34, -12, 10, 32].forEach((x, i) => {
        const c = new Coin(ctx.kit);
        c.position.set(x, -COIN_R - 6 - (i % 2) * 4);
        view.addChild(c);
      });
      return { view };
    },
  };
}

function coinSpinEntry(): GalleryEntry {
  return {
    id: 'coin-spin',
    section: SECTION,
    label: 'Coin spin',
    width: 130,
    height: H,
    create(ctx) {
      const view = new Container();
      const coin = new Coin(ctx.kit);
      coin.scale.set(2);
      coin.position.set(0, -COIN_R * 2 - 44);
      view.addChild(coin);
      let bob: gsap.core.Tween | null = null;
      const stop = () => {
        coin.stopSpin();
        bob?.kill();
        bob = null;
        coin.y = -COIN_R * 2 - 44;
      };
      return {
        view,
        actions: [
          {
            label: 'Spin',
            run: () => {
              stop();
              if (ctx.settings.reducedMotion) return; // a spin is pure motion: stay still
              coin.spin();
              bob = gsap.to(coin, { y: coin.y - 10, duration: 0.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
            },
          },
          { label: 'Stop', run: stop },
        ],
        destroy: stop,
      };
    },
  };
}

export const vaultEntries: GalleryEntry[] = [
  stateEntry('closed', 'Vault · closed'),
  stateEntry('rattle', 'Vault · rattle'),
  stateEntry('open', 'Vault · open (loot)'),
  stateEntry('empty', 'Vault · empty'),
  liveEntry(),
  coinEntry(),
  coinSpinEntry(),
];

export const vaultSilhouetteUnits: SilhouetteUnit[] = [];
