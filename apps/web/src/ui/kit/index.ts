// "Burrow Ops" HUD kit (docs/ui-revision.md "Shared kit"). Import from '@/ui/kit'.
// Files inside src/ui/hud import kit files directly (not this barrel) to keep the graph acyclic.
export { HudTile, type HudTileProps, type TileVariant, type TileSize } from './HudTile';
export { HudButton, type HudButtonProps, type ButtonVariant } from './HudButton';
export { IconButton, type IconButtonProps } from './IconButton';
export { InfoTip, type InfoTipProps } from './InfoTip';
export { HudPanel, type HudPanelProps } from './HudPanel';
export { ResourcePill, type ResourcePillProps } from './ResourcePill';
export { Badge, type BadgeProps } from './Badge';
export { Marquee, type MarqueeProps } from './Marquee';
export { ScreenFrame, type ScreenFrameProps } from './ScreenFrame';
export { MenuSheet, type MenuSheetProps } from './MenuSheet';
export { HudTabs, tabPanelProps, type HudTab, type HudTabsProps } from './HudTabs';
export { LoadingMice, type LoadingMiceProps } from './LoadingMice';
export { Spinner } from './Spinner';
export { InkDots } from './InkDots';
export { ClickBurst } from './ClickBurst';
export { RouteVeil, navigate, goBack, routeName } from './RouteVeil';
export { useFeedback, shake, motionReduced, lowPower, type FeedbackKind } from './feedback';
export { useCountUp } from './useCountUp';
export { useRegisterChrome } from './chrome';
export { useResolvedTheme, switchTheme, currentTheme, type ResolvedTheme, type ThemeSetting } from './theme';
export { resolveTheme, parseThemeSetting } from './themeCore';
