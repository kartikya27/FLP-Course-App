import { CalendarClock, User } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import type { LiveClass } from '../api/types';
import { formatPrice, formatWhen, startsIn } from '../lib/format';
import { Badge } from './Badge';
import { Card } from './Card';
import { colors } from './theme';

export function LiveStatusBadge({ liveClass }: { liveClass: LiveClass }) {
  if (liveClass.status === 'live') return <Badge label="LIVE NOW" tone="live" />;
  if (liveClass.status === 'cancelled') return <Badge label="CANCELLED" tone="danger" />;
  if (liveClass.status === 'ended') return <Badge label="ENDED" tone="neutral" />;
  const when = startsIn(liveClass.startsAt);
  return <Badge label={when ? `STARTS ${when.toUpperCase()}` : 'STARTING'} tone="primary" />;
}

export function LiveClassCard({
  liveClass,
  onPress,
  compact,
}: {
  liveClass: LiveClass;
  onPress: () => void;
  compact?: boolean;
}) {
  const subtitle = liveClass.batch
    ? `Batch · ${liveClass.batch.name}`
    : liveClass.course
    ? liveClass.course.title
    : liveClass.pricePaise !== null
      ? `Standalone class · ${formatPrice(liveClass.pricePaise)}`
      : 'Standalone class';

  return (
    <Card onPress={onPress} accessibilityLabel={liveClass.title} style={[styles.card, compact && styles.compact]}>
      <View style={styles.top}>
        <LiveStatusBadge liveClass={liveClass} />
        {liveClass.hasAccess ? <Badge label={liveClass.batch ? 'YOUR BATCH' : 'BOOKED'} tone="success" /> : null}
      </View>
      <Text numberOfLines={2} style={styles.title}>
        {liveClass.title}
      </Text>
      <Text numberOfLines={1} style={styles.subtitle}>
        {subtitle}
      </Text>
      <View style={styles.row}>
        <CalendarClock size={14} color={colors.muted} />
        <Text style={styles.meta}>{formatWhen(liveClass.startsAt)}</Text>
      </View>
      <View style={styles.row}>
        <User size={14} color={colors.muted} />
        <Text style={styles.meta}>{liveClass.instructorName}</Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, gap: 6, marginBottom: 12 },
  compact: { width: 260, marginBottom: 0 },
  top: { flexDirection: 'row', gap: 6 },
  title: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 2 },
  subtitle: { fontSize: 13, color: colors.textSecondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { fontSize: 13, color: colors.textSecondary },
});
