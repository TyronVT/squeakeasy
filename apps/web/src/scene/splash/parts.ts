import { FillGradient } from 'pixi.js';
import type { PartDef } from '@/art/ArtKit';
import type { Pen } from '@/art/pen';
import { circlePts, type Pts } from '@/art/shapes';
import { C } from '@/art/tokens';

// Splash-only baked parts (UI revision home splash). Origins are centres unless noted.
//   splash.spark      hot streak pointing +x (rotate to the flight direction), additive
//   splash.impact     spiky contact flash, additive
//   splash.chip.*     rock shards, outlined like every object
//   splash.nugget     a gold nugget (loot: gold allowed, SPEC §7.2)
//   splash.dust       soft dust puff, no outline
//   splash.glow       soft lantern halo, additive
//   splash.cone       downward lantern light cone, origin = top centre, additive
//   splash.ring       impact shock ring, additive
//   splash.mote       floating dust mote, additive

const rgba = (c: number, a: number) => `rgba(${(c >> 16) & 255}, ${(c >> 8) & 255}, ${c & 255}, ${a})`;

/** Irregular rock polygon: n points around (0, 0) with radius jitter from a fixed table. */
function lump(rx: number, ry: number, wob: readonly number[]): Pts {
  const n = wob.length;
  const pts: Pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = wob[i]!;
    pts.push(Math.cos(a) * rx * k, Math.sin(a) * ry * k);
  }
  return pts;
}

function chip(pen: Pen, fill: number, pts: Pts): void {
  pen.poly(pts, { fill, outline: 1.6 });
}

export const NUGGET_R = 6;

export const splashParts: PartDef[] = [
  {
    key: 'splash.spark',
    boil: false,
    pad: 2,
    draw(pen) {
      pen.poly([-7, 0, 0, -1.9, 10, 0, 0, 1.9], { fill: C.lantern, outline: 0, rigid: true });
      pen.poly([-3, 0, 1, -0.8, 8, 0, 1, 0.8], { fill: C.eyeWhite, outline: 0, rigid: true });
    },
  },
  {
    key: 'splash.impact',
    boil: false,
    pad: 2,
    draw(pen) {
      const pts: Pts = [];
      const n = 16;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = i % 2 === 0 ? (i % 4 === 0 ? 17 : 12) : 4.5;
        pts.push(Math.cos(a) * r, Math.sin(a) * r);
      }
      pen.poly(pts, { fill: { color: C.lantern, alpha: 0.9 }, outline: 0, rigid: true });
      pen.poly(circlePts(0, 0, 4.5, 16), { fill: C.eyeWhite, outline: 0, rigid: true });
    },
  },
  {
    key: 'splash.chip.a',
    draw(pen) {
      chip(pen, C.soil2, [-4, -3, 2, -4.5, 4.5, 0.5, 1, 4, -4, 2]);
    },
  },
  {
    key: 'splash.chip.b',
    draw(pen) {
      chip(pen, C.pebble, [-3, -2.5, 3, -2, 2.5, 2.5, -2.5, 3]);
    },
  },
  {
    key: 'splash.chip.c',
    draw(pen) {
      chip(pen, C.soil1, [0, -4, 3.5, 2.5, -3.5, 2.5]);
    },
  },
  {
    key: 'splash.nugget',
    draw(pen) {
      pen.poly(lump(NUGGET_R + 1, NUGGET_R - 0.5, [1, 0.86, 1.05, 0.9, 1.1, 0.84, 1, 0.92, 1.06]), {
        fill: C.vaultGold,
        outline: 2,
      });
      pen.poly(lump(3.2, 2.2, [1, 0.8, 1, 0.9, 1.1, 0.8]).map((v, i) => v + (i % 2 === 0 ? 1.5 : 1.8)), {
        fill: C.vaultDeep,
        outline: 0,
      });
      pen.dot(-2.4, -2, 1.6, C.vaultLight);
      pen.dot(-0.4, -2.9, 0.8, C.eyeWhite);
    },
  },
  {
    key: 'splash.dust',
    boil: false,
    pad: 2,
    draw(pen) {
      const fill = new FillGradient({
        type: 'radial',
        center: { x: 0.5, y: 0.5 },
        innerRadius: 0,
        outerCenter: { x: 0.5, y: 0.5 },
        outerRadius: 0.5,
        colorStops: [
          { offset: 0, color: rgba(C.pebble, 0.75) },
          { offset: 0.55, color: rgba(C.pebble, 0.4) },
          { offset: 1, color: rgba(C.pebble, 0) },
        ],
        textureSpace: 'local',
      });
      pen.poly(circlePts(0, 0, 14, 40), { fill, outline: 0, rigid: true });
    },
  },
  {
    key: 'splash.glow',
    boil: false,
    pad: 0,
    draw(pen) {
      const fill = new FillGradient({
        type: 'radial',
        center: { x: 0.5, y: 0.5 },
        innerRadius: 0,
        outerCenter: { x: 0.5, y: 0.5 },
        outerRadius: 0.5,
        colorStops: [
          { offset: 0, color: rgba(C.lantern, 0.75) },
          { offset: 0.2, color: rgba(C.lantern, 0.42) },
          { offset: 0.55, color: rgba(C.lantern, 0.12) },
          { offset: 1, color: rgba(C.lantern, 0) },
        ],
        textureSpace: 'local',
      });
      pen.poly(circlePts(0, 0, 64, 64), { fill, outline: 0, rigid: true });
    },
  },
  {
    key: 'splash.cone',
    boil: false,
    pad: 0,
    draw(pen) {
      const fill = new FillGradient({
        type: 'linear',
        start: { x: 0.5, y: 0 },
        end: { x: 0.5, y: 1 },
        colorStops: [
          { offset: 0, color: rgba(C.lantern, 0.34) },
          { offset: 0.5, color: rgba(C.lantern, 0.12) },
          { offset: 1, color: rgba(C.lantern, 0) },
        ],
        textureSpace: 'local',
      });
      pen.poly([-8, 0, 8, 0, 70, 160, 40, 172, 0, 176, -40, 172, -70, 160], { fill, outline: 0, rigid: true });
    },
  },
  {
    key: 'splash.ring',
    boil: false,
    pad: 2,
    draw(pen) {
      pen.g.circle(0, 0, 16).stroke({ width: 3.2, color: C.lantern, alpha: 0.9 });
      pen.g.circle(0, 0, 16).stroke({ width: 1.2, color: C.eyeWhite, alpha: 0.9 });
    },
  },
  {
    key: 'splash.mote',
    boil: false,
    pad: 1,
    draw(pen) {
      pen.dot(0, 0, 2.2, C.lantern, 0.28);
      pen.dot(0, 0, 1.1, C.lantern, 0.95);
    },
  },
];
