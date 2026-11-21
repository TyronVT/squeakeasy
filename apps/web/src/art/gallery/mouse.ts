'use client';
import { Container } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit } from '@/art/ArtKit';
import { MOUSE_FACES, MOUSE_ROLES, Mouse, type MouseFace, type MouseRole } from '@/art/Mouse';
import { HEAD_CY, HEAD_R } from '@/art/parts/mouse';
import type { GalleryAction, GalleryCtx, GalleryEntry, SilhouetteUnit } from '@/dev/gallery/types';

const CREW_SCALE = 1.6;

const ROLE_LABEL: Record<MouseRole, string> = {
  leader: 'Leader · lamp helmet',
  scout: 'Scout · goggles',
  tank: 'Tank · pot helmet',
  hauler: 'Hauler · loot sack',
  bandit: 'Bandit camp crew',
};

/** Tracks tweens per gallery item so destroy() kills exactly what the item started. */
class Tweens {
  private readonly list = new Set<gsap.core.Animation>();

  add<T extends gsap.core.Animation>(a: T): T {
    this.list.add(a);
    a.eventCallback('onComplete', () => this.list.delete(a));
    return a;
  }

  kill(): void {
    for (const a of this.list) a.kill();
    this.list.clear();
  }
}

function crewEntry(role: MouseRole): GalleryEntry {
  return {
    id: `mouse-${role}`,
    section: 'Mouse crew',
    label: ROLE_LABEL[role],
    width: role === 'leader' ? 220 : 180,
    height: 160,
    create(ctx) {
      const m = new Mouse(ctx.kit, role);
      m.scale.set(CREW_SCALE);
      const stopSync = syncReducedMotion(ctx, m);
      const tw = new Tweens();
      let rest: MouseFace = 'neutral';
      let blinkCall: gsap.core.Tween | null = null;
      let look: gsap.core.Timeline | null = null;
      let fill: gsap.core.Tween | null = null;

      const actions: GalleryAction[] = [
        {
          // A face swap is not movement, so it's the same with reduced motion.
          label: 'Blink',
          run() {
            blinkCall?.kill();
            m.setFace('blink');
            blinkCall = tw.add(gsap.delayedCall(0.09, () => m.setFace(rest)));
          },
        },
        {
          label: 'Next face',
          run() {
            blinkCall?.kill();
            rest = MOUSE_FACES[(MOUSE_FACES.indexOf(rest) + 1) % MOUSE_FACES.length]!;
            m.setFace(rest);
          },
        },
        {
          label: 'Look',
          run() {
            look?.kill();
            const tl = gsap.timeline();
            if (ctx.settings.reducedMotion) {
              // No sliding: snap between the three positions.
              tl.call(() => void m.lookOffset(-4), [], 0)
                .call(() => void m.lookOffset(4), [], 0.3)
                .call(() => void m.lookOffset(0), [], 0.6);
            } else {
              const p = { x: m.lookX };
              const upd = () => void m.lookOffset(p.x);
              tl.to(p, { x: -4, duration: 0.16, ease: 'sine.inOut', onUpdate: upd })
                .to(p, { x: 4, duration: 0.26, ease: 'sine.inOut', onUpdate: upd }, '+=0.08')
                .to(p, { x: 0, duration: 0.16, ease: 'sine.inOut', onUpdate: upd }, '+=0.08');
            }
            look = tw.add(tl);
          },
        },
      ];

      if (role === 'hauler') {
        actions.push({
          label: 'Fill sack',
          run() {
            fill?.kill();
            const target = m.sackFill >= 0.99 ? 0 : Math.min(1, m.sackFill + 0.2);
            if (ctx.settings.reducedMotion) {
              m.setSackFill(target);
              return;
            }
            const p = { f: m.sackFill };
            fill = tw.add(
              gsap.to(p, { f: target, duration: 0.35, ease: 'back.out(2.5)', onUpdate: () => void m.setSackFill(p.f) }),
            );
          },
        });
      }

      return {
        view: m,
        actions,
        destroy: () => {
          stopSync();
          tw.kill();
        },
      };
    },
  };
}

/** Keep the mouse's idle loops in step with the live reduced-motion toggle. */
function syncReducedMotion(ctx: GalleryCtx, m: Mouse): () => void {
  const sync = () => {
    if (m.reducedMotion !== ctx.settings.reducedMotion) m.reducedMotion = ctx.settings.reducedMotion;
  };
  sync();
  ctx.ticker.add(sync);
  return () => void ctx.ticker.remove(sync);
}

const MOTION_LABEL: Partial<Record<MouseRole, string>> = {
  leader: 'Leader · every motion',
  bandit: 'Bandit · fur tint survives the flash',
};

