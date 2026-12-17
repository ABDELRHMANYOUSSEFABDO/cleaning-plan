import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'react-native';
import { Pressable, View } from 'react-native';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { useToneColors, type Tone } from './Badge';
import { Text } from './Text';

export function Avatar({ name, uri, size = 44 }: { name: string; uri?: string | null; size?: number }) {
  const t = useTheme();
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  if (uri) {
    return (
      <Image
        source={{ uri }}
        accessibilityLabel={`${name} avatar`}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.colors.surfaceMuted }}
      />
    );
  }
  return (
    <View
      accessibilityLabel={`${name} avatar`}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: t.colors.accentMuted,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        allowFontScaling={false}
        style={{ color: t.colors.accentText, fontFamily: t.fonts.monoBold, fontSize: size * 0.34, lineHeight: Math.round(size * 0.46), includeFontPadding: false }}
      >
        {initials}
      </Text>
    </View>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const s = useStyles();
  return (
    <View style={s.segment} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[s.segmentItem, active && s.segmentActive]}
          >
            <Text variant="label" color={active ? 'text' : 'textMuted'} style={active ? s.segmentActiveText : undefined}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Banner({ tone, title, message }: { tone: Tone; title: string; message?: string | null }) {
  const c = useToneColors(tone);
  const s = useStyles();
  const icon = tone === 'danger' ? 'alert-circle' : tone === 'warning' ? 'time' : tone === 'success' ? 'checkmark-circle' : 'information-circle';
  return (
    <View style={[s.banner, { backgroundColor: c.bg }]} accessibilityRole="alert">
      <Ionicons name={icon} size={20} color={c.fg} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" style={{ color: c.fg }}>
          {title}
        </Text>
        {message ? (
          <Text variant="label" style={{ color: c.fg, marginTop: 2, opacity: 0.9 }}>
            {message}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function Divider() {
  const t = useTheme();
  return <View style={{ height: 1, backgroundColor: t.colors.border }} />;
}

const useStyles = makeStyles((t) => ({
  segment: {
    flexDirection: 'row',
    backgroundColor: t.colors.surfaceMuted,
    borderRadius: t.radius.md,
    padding: 3,
  },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: t.radius.sm + 2 },
  segmentActive: {
    backgroundColor: t.colors.surface,
    shadowColor: '#000',
    shadowOpacity: t.scheme === 'light' ? 0.08 : 0,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentActiveText: { fontFamily: t.fonts.semibold },
  banner: { flexDirection: 'row', gap: t.spacing.md, padding: t.spacing.md + 2, borderRadius: t.radius.md, alignItems: 'flex-start' },
}));
