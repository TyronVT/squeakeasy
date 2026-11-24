# UI revision: "Burrow Ops" HUD (branch `feat/hud-ui-revision`)

Shared contract for every agent working on the revision. Read this fully before touching code.

## Goal

Replace the document-style pages (paper background, header bar, stacked cards) with a **full-screen game HUD**,
in the spirit of Arknights' home screen (big slanted button tiles over full-bleed art, stat plates, resource bar)
crossed with mobile-game chunkiness (Bloons TD 6 / Clash of Clans / Axie: thick outlines, drop shadows, round
badges, a giant PLAY button, tabbed overlay menus).

- **Home (`/`)** = full-viewport animated splash art (Pixi: mice swinging pickaxes in a tunnel cross-section) with
  HUD buttons layered over it. No scrolling page. Every other screen is reached from buttons on it.
- **Game screens (`/burrow`, `/raid`)** = immersive: the Pixi stage fills the viewport; controls float on top as
  HUD panels/tiles. Nothing looks like a web page.
- **Menu screens (`/upgrades`, `/log`, "How it works")** = overlay menus: a big tabbed/framed panel over a dimmed,
  blurred backdrop (Clash "Treasure" panel style), with a close/back button.
- **Feedback everywhere**: every interactive thing has hover, press, focus, disabled and (where async) loading
  states. Global click burst on every pointerdown. Route changes play a shutter wipe + loading mice. Sound on press.
- **Be bold**: sheen sweeps, tilt-to-cursor, glows, ripples, screen shake on impactful actions, staggered entrances,
  marquee tickers, letterbox bars during replays, big victory/defeat splashes. But keep 60 fps and respect reduced motion.

## Hard constraints (do not break)

