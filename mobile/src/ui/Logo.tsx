import Svg, { Path } from 'react-native-svg';
import { useTheme } from '@/theme/ThemeProvider';

/** Brand mark: an ink tile, four scan-reticle corners and a mint check — "scanned, proven". */
export function Logo({ size = 44 }: { size?: number }) {
  const t = useTheme();
  const tile = t.scheme === 'dark' ? '#E6F1EC' : '#0D1915';
  const corner = t.scheme === 'dark' ? '#0D1915' : '#FFFFFF';
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityLabel="Cleaning Plan">
      <Path d="M18 0h28a18 18 0 0 1 18 18v28a18 18 0 0 1-18 18H18A18 18 0 0 1 0 46V18A18 18 0 0 1 18 0z" fill={tile} />
      <Path
        d="M14 24v-6a4 4 0 0 1 4-4h6M40 14h6a4 4 0 0 1 4 4v6M50 40v6a4 4 0 0 1-4 4h-6M24 50h-6a4 4 0 0 1-4-4v-6"
        stroke={corner}
        strokeOpacity={0.55}
        strokeWidth={4}
        strokeLinecap="round"
        fill="none"
      />
      <Path d="M22.5 32.5l6.5 6.5 13-14" stroke={t.colors.accent} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}
