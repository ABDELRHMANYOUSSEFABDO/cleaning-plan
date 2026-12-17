import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { makeStyles } from '@/theme/ThemeProvider';
import { Text } from './Text';

export function Card({
  children,
  style,
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
}) {
  const s = useStyles();
  return <View style={[s.card, padded && s.padded, style]}>{children}</View>;
}

export function CardHeader({ title, right, subtitle }: { title: string; subtitle?: string; right?: ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.header}>
      <View style={{ flex: 1 }}>
        <Text variant="heading">{title}</Text>
        {subtitle ? (
          <Text variant="caption" color="textMuted" style={{ marginTop: 2 }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  card: {
    backgroundColor: t.colors.surface,
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  padded: { padding: t.spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: t.spacing.md, gap: t.spacing.md },
}));