1. **Art rules (SPEC §7.2)**: gold (`--vault-gold` family) only for vault/coins/loot numbers. Cipher teal only for
   encryption visuals (padlocks, handles, fog, "sealed"). Trap red/orange only for traps. Damage/bad state uses
   `--bad` (#e0453c). No AI-generated or external art: everything is procedural (Pixi primitives, inline SVG, CSS).
   No emoji as icons.
2. **Accessibility**: axe must report zero violations. Text contrast >= 4.5:1 (large text 3:1). Visible focus ring on
   everything (ink or paper ring, depending on background: use `--focus-ring`). Touch targets >= 44 px. Keyboard
   reachable. Skip link stays. Landmarks: exactly one `<main id="main">` per page.
3. **Reduced motion**: `@media (prefers-reduced-motion: reduce)` and `:root[data-motion='reduce']` already kill CSS
   animations/transitions globally (globals.css). JS/Pixi effects must check `selectReducedMotion` from the store.
   Low power (`selectLowPower`) must disable expensive effects (backdrop-filter blur, particles, splash parallax).
4. **Test ids and accessible names**: keep every existing `data-testid` and the accessible names of controls that
   e2e specs use (list: `grep -rhn "getByTestId\|getByRole\|getByText\|getByLabel" apps/web/e2e`). If a structure must
   change, keep the name; only the phase-3 verifier edits e2e specs. Notable ones: `hud`, `hud-pantry`, `hud-vault`,
   `hud-clock`, `hud-trophies`, `nav-report-pill`, `raid-notice`, `checklist`, `toast`, `builder`, `encrypt-seal`,
   `result-card`, `target-card`, `raid-stage`, `raid-stepper`, `route-handle`, `report-card`, `burrow-stage`;
   buttons `Settings`, `+1h`, `Sleep 8h`, `More`, `Skip`, `Launch raid · 1 energy`, `Raid · 1 energy`, `Random route`,
   `Encrypt & seal`, `Upgrade`, `Find another target`, `Watch the replay`; link `Squeakeasy home`, `Chain log`,
   `Upgrades`; switch `Chain observer view`; dialog `Your burrow` (phone More sheet).
5. **Game logic untouched**: `packages/rules`, `src/client`, `src/store`, `src/replay`, scene logic (`TunnelScene`,
   `replayStage`, `routeBoard`, `editBoard`, `fog`, `juice`) keep behaviour. You may add store fields for pure UI
   state only if needed (prefer local state / a tiny separate zustand store in `src/ui/kit`).
6. Stack stays: Next 15 app router, React 19, CSS Modules + `globals.css`, Pixi 8, GSAP, zustand, howler.
   **No Tailwind, no shadcn, no new runtime deps** (fonts via `next/font/google` are fine).
7. Phones: works from 360 px wide portrait up to 1440+ desktop. Landscape phone too. Safe-area insets respected.
   `--bottom-nav-h` may change but keep the variable.

## Visual language

- **Palette**: existing tokens in `globals.css` stay. New UI tokens (added by the kit agent):
  - `--hud-ink: #1d120d`, `--hud-glass: rgba(29, 18, 13, 0.78)` (dark HUD panels, paper text on top),
    `--hud-glass-soft: rgba(29, 18, 13, 0.55)`, `--hud-line: rgba(251, 244, 230, 0.18)` (hairlines on dark),
  - `--play: #7fbf5f` / `--play-deep: #3f7a2c` / `--play-light: #c8efa8` (the big primary CTA, grass green, ink text),
  - `--ops: #3f6fd8` / `--ops-deep: #23459a` (secondary feature tiles, bandit blue, paper text),
  - `--glow: #ffd27a` (lantern light: hover glows, highlights, selection; NOT for gold values),
  - `--focus-ring` (ink on light, paper on dark: components set it locally).
- **Shapes**: see "Shapes and materials" below. Thick ink outline (3 px) + hard drop shadow (`0 5px 0 var(--outline)`)
  stay the house style. Big index numbers / labels in the display font.
- **Type**: display font **Lilita One** (`--font-display`, chunky game caps) for tile labels, big numbers, splash
  titles; Fredoka stays for headings/UI labels; Nunito for body. Big tile labels are 1.6-3.2 rem, uppercase allowed.
- **Motion tokens**: `--ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1)`, `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)`,
  `--ease-in: cubic-bezier(0.7, 0, 0.84, 0)`, `--dur-1: 120ms`, `--dur-2: 220ms`, `--dur-3: 420ms`, `--dur-4: 700ms`.
  Enter slower than exit. Hover 150-220 ms. Press 80-120 ms. Animate transform/opacity/filter only.

## Shapes and materials

The first pass leaned on one shape: the slanted Arknights parallelogram (skewed plates, trapezoid notches, slanted
tabs) plus diagonal hatch on everything. It read as generic and repetitive. Every surface is now an **object from the
burrow**, so its shape says what it is.

Rules:

1. **No parallelograms.** No `skewX`/`skewY` on containers, no slanted/trapezoid `clip-path` polygons, no counter-skewed
   content. Exempt: sheen glints (a light streak, not a shape) and squash-and-stretch on characters.
2. **No hatch fills anywhere** (CLAUDE.md; P7 removed `--tex-hazard`, `--surface-hatch` and `--surface-stripes`, and
   `ui/kit/kitStates.test.ts` fails on any diagonal `repeating-linear-gradient`). The states use objects instead:
   **loading** = the keycap or crate sinks into its socket under a breathing ink wash, with ink dots (`InkDots`);
   **disabled** = "not yet": flattened, dimmed and desaturated, with a pencilled dashed line inside the face;
   **locked** = a dashed edge plus a padlock; **danger** = a red cloth ribbon or a red-edged paper slip.
3. **No "leaf" corners** (`border-radius: 3px N 3px N`). Pick a shape below.
4. **One material per surface**, from the `--tex-*` tokens in `globals.css` (grain, ruled, blueprint, wood, weave, dots).
   Textures stay faint: text on top keeps 4.5:1.
5. Rotation is fine for physical props (stamps, tape, pinned notes, hanging signs): within ±4°.
6. Entrances match the object: signs swing from their nails, stamps slam, cards drop, blueprints draw on line by line,
   tickets tear in. Never skew in.

| Object | Shape | Material | Used for |
|---|---|---|---|
| Blueprint sheet | Square corners, 3 px ink frame + inner 1 px cipher rule, registration crosshairs past the corners, dimension ticks. Straight lines only. | `--tex-blueprint` | Raid stepper band, routes, plans, sealing / cipher panels |
| Ticket stub | Rect r=6, half-circle notches at a dashed perforation | grain | Resource pills, costs, energy, prices |
| Hanging sign | Plank r=4, two nail heads, strings up to the top edge | `--tex-wood` | Page title plate, section headers |
| Capsule | Full stadium radius | dots | Clock, wallet chip, chips, toggles |
| Index card / dossier | r=6, folder tab on the top edge, tape strip as the accent | `--tex-ruled` (paper) / dots (glass) | `HudPanel`, info panels, report cards |
| Folder tab | r=10 10 0 0, sits on a baseline rule, active tab joins the panel below | grain | Layout slots, tabs, mission steps |
| Keycap | Rounded rect r=10-12 (`clip-path: inset(0 round 12px)`), hard bottom lip | grain | `HudButton`, square `IconButton` |
| Crate | Chamfer on all four corners, plank seams | wood / weave | Home feature tiles (`HudTile`) |
| Rubber stamp | Double border, rotated -3°, grain-masked ink | grain | READY / SEALED / verdict badges |
| Pinned note | Straight edges, tape or pin on top, slight tilt, torn (zigzag) bottom edge optional | grain | Toasts, raid notice, coach marks, speech bubbles |
| Pips | Rounded battery cells or round bullets | — | Meters, level pips, energy |

## Shared kit: `apps/web/src/ui/kit/` (built in phase 1 by the kit agent; everyone else imports it)

Barrel: `import { ... } from '@/ui/kit'`.

| Export | Purpose |
|---|---|
| `HudTile` | The Arknights tile. Props: `label: ReactNode`, `sub?: ReactNode`, `icon?: ReactNode`, `art?: ReactNode` (big faded background glyph), `variant?: 'paper' \| 'ink' \| 'play' \| 'ops'`, `size?: 'sm' \| 'md' \| 'lg' \| 'xl'`, `href?: string` (renders `next/link`, `prefetch={false}`), `onClick?`, `disabled?`, `loading?: boolean \| string` (sunk face + ink wash + ink dots + `aria-busy`, label text if string), `badge?: ReactNode` (corner notification badge), `count?: ReactNode` (big number like Arknights sanity), `className?`, `testId?`, plus `aria-*` passthrough via `...rest`. Effects: tilt toward pointer (CSS vars `--mx/--my` set on pointermove), sheen sweep on hover, glow outline, press squash + ripple from the pointer position, `useFeedback` sound. |
| `HudButton` | Compact button with the same feedback (variants `paper \| ink \| play \| ops \| danger \| ghost`, sizes `sm \| md \| lg`, `loading`, `icon`, `href`). Use for every action button in the app instead of `.btn`. Forwards ref. |
| `IconButton` | Round/hex icon-only button (`label` is required: becomes `aria-label`), same feedback. Badge support. |
| `HudPanel` | Slanted, cut-corner panel. Props: `title?`, `tone?: 'glass' \| 'paper'`, `accent?: 'play' \| 'ops' \| 'glow' \| 'cipher'`, `as?` element, `className`, `children`, `actions?` (title-bar right side), `aria-labelledby` handled when `title` given. Entrance animation (`data-enter` stagger via `--i`). |
| `ResourcePill` | Top-bar resource readout: `icon`, `value`, `label` (sr), `max?`, `onPlus?` / `plusHref?` (the "+" button), `tone?`, `testId?`. Value changes animate (count-up + pop + floating delta "+120"). |
| `Badge` | Notification badge (count or "!"), wiggle animation. |
| `Marquee` | Infinite ticker strip (`items: ReactNode[]`, `speed?`), pauses on hover/focus, static under reduced motion. |
| `ScreenFrame` | Layout for non-home screens: full-viewport, renders `TopBar` (Back + Home buttons, title plate with `title` / `kicker`, resource bar), a `backdrop` slot (full-bleed behind everything: Pixi stage or decorative), and `children` (HUD layer). `variant: 'immersive' \| 'menu'`: `menu` dims+blurs the backdrop and centres a big framed panel. Renders the page `<h1>` inside the title plate. |
| `MenuSheet` | Modal overlay menu (for "How it works", settings, etc.): `open`, `onClose`, `title`, `tabs?: {id,label,icon}[]` + `activeTab`/`onTab`, focus trap, Esc closes, returns focus, scrim click closes, enter/exit animation. `role="dialog"` + `aria-modal`. |
| `LoadingMice` | Inline-SVG mouse digging with a pickaxe (CSS loop) + optional `label`. Used in route veil, lazy fallbacks, async waits. |
| `Spinner` | Small inline spinner for buttons. |
| `useFeedback()` | `{ press(kind?: 'tap' \| 'confirm' \| 'back' \| 'deny'), hover() }`: plays `uiClick` via `sfx` with pitch variation per kind, `navigator.vibrate` on coarse pointers, rate-limited. |
| `useCountUp(value)` | Animated number for readouts (respects reduced motion). |
| `shake(el?, strength?)` | Screen/element shake helper (no-op under reduced motion). |
| `ClickBurst` | Mounted once in layout: on every `pointerdown` anywhere spawns a small ink-and-lantern star burst + ring at the pointer (pooled DOM nodes, transform/opacity only, disabled under reduced motion/low power). |
| `RouteVeil` | Mounted once in layout: intercepts same-origin link clicks (and `router.push` via an exported `navigate(href)` helper) to show a top progress bar immediately and, if the route takes > 150 ms, a diagonal shutter wipe with `LoadingMice`; plays the shutter-open when the new pathname renders. Never blocks keyboard focus; `aria-live` announces "Loading <page>". |

Kit agent also owns: `app/layout.tsx` (fonts, mounts ClickBurst/RouteVeil/new HUD), `app/globals.css` (tokens,
base reset for full-screen app: `body` no longer a paper document; `.btn` legacy class restyled to match HudButton so
untouched markup still looks right), `app/loading.tsx` + `app/template.tsx` if used, `src/ui/hud/*` (the global HUD),
`src/ui/common/*` (ToastRegion restyle as game toasts sliding from top-right with icon + progress bar).

### Global HUD (src/ui/hud) after the revision

- On `/` the HUD **does not render its own chrome** (Home composes `PlayerPlate`, `ResourceBar`, `SystemButtons`
  exported from `src/ui/hud`), but the skip link, raid notice and the More/Settings plumbing still work.
- On other routes `ScreenFrame` shows the top bar. The old sticky header + bottom tab bar go away. Phones: top bar
  (Back, Home, title, compact resources, More); the More sheet (dialog "Your burrow") holds full stats, time skip,
  observer switch and Settings, exactly like before functionally.
- Export from `src/ui/hud/index.ts`: `Hud` (layout-level pieces: skip link, notice), `ResourceBar` (pantry, vault,
  energy, trophies with test ids `hud-pantry`, `hud-vault`, `hud-trophies`, `hud-clock`), `PlayerPlate`
  (mascot avatar, league, trophies ring), `SystemButtons` (Settings gear, observer switch, time skip +1h/Sleep 8h
  in mock mode, More on phones). Exactly one instance of each test id per page.

## Ownership (avoid edit conflicts: only touch your files; ask via your final report if you need a kit change)

| Agent | Owns |
|---|---|
| kit + shell (phase 1) | `src/ui/kit/**`, `src/ui/hud/**`, `src/ui/common/**`, `app/layout.tsx`, `app/globals.css`, `app/template.tsx`, `app/loading.tsx`, `src/ui/Wordmark.tsx`, `src/ui/icons.tsx` (may add icons) |
| splash (phase 1) | `src/scene/splash/**`, `src/art/parts/pickaxe.ts` (new), may add a pickaxe prop to `src/art/Mouse.ts` without changing existing behaviour |
| home (phase 2) | `app/page.tsx`, `src/ui/home/**`, `src/copy.ts` (additive only) |
| burrow (phase 2) | `app/burrow/**`, `src/ui/burrow/**`, `src/ui/seal/**`, `src/ui/scene/**` |
| raid (phase 2) | `app/raid/**`, `src/ui/raid/**`, `src/ui/replay/**` |
| menus (phase 2) | `app/upgrades/**`, `app/log/**`, `src/ui/upgrades/**`, `src/ui/log/**`, `src/ui/audio/**` |
| verifier (phase 3+) | anything, incl. `e2e/**` |

`/dev/*` pages: keep working; they may inherit new globals but need no redesign.

## Working rules for agents

- Shared working tree, other agents edit in parallel: **never** `git checkout/stash/reset`, never reformat files you
  don't own, never commit.
- A dev server runs at **http://localhost:3200** (`next dev`, hot reload). Use it for screenshots: write throwaway
  Playwright scripts in the session scratchpad (not in the repo) using `@playwright/test`'s `chromium` from
  `apps/web/node_modules` (run with `node` from `apps/web` so resolution works, or use an absolute require path).
  Check desktop 1440×900, 1280×800, and phone 390×844. Look at your screenshots and iterate until it looks great.
- Do **not** run `next build`, `pnpm shots` or the Playwright e2e suite in phase 2 (shared `.next`; the verifier
  does it). Do run `pnpm --filter @squeakeasy/web typecheck`, `lint`, and `vitest run <your tests>`; errors in
  files you don't own that are caused by another agent mid-edit: ignore and mention.
- Keep comments in the existing style (short, explain why, reference SPEC sections).

## Kit usage notes (from kit agent)

Showcase of every component and state: `/dev/kit` (immersive frame) and `/dev/kit?menu=1` (menu frame).

### Imports

```ts
import { HudTile, HudButton, IconButton, HudPanel, ResourcePill, Badge, Marquee, ScreenFrame, MenuSheet,
  HudTabs, tabPanelProps, LoadingMice, Spinner, useFeedback, useCountUp, shake, navigate, goBack } from '@/ui/kit';
import { PlayerPlate, ResourceBar, SystemButtons } from '@/ui/hud';
import { PlayIcon, ArrowBackIcon, PlusIcon, CrossIcon, MoonIcon, FastForwardIcon, InfoIcon } from '@/ui/icons'; // new HUD glyphs
```

### ScreenFrame (every screen but Home)

ScreenFrame renders the page's single `<main id="main">` and the `<h1>` (in the top bar's title plate), so a page
must **not** render its own `<main>` or `<h1>`. The top bar carries Back, Home ("Squeakeasy home"), the resources
(`hud`, `hud-pantry`, `hud-vault`, `hud-energy`, `hud-trophies`), the quick nav (`nav` "Main": My burrow / Raid /
Upgrades / Chain log, `nav-report-pill` on My burrow), clock (`hud-clock`, `hud-shutters`), +1h / Sleep 8h, the
observer switch and Settings. Phones: Back, Home, title, More in a row; resource strip under it; the rest in the
"Your burrow" dialog.

