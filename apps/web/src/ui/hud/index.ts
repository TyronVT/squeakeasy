// Global HUD (docs/ui-revision.md "Global HUD"). Import from '@/ui/hud'.
// Hud: layout-level plumbing (skip link, raid notice, fallback bar). TopBar: what ScreenFrame draws.
// Home composes PlayerPlate + ResourceBar + SystemButtons itself.
export { Hud } from './Hud';
export { TopBar, type TopBarProps } from './TopBar';
export { ResourceBar, type ResourceBarProps } from './ResourceBar';
export { PlayerPlate, type PlayerPlateProps } from './PlayerPlate';
export { SystemButtons, type SystemButtonsProps } from './SystemButtons';
export { QuickNav } from './QuickNav';
export { Settings } from './Settings';
export { useHudState, usePhone } from './useHudState';
