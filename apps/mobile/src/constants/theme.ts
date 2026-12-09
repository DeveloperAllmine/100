/**
 * "100" tasarım sisteminin değerleri (https://claude.ai/artifact/FoGy3BaocotxmrZdyt4fiy).
 * Uygulama yalnızca koyu temada: zemin koyu, renkler üstünde yanan ışıklar.
 */

import { Platform } from 'react-native';

/** Tasarım sisteminin renk token'ları, adlarıyla. */
export const Palette = {
  bg: '#07070c',
  surface: '#12121c',
  surfaceRaised: '#1c1c2a',
  line: '#2a2a3d',
  ink: '#f7f5ff',
  inkMuted: '#a3a1b8',
  /** sky ve ink gibi açık dolguların üstündeki metin */
  onBright: '#0b0b12',
  /** Marka rengi: birincil buton, Başlat, gün kutusu. Üstündeki metin `onViolet`. */
  violet: '#7c4dff',
  onViolet: '#ffffff',
  /** Koyu zeminde mor metin ve ikon (streak ateşi, sayılar); violet bu iş için fazla koyu. */
  lavender: '#b49cff',
  blue: '#3d7bff',
  /** Katılma, ilerleme, seçili sekme, 100. gün */
  sky: '#3dd6ff',
  alert: '#ff6b6b',
  glassFill: 'rgba(22, 22, 34, 0.62)',
  glassStroke: 'rgba(255, 255, 255, 0.14)',
  glassHighlight: 'rgba(255, 255, 255, 0.08)',
} as const;

/** Avatar halkası ve ilerleme çubuğu; gradyan yalnız bu ikisinde. */
export const StreakGradient = (angle: string) => `linear-gradient(${angle}, ${Palette.violet}, ${Palette.blue}, ${Palette.sky})`;

export const Radius = { sm: 10, md: 16, lg: 24, xl: 32, pill: 999 } as const;

const dark = {
  text: Palette.ink,
  background: Palette.bg,
  backgroundElement: Palette.surface,
  backgroundSelected: Palette.surfaceRaised,
  textSecondary: Palette.inkMuted,
};

export const Colors = { light: dark, dark } as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

// The app's typeface. 'rounded' is the original look: rounded numbers and brand, system font for everything else.
// The others restyle all text: 'serif' (New York), 'sans' (SF Pro), 'mono' (SF Mono), 'slab' (Rockwell), 'geometric' (Avenir Next).
// shortcut: slab and geometric are iOS built-ins, Android falls back to its default font; bundle the font file with expo-font if one of them wins.
const DISPLAY_VARIANT = 'rounded' as 'serif' | 'sans' | 'rounded' | 'mono' | 'slab' | 'geometric';
const DisplayFont = { ...Fonts, slab: 'Rockwell', geometric: 'Avenir Next' }[DISPLAY_VARIANT];
/** Font for everything that is not a number or the brand. */
export const TextFont = DISPLAY_VARIANT === 'rounded' ? Fonts.sans : DisplayFont;
// Rockwell draws above its line box and iOS clips it, so it gets headroom.
const styleFor = (fontFamily: string) => (fontSize: number) => ({
  fontFamily,
  fontSize,
  ...(DISPLAY_VARIANT === 'slab' && { paddingTop: Math.ceil(fontSize * 0.2) }),
});
/** Numbers and brand. */
export const display = styleFor(DisplayFont);
/** Headings, buttons and labels. */
export const text = styleFor(TextFont);

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

/** Tam sayfa kutlama ve başlama ekranlarının rengi */
export const Accent = Palette.violet;