```tsx
// app/upgrades/page.tsx (server component is fine; ScreenFrame is a client component)
export default function UpgradesPage() {
  return (
    <ScreenFrame title="Upgrades" kicker="Workshop" variant="menu" tabs={<HudTabs … />}>
      <UpgradesView />
    </ScreenFrame>
  );
}

// immersive: the backdrop is a fixed full-viewport box; make your stage width/height 100%.
<ScreenFrame title="My burrow" variant="immersive" backdrop={<BurrowStage />}>
  <HudPanel title="Bank" tone="glass" enter={1}>…</HudPanel>
</ScreenFrame>
```

- Immersive HUD layer (`children`) has `pointer-events: none` with `> *` set back to `auto`, so clicks reach the
  stage between panels. A full-size wrapper of your own would block the stage: give it `pointer-events: none` too.
- The layer is padded by `var(--hud-top-h)` (TopBar measures itself and publishes it on `<html>`). Use it for your
  own fixed/absolute HUD panels: `top: calc(var(--hud-top-h) + 12px)`.
- Menu variant: dims + blurs the backdrop, centres a framed paper panel (ink text, `--focus-ring` ink inside) with a
  red X ("Close menu", goes back). `tabs` sits on the panel's top edge; wrap the content in
  `<div {...tabPanelProps(prefix, active)}>` when you pass `HudTabs`.