/** One mouse with a play button per motion (SPEC §9.1). Each action starts from the rest pose. */
function motionEntry(role: MouseRole): GalleryEntry {
  return {
    id: `mouse-motions-${role}`,
    section: 'Mouse motions',
    label: MOTION_LABEL[role] ?? role,
    width: 300,
    height: 200,
    create(ctx) {
      // The gallery positions `view`, so the mouse walks inside a wrapper.
      const wrap = new Container({ label: `mouse-motions-${role}` });
      wrap.scale.set(CREW_SCALE);
      const m = wrap.addChild(new Mouse(ctx.kit, role));
      const stopSync = syncReducedMotion(ctx, m);
      const tw = new Tweens();
      let current: gsap.core.Animation | null = null;
      let autoRestore: gsap.core.Tween | null = null;

      const reset = () => {
        autoRestore?.kill();
        autoRestore = null;
        current?.kill();
        current = null;
        m.restore();
      };
      /** `overlay` motions (look, sweat) play over whatever is running instead of resetting. */
      const play = (label: string, build: () => gsap.core.Timeline, overlay = false): GalleryAction => ({
        label,
        run() {
          m.reducedMotion = ctx.settings.reducedMotion;
          if (!overlay) reset();
          current = tw.add(build());
        },
      });

      const actions: GalleryAction[] = [
        play('Hop', () =>
          gsap
            .timeline()
            .add(m.hopTo(40, 0, 0.9))
            .add(m.hopTo(-40, 0, 1.8))
            .add(m.hopTo(0, 0, 0.9)),
        ),
        play('Look around', () => m.lookAround(), true),
        play('Anticipate', () => m.anticipate()),
        play('Hurt', () => m.hurt(1)),
        play('Dizzy', () => m.dizzy()),
        play('Fall in pit', () => {
          const tl = m.fallInPit();
          autoRestore = tw.add(gsap.delayedCall(tl.duration() + 0.8, () => void m.restore()));
          return tl;
        }),
        play('Celebrate', () => m.celebrate()),
        play('Sad', () => m.sadDroop()),
        play('Sweat', () => m.sweat(), true),
        { label: 'Restore', run: reset },
      ];

      return {
        view: wrap,
        actions,
        destroy: () => {
          stopSync();
          tw.kill();
        },
      };
    },
  };
}

/** Head only (ears, head, face) at a big scale, to read the expressions. */
function faceHead(kit: ArtKit, face: MouseFace): Container {
  const m = new Mouse(kit, 'hauler');
  m.setFace(face);
  const head = m.head;
  head.removeFromParent();
  m.destroy({ children: true });
  return head;
}

function faceEntry(face: MouseFace): GalleryEntry {
  return {
    id: `mouse-face-${face}`,
    section: 'Mouse faces',
    label: face,
    width: 120,
    height: 130,
    create(ctx) {
      const wrap = new Container({ label: `mouse-face-${face}` });
      const head = faceHead(ctx.kit, face);
      head.position.set(0, -(HEAD_CY + HEAD_R) - 2);
      wrap.addChild(head);
      wrap.scale.set(2.4);
      return { view: wrap };
    },
  };
}

const LOOSE_PARTS: [key: string, label: string][] = [
  ['mouse.body', 'body'],
  ['mouse.head', 'head'],
  ['mouse.ear', 'ear'],
  ['mouse.foot', 'foot'],
  ['mouse.tail', 'tail'],
  ['mouse.helmet', 'leader helmet'],
  ['mouse.lampCone', 'lamp cone'],
  ['mouse.goggles', 'scout goggles'],
  ['mouse.pot', 'tank pot'],
  ['mouse.sack', 'loot sack'],
  ['mouse.strap', 'sack strap'],
  ['mouse.bandana', 'bandit bandana'],
];

function partEntry([key, label]: [string, string]): GalleryEntry {
  return {
    id: `mouse-part-${key.slice('mouse.'.length).toLowerCase()}`,
    section: 'Mouse parts',
    label,
    width: 120,
    height: 110,
    create(ctx) {
      const wrap = new Container({ label: key });
      const s = ctx.kit.sprite(key);
      wrap.addChild(s);
      // Sit the part's bounds on the ground line, centred.
      const b = s.getLocalBounds();
      const scale = Math.min(2.2, 96 / Math.max(1, b.maxX - b.minX), 86 / Math.max(1, b.maxY - b.minY));
      s.scale.set(scale);
      s.position.set((-(b.minX + b.maxX) / 2) * scale, -b.maxY * scale);
      return { view: wrap };
    },
  };
}

export const mouseEntries: GalleryEntry[] = [
  ...MOUSE_ROLES.map(crewEntry),
  ...(['leader', 'bandit'] as const).map(motionEntry),
  ...MOUSE_FACES.map(faceEntry),
  ...LOOSE_PARTS.map(partEntry),
];

export const mouseSilhouetteUnits: SilhouetteUnit[] = MOUSE_ROLES.map((role) => ({
  id: `mouse-${role}`,
  label: role,
  create(kit: ArtKit) {
    const m = new Mouse(kit, role);
    // Rest pose: reduced motion zeroes the breathe/sway idle loops (random phase), so the check is deterministic.
    m.reducedMotion = true;
    if (m.lampCone) m.lampCone.visible = false; // light, not silhouette
    return m;
  },
}));
