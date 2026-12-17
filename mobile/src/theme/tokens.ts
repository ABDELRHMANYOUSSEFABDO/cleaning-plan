/**
 * Design tokens — every colour, size and font in the app comes from here.
 *
 * Identity: "proof of clean". Cool mineral surfaces, deep ink for actions and
 * one fresh mint signal for anything confirmed. Status colours are reserved:
 * amber = due, red = overdue, indigo = later today. Times and proof ids are set
 * in a monospace face so they read like a receipt.
 */

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  /** Ink — primary actions. */
  primary: string;
  primaryPressed: string;
  primaryMuted: string;
  onPrimary: string;
  /** Signal orange — live state, progress, active tab. */
  accent: string;
  accentMuted: string;
  /** Orange dark enough for small text (WCAG AA on surface). */
  accentText: string;
  onAccent: string;
  success: string;
  successMuted: string;
  warning: string;
  warningMuted: string;
  danger: string;
  dangerMuted: string;
  info: string;
  infoMuted: string;
  skeleton: string;
  overlay: string;
}

const light: ThemeColors = {
  background: '#EEF2EF',
  surface: '#FFFFFF',
  surfaceMuted: '#E4EAE6',
  border: '#D6DFD9',
  text: '#0D1915',
  textMuted: '#4F625A',
  textSubtle: '#8A9B94',
  primary: '#0D1915',
  primaryPressed: '#000000',
  primaryMuted: '#DCE5E0',
  onPrimary: '#FFFFFF',
  accent: '#00C389',
  accentMuted: '#D3F5E8',
  accentText: '#00805A',
  onAccent: '#03140E',
  success: '#00805A',
  successMuted: '#D3F5E8',
  warning: '#B26B00',
  warningMuted: '#FCEFD6',
  danger: '#D42A3A',
  dangerMuted: '#FCE3E5',
  info: '#3A55D9',
  infoMuted: '#E4E9FD',
  skeleton: '#DEE5E1',
  overlay: 'rgba(13,25,21,0.55)',
};

const dark: ThemeColors = {
  background: '#070F0C',
  surface: '#0F1A16',
  surfaceMuted: '#16241F',
  border: '#22332C',
  text: '#E6F1EC',
  textMuted: '#93A8A0',
  textSubtle: '#5D7068',
  primary: '#E6F1EC',
  primaryPressed: '#FFFFFF',
  primaryMuted: '#1C2B25',
  onPrimary: '#070F0C',
  accent: '#2EE6AE',
  accentMuted: '#0B3327',
  accentText: '#5EF0C2',
  onAccent: '#03140E',
  success: '#5EF0C2',
  successMuted: '#0B3327',
  warning: '#F7B84B',
  warningMuted: '#2E220B',
  danger: '#FF6B76',
  dangerMuted: '#3A1418',
  info: '#8CA0FF',
  infoMuted: '#151D3D',
  skeleton: '#16241F',
  overlay: 'rgba(0,0,0,0.65)',
};

export const palettes = { light, dark } as const;

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 20, xl: 26, pill: 999 } as const;

const latinFonts = {
  display: 'BricolageGrotesque_700Bold',
  displayHeavy: 'BricolageGrotesque_800ExtraBold',
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
  bold: 'Geist_700Bold',
  mono: 'GeistMono_500Medium',
  monoBold: 'GeistMono_600SemiBold',
  monoLight: 'GeistMono_300Light',
};

const arabicFonts: typeof latinFonts = {
  display: 'IBMPlexSansArabic_700Bold',
  displayHeavy: 'IBMPlexSansArabic_700Bold',
  regular: 'IBMPlexSansArabic_400Regular',
  medium: 'IBMPlexSansArabic_500Medium',
  semibold: 'IBMPlexSansArabic_600SemiBold',
  bold: 'IBMPlexSansArabic_700Bold',
  // Digits stay monospace in both languages.
  mono: 'GeistMono_500Medium',
  monoBold: 'GeistMono_600SemiBold',
  monoLight: 'GeistMono_300Light',
};

export type Fonts = typeof latinFonts;

function makeTypography(f: Fonts, arabic: boolean) {
  // Negative tracking breaks Arabic letter joining; Arabic also needs taller lines.
  const track = (v: number) => (arabic ? 0 : v);
  const lh = (v: number) => (arabic ? Math.round(v * 1.18) : v);
  return {
    display: { fontFamily: f.monoBold, fontSize: 46, lineHeight: 52, letterSpacing: -1.5 },
    title: { fontFamily: f.display, fontSize: 26, lineHeight: lh(31), letterSpacing: track(-0.6) },
    heading: { fontFamily: f.semibold, fontSize: 17, lineHeight: lh(22), letterSpacing: track(-0.2) },
    body: { fontFamily: f.regular, fontSize: 15, lineHeight: lh(21) },
    bodyStrong: { fontFamily: f.semibold, fontSize: 15, lineHeight: lh(21) },
    label: { fontFamily: f.medium, fontSize: 13, lineHeight: lh(18) },
    caption: { fontFamily: f.regular, fontSize: 12, lineHeight: lh(16) },
    overline: {
      fontFamily: arabic ? f.semibold : f.monoBold,
      fontSize: arabic ? 12 : 11,
      lineHeight: lh(14),
      letterSpacing: track(1),
      textTransform: 'uppercase' as const,
    },
    timer: { fontFamily: f.monoLight, fontSize: 46, lineHeight: 54, letterSpacing: -2 },
    mono: { fontFamily: f.mono, fontSize: 15, lineHeight: 20 },
    monoStrong: { fontFamily: f.monoBold, fontSize: 15, lineHeight: 20 },
  };
}

export type Typography = ReturnType<typeof makeTypography>;
export type TypographyVariant = keyof Typography;

export interface Theme {
  scheme: 'light' | 'dark';
  colors: ThemeColors;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: Typography;
  fonts: Fonts;
}

export const makeTheme = (scheme: 'light' | 'dark', arabic = false): Theme => {
  const fonts = arabic ? arabicFonts : latinFonts;
  return { scheme, colors: palettes[scheme], spacing, radius, typography: makeTypography(fonts, arabic), fonts };
};