- Extra props: `actions` (top bar, after the title), `back={false}`, `close={false}`, `bodyClassName`, `testId`.
- `shake()` with no argument shakes the current screen (`[data-shake-root]` = the frame's main).

### HudTile / HudButton / IconButton

```tsx
<HudTile variant="play" size="xl" label="Raid" sub="1 energy · pick a target" icon={<PlayIcon />}
  art={<RaidTabIcon />} href="/raid" badge={<Badge tone="glow">5</Badge>} style={{ '--i': 2 } as CSSProperties} />
<HudTile variant="paper" size="md" label="Energy" count={5} countLabel="Energy / 5" index="01" />
<HudButton variant="play" size="lg" icon={<PlayIcon />} loading={busy && 'Launching…'} onClick={launch}>
  Launch raid · 1 energy
</HudButton>
<IconButton label="Settings" icon={<GearIcon />} variant="ink" badge={<Badge>2</Badge>} />
```

- Tiles are `width: 100%` + flex column: size them with the grid/flex container. They enter with a staggered
  slide (`--i` CSS var × 70 ms); set `style={{ '--i': n }}`.
- `loading` keeps the accessible name (label stays in the DOM at opacity 0) and sets `aria-busy` +
  `aria-disabled`; clicks are swallowed with a "deny" sound. A string shows as the visible caption only.
- `disabled` tiles/buttons render a native disabled `<button>`, even with `href`.
- Sounds: `sound` prop (`'tap' | 'confirm' | 'back' | 'deny' | false`); play variant defaults to `confirm`,
  danger to `deny`. Keyboard activation plays it too.
- Extra over the contract: HudTile `countLabel`, `index`, `title`, `type`; HudButton `iconEnd`, `block`; IconButton
  `shape: 'round' | 'hex'`, `size`, `tooltip`, `tipSide`, `loading`. IconButton's `badge` is aria-hidden (put the
  info in `label`). Variants: HudButton `paper|ink|play|ops|danger|ghost`; IconButton `paper|ink|play|ops|danger`.
- Badge counts paint via CSS `attr()` with an sr-only copy (keeps axe label-content-name-mismatch clean).
  `Badge` props: `tone: 'alert'|'glow'|'ink'`, `srLabel`, `wiggle`, `testId`.

### HudPanel

`<HudPanel title="Bank" kicker="Vault" tone="glass|paper" accent="glow|play|ops|cipher" actions={…} enter={1}>`.
No clip-path (dropdowns may overflow). `titleAs` picks h2/h3/h4; `enter={false}` disables the entrance.
Glass panels set `--fg-soft` so legacy `.muted` text inside stays readable.

### MenuSheet

```tsx
<MenuSheet open={open} onClose={() => setOpen(false)} title="How it works" kicker="Squeakeasy"
  tabs={[{ id: 'loop', label: 'The loop', icon: <InfoIcon /> }]} activeTab={tab} onTab={setTab}
  footer={<HudButton variant="play" onClick={() => setOpen(false)}>Got it</HudButton>}>
  …
</MenuSheet>
```

Portal to `<body>`, `role="dialog"` named by the title, focus trap, Escape / scrim / X ("Close", override with
`closeLabel`) close it, focus returns to the opener, page scroll locked. `size="md"` for narrow ones. Phones: bottom sheet.

### Home: PlayerPlate / ResourceBar / SystemButtons

Home has no ScreenFrame; it places the pieces itself and must render its own `<main id="main">` and `<h1>`.

```tsx
<main id="main" className={styles.home}>
  <PlayerPlate />                         {/* mascot + trophy ring, league, name; no test ids */}
  <ResourceBar />                         {/* test ids hud, hud-pantry, hud-vault, hud-energy, hud-trophies */}
  <SystemButtons layout="column" />       {/* hud-clock, hud-shutters, +1h, Sleep 8h, observer, Settings; More on phones */}
  …tiles…
</main>
```

- Mounting `ResourceBar` (or `ScreenFrame`) registers the page as owning the HUD; until something registers, the
  layout's `Hud` shows a **fallback top bar** (static, no title) so unmigrated pages and `/dev/*` keep every test id.
- `QuickNav` (the "Main" nav with `nav-report-pill`) is only in the TopBar. Home's own burrow tile should carry
  `<Badge testId="nav-report-pill" srLabel="(new raid report)" />` when `state.reportUnseen`, so the pill id exists
  on `/` too.
- `useHudState()` (from `@/ui/hud`) = the player snapshot the HUD shows (honours `hudHold` during replays).

### Global behaviour you get for free

- `ClickBurst` on every pointerdown; `RouteVeil` on every same-origin link click (top bar at once, shutters +
  digging mouse after 150 ms, opens on arrival). For programmatic navigation use `navigate(href)` instead of
  `router.push`, and `goBack()` for back (history if there is in-app history, else `/`). Opt a link out with
  `data-no-veil`.
- `app/loading.tsx` shows `LoadingMice` while a route segment loads.
- Toasts (`useGame.say`) are now game toasts top-right under the bar (full width on phones), testid `toast` kept.
- Raid notice: fixed bottom-left banner (`raid-notice`, link "See the report", plus "Dismiss raid notice").
- `<html data-power="low">` is set in low power: globals.css drops every `backdrop-filter`; use the attribute to
  switch off your own expensive effects in CSS. `<html data-motion="reduce">` as before.

### Tokens and legacy classes

- All contract tokens are on `:root`, plus `--hud-text-soft` (soft paper text on glass, 9.6:1), `--ops-mid` (lightest
  blue that carries small paper text), `--danger` (#c4352b, fill for paper/white text; `--bad` stays for damage),
  `--cut` (chamfer), `--hud-top-h`, and the `.display` utility class (Lilita One).
- `body` is dark ink with paper text and `--focus-ring: paper`. Paper surfaces (`.card`, `.page`, paper panels, menu
  body) set `--focus-ring: var(--ui-ink)` and ink text. Legacy `.page` is now a framed paper panel; `.btn`, `.card`,
  `.badge`, `.stage` are restyled; `.muted`/`.lede` follow `--fg-soft`.
- `--bottom-nav-h` is `0px` everywhere (no bottom tab bar).

## Theming (light / dark / auto)

Foundation built by the theme foundation agent. Read this before converting a screen.

### How it works

- Setting: `theme: 'auto' | 'light' | 'dark'` in the store (`useGame`), default `'auto'`, persisted in the
  `squeakeasy.settings` localStorage object (invalid or missing values become `'auto'`). `selectTheme` reads it,
  `setTheme` writes it. Players change it in Settings ("Theme" fieldset: radios "Auto (match device)", "Light", "Dark").
- Painted theme: `<html data-theme="light|dark">` + `color-scheme`. An inline blocking script in `app/layout.tsx`
  (`THEME_INIT_SCRIPT` from `src/ui/kit/themeCore.ts`) sets it before first paint (no flash). `useThemeSync()`
  (mounted by the layout's `Hud`) keeps it in step with the store and, under `'auto'`, follows OS changes live.
- Browser tint: the same script creates and owns `<meta name="theme-color">` (`THEME_COLOR` in `themeCore.ts`).
  Don't add `themeColor` to Next's `viewport` export: React 19 matches hoisted metas by `content`, so retinting a
  React-rendered meta before hydration makes React add a second, stale one.
- `switchTheme(setting, originEl)` (from `@/ui/kit`) is the bold switch: circular reveal from the clicked control
  through `document.startViewTransition`, a quick crossfade where that is missing, instant under reduced motion.
  Use it for any theme control; `setTheme` alone switches with no transition.
- Dark is the default and is exactly the pre-theming look. Light is "daylight burrow": sky/paper backgrounds,
  frosted paper glass, sand chrome; ink outlines and hard ink drop shadows stay in both themes.

### Rules

1. **Theme-dependent colours use the semantic tokens below, never raw hex/rgba.** Ask: "would this colour be
   wrong on a light page?" If yes, it's a token. Colours that are the same in both themes (outline ink, the
   palette, play/ops/danger/glow fills, paper tiles and cards, Pixi art tokens) may stay as existing vars/hex.
2. **Paper surfaces stay paper in both themes** (paper tiles, `.card`, `.page`, `HudPanel tone="paper"`, menu
   body, sheet body, Settings panel): ink text, `--ink-soft`, `--focus-ring: var(--ui-ink)`, palette colours
   (`--vault-deep`, `--cipher-ink`, ...) as before. They also set `color-scheme: light` so native radios,
   checkboxes and scrollbars render light on them; do the same on your own paper surfaces.
3. **Text on the page / glass / chrome** uses `--text` / `--text-soft`, and for reserved colours the text tokens:
   gold numbers `--loot-text`, encryption text `--cipher-text`, damage/bad `--bad-text`, good/up `--good-text`.
   All are >= 4.5:1 on `--bg`, `--panel-glass`, `--surface-1..3` and the darkest stop of `--surface-tile` in
   both themes. Fills of reserved colours (gold coins, teal padlocks, trap red) stay the palette vars.
4. **Focus ring**: `--focus-ring` is paper in dark, ink in light at `:root`. Glass/chrome containers set
   `--focus-ring: var(--text)`; paper containers set `--focus-ring: var(--ui-ink)`.
5. **Kit variants**: `HudTile`/`HudButton`/`IconButton` `variant="ink"` (and HudButton `ghost`) are the themed
   chrome (ink in dark, sand + ink text in light); `paper`, `play`, `ops`, `danger` look the same in both.
   `HudPanel tone="glass"` is themed; `tone="paper"` is not. `Marquee tone="ink"` is themed. `LoadingMice`
   default `tone="auto"` follows `--text`; `tone="paper"` now means "fixed paper, for surfaces dark in both".
6. Legacy `--hud-ink`, `--hud-glass`, `--hud-glass-soft`, `--hud-line`, `--hud-text-soft` are **dark-only and
   theme-invariant** (kept so unconverted code doesn't break). Convert them (see cheat sheet); don't add new uses.
7. `body` already paints `--bg-grad`; `html` paints `--bg`. Full-bleed screen backgrounds should use
   `--backdrop` + `--backdrop-strata` (ScreenFrame's default backdrop does) or their own light/dark tokens.
8. Need a new theme-dependent colour? Add a token to **both** theme blocks in `app/globals.css` (ask the
   foundation owner via your report) instead of `:global([data-theme='light'])` overrides in a module.
   If you must, key overrides on `:root[data-theme='light']` (never on `prefers-color-scheme`: the player's
   setting wins over the OS).

### Reading the theme in JS / Pixi

```ts
import { useResolvedTheme, currentTheme, switchTheme } from '@/ui/kit';
const theme = useResolvedTheme();            // 'light' | 'dark', live (server/hydration: 'dark', then real)
useEffect(() => { scene?.setTheme(theme); }, [scene, theme]);   // Pixi: re-tint on change, don't rebuild
currentTheme();                               // non-React, read at call time
getComputedStyle(document.documentElement).getPropertyValue('--bg');  // a token's value right now
```

Pixi stages: the art itself (soil, mice, traps, gold, cipher) keeps its tokens in both themes (SPEC §7.2);
only the scene's *environment* reacts (sky/background clear colour, ambient light/vignette, fog tint over the
backdrop, UI-ish overlays drawn in Pixi). React to `useResolvedTheme()` by updating colours/tints in place (no
re-create, no flash), and never animate the change when reduced motion is on. Canvas `backgroundAlpha: 0` lets
`--bg`/the backdrop show through where that's simpler.

### Token table (`app/globals.css`)

| Token | Intent | Dark (default) | Light |
|---|---|---|---|
| `--bg` / `--bg-rgb` | page colour (solid) / as `r, g, b` for `rgba(var(--bg-rgb), a)` | `#1d120d` / `29, 18, 13` | `#f6e7c8` / `246, 231, 200` |
| `--bg-grad` | body background stack | lantern glow + soil + hatch on `#1d120d` | daylight + soil glow + hatch + paper grain on `#fbefd6 → #efd6a8` |
| `--text` / `--text-rgb` | text + icons on page / glass / chrome; hairlines as `rgba(var(--text-rgb), a)` | `#fbf4e6` / `251, 244, 230` | `#2b1a14` / `43, 26, 20` |
| `--text-soft` | secondary text on page / glass / chrome | `#d9cbb6` (9.5:1+) | `#5e4637` (5.4:1+) |
| `--text-on-accent` | text on play / glow / paper fills | `#2b1a14` | `#2b1a14` |
| `--text-inverse` | text on a chip filled with `--text` | `#2b1a14` | `#fbf4e6` |
| `--loot-text` | gold numbers on page/glass/chrome (SPEC gold) | `#fff1b0` | `#744c00` |
| `--cipher-text` | encryption text on page/glass/chrome | `#dcf6f1` | `#0d4a43` |
| `--bad-text` | damage / loss text | `#ffb4aa` | `#9c2219` |
| `--good-text` | gain / success text | `#c8efa8` | `#285e18` |
| `--surface-1/2/3` | chrome solids, deepest → raised | `#1d120d` `#33221a` `#4b3227` | `#ecd6ab` `#f6e6c6` `#fffaf0` |
| `--surface-grad` | chrome button / tab fill (180°) | `#4b3227 → #2f1e16 → #20130d` | `#fffaf0 → #f6e6c6 → #e9cf9f` |
| `--surface-tile` | chrome tile fill (160°) | `#3d2920 → #25160f → #1a0f0a` | `#fdf0d6 → #f1dcb2 → #e5c793` |
| `--surface-socket` | round chrome socket (radial) | `#5a3e31 → #2c1c15 → #1a0f0a` | `#fffdf6 → #f3e0bb → #e2c48f` |
| `--surface-medal` | icon medallion (radial) | `#4b3227 → #1d120d` | `#fffdf6 → #efd9ae` |
| `--surface-edge` | chrome button edge | `#7a5c49 → #3a261d → #0b0604` | `#2b1a14` |
| `--surface-inset` | chrome fill inner box-shadow | paper hairline + dark bottom | white top + brown bottom |
| `--surface-shade` | bottom inner shade | `rgba(0,0,0,.3)` | `rgba(125,80,56,.2)` |
| `--surface-sheen` | hover sheen on chrome | `rgba(255,236,190,.32)` | `rgba(255,255,255,.75)` |
| `--surface-accent` / `-tip` | accent bar on chrome tiles | `--glow` / paper | ink / `--glow` |
| `--surface-emboss` | text-shadow for display labels on chrome | `0 3px 0 rgba(0,0,0,.35)` | `0 2px 0 rgba(255,255,255,.7)` |
| `--text-emboss` | text-shadow for readout numbers on glass | `0 2px 0 #0b0604` | `0 2px 0 rgba(255,255,255,.8)` |
| `--panel-glass` / `-soft` | frosted HUD glass | `rgba(29,18,13,.78)` / `.55` | `rgba(251,244,230,.88)` / `.62` |
| `--panel-sheen` | top tint on glass (`linear-gradient(180deg, var(--panel-sheen), transparent 70px)`) | `rgba(255,236,190,.07)` | `rgba(255,255,255,.7)` |
| `--panel-line` / `-strong` | hairline borders on glass | paper .18 / .22 | ink .16 / .24 |
| `--ghost-fill` | see-through button fill | `rgba(29,18,13,.35)` | `rgba(255,250,240,.9)` |
| `--halo` | thin light ring round medals / switches | paper .25 | white .75 |
| `--bezel` | frame round menu panels / sheets | glow hatch on `#3d2920 → #1d120d` | ink hatch on caramel `#f4dcab → #dcb47a` |
| `--bar-fade` / `-strong` / `--bar-solid` | top bar over the stage / phones / fallback bar | ink fades | sky fades (denser) |
| `--scrim` / `--scrim-soft` / `--dim` | modal scrim / light scrim / menu-screen dim | ink | warm caramel-brown, lighter |
| `--scrim-saturate` | backdrop `saturate()` under the MenuSheet scrim and menu dim (`saturate(var(--scrim-saturate, 0.8))`) | unset: each scrim keeps its own 0.8 / 0.85 | `1.1` (keeps the warm page under the scrim from going grey-mauve) |
| `--shadow-ink` | hard drop shadow + darkest outline | `#0b0604` | `#2b1a14` |
| `--shadow-rgb` / `--shadow-soft` | ambient blur shadow (`rgba(var(--shadow-rgb), a)` keeps each place's alpha) | `0, 0, 0` / `.45` | `110, 72, 44` / `.3` |
| `--focus-ring` | default ring on the page | paper | ink |
| `--alert-surface` / `--alert-line` | danger-tinted banner (raid notice) | `#3a1410 → #1d120d` + red hatch / pink line | `#fbd8d0 → paper` + red hatch / red line |
| `--backdrop` / `--backdrop-strata` | default screen backdrop + strata | soil + lantern | sunlit sand + soil specks |
| `--beam-rgb` / `--mote-rgb` | light shafts / dust | lantern / lantern-cream | white / warm white |
| `--vignette` | screen vignette | `rgba(8,4,2,.7)` edges | `rgba(125,80,56,.3)` edges |
| `--shutter` | route shutters | ink | sand |

### Cheat sheet: raw colour → token

Applies on the page / glass / chrome. On paper surfaces leave the ink/paper palette as it is.

| Was | Becomes |
|---|---|
| `color: var(--ui-paper)` (text on dark chrome/glass) | `color: var(--text)` |
| `var(--hud-text-soft)`, `#d9cbb6`, `--fg-soft: var(--hud-text-soft)` | `var(--text-soft)` |
| `var(--hud-glass)`, `rgba(29, 18, 13, 0.7–0.85)` | `var(--panel-glass)` |
| `var(--hud-glass-soft)`, `rgba(29, 18, 13, 0.4–0.6)` | `var(--panel-glass-soft)` |
| `var(--hud-line)`, `rgba(251, 244, 230, a)` borders/hairlines/dots | `var(--panel-line)` / `--panel-line-strong`, or `rgba(var(--text-rgb), a)` |
| `var(--hud-ink)`, `#1d120d` as a background | `var(--bg)` (page) or `var(--surface-1)` (chrome) |
| `#2a1c16`, `#2f1e16`, `#33221a`, `#3a261d`, `#3d2920` chrome fills | `var(--surface-2)`; gradients: `var(--surface-grad)` / `var(--surface-tile)` |
| `#4a3127`, `#4b3227` raised chrome | `var(--surface-3)` |
| `radial-gradient(… #4b3227, #1d120d …)` medals | `var(--surface-medal)` |
| `#0b0604`, `#050302`, `#120a06` hard shadows / outline rings (`0 Npx 0 #0b0604`) | `var(--shadow-ink)` |
| `rgba(0, 0, 0, a)` big blur shadows | `rgba(var(--shadow-rgb), a)` |
| `rgba(11, 6, 4, a)` dims / scrims | `var(--scrim)` / `var(--scrim-soft)` / `var(--dim)`, or `rgba(var(--bg-rgb), a)` for fades into the page |
| `text-shadow: 0 2px 0 #0b0604` on glass numbers | `var(--text-emboss)` |
| `text-shadow: 0 3px 0 rgba(0,0,0,.35)` on chrome labels | `var(--surface-emboss)` |
| `color: var(--vault-light)` / `#fff1b0` / `#ffe7a3` gold text on dark | `var(--loot-text)` |
| `color: var(--cipher-wash)` / `var(--cipher)` / `var(--fog)` teal text on dark | `var(--cipher-text)` |
| `color: #ffb4aa` / `#ffb4ab` / `var(--trap-red)` / `var(--bad)` text on dark | `var(--bad-text)` |
| `color: var(--play-light)` / `var(--good)` text on dark | `var(--good-text)` |
| `--focus-ring: var(--ui-paper)` on a chrome/glass container | `--focus-ring: var(--text)` |
| `rgba(255, 236, 190, a)` sheen on chrome | `var(--surface-sheen)` |
| `rgba(255, 210, 122, a)` lantern glows / hatch, `var(--glow)` | keep (lantern glow reads on both) |
| `#000` in `mask-image`, `#fff` highlight on fills, ops/play/danger shades, `#0e1a3d` ops edge | keep (theme-invariant) |
| SVG presentation attributes (`stroke="rgba(251,244,230,.18)"`) | move to a CSS class using the token (vars don't work in attributes) |

### Checking your work

Screens must look right in both themes at 1440×900 and 390×844 with axe at zero. In Playwright, pick the theme
before load with `ctx.addInitScript(() => localStorage.setItem('squeakeasy.settings', JSON.stringify({ theme: 'light' })))`
(or leave `'auto'` and use `page.emulateMedia({ colorScheme })`). `/dev/kit` has a Theme panel (Auto / Light /
Dark plus toast triggers) for eyeballing every kit component.

Cinema bars: both replays (raid and the burrow's defense replay) use black letterbox bars in dark and caramel
bars with an ink rule and ink text in light (`--raid-letterbox*` in `raid.module.css`, `--lb-*` in `burrow.module.css`).

e2e: both Playwright configs pin `colorScheme: 'dark'` (the reference look, and what `docs/shots` shows).
`e2e/theme.spec.ts` covers the setting, Auto following the device live, no flash before hydration and a clean
console in both themes; `e2e/m7-a11y.spec.ts` runs its full axe walk in dark and in light, desktop and phone.
