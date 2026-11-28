import { BookOpen, ChevronRight, LifeBuoy, Radio, Receipt } from 'lucide-react-native';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useMyOrders } from '../../api/hooks';
import type { Order } from '../../api/types';
import { formatIstDateTime, formatPrice, plural } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { Badge } from '../../ui/Badge';
import { Gradient } from '../../ui/Gradient';
import { ListSkeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorView } from '../../ui/StateViews';
import { colors, radius, shadow } from '../../ui/theme';

const statusBadge: Record<Order['status'], { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  paid: { label: 'PAID', tone: 'success' },
  created: { label: 'NOT COMPLETED', tone: 'warning' },
  failed: { label: 'FAILED', tone: 'danger' },
  refunded: { label: 'REFUNDED', tone: 'neutral' },
};

// The first block of the order id, as support would read it out.
const orderNumber = (id: string) => id.replace(/-/g, '').slice(0, 8).toUpperCase();

function OrderCard({ order, onOpen }: { order: Order; onOpen?: () => void }) {
  const badge = statusBadge[order.status];
  const Icon = order.itemType === 'course' ? BookOpen : Radio;
  return (
    <Pressable
      accessibilityRole={onOpen ? 'button' : undefined}
      accessibilityLabel={onOpen ? `Open ${order.itemTitle}` : undefined}
      disabled={!onOpen}
      onPress={onOpen}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.cardTop}>
        <View style={[styles.icon, order.itemType === 'live_class' && styles.liveIcon]}>
          <Icon size={18} color={order.itemType === 'course' ? colors.primary : colors.live} />
        </View>
        <View style={styles.cardText}>
          <Text style={styles.title} numberOfLines={2}>
            {order.itemTitle}
          </Text>
          <Text style={styles.meta}>
            {order.itemType === 'course' ? 'Course' : 'Live class'} ·{' '}
            {formatIstDateTime(order.paidAt ?? order.createdAt)}
          </Text>
        </View>
        <Text style={[styles.amount, order.status !== 'paid' && styles.amountMuted]}>
          {formatPrice(order.amountPaise)}
        </Text>
      </View>
      <View style={styles.cardBottom}>
        <Badge label={badge.label} tone={badge.tone} />
        <View style={styles.orderRight}>
          <Text style={styles.orderId}>Order #{orderNumber(order.id)}</Text>
          {onOpen ? <ChevronRight size={16} color={colors.muted} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

export function OrdersScreen({ navigation }: AppScreenProps<'Orders'>) {
  const orders = useMyOrders();

  if (orders.isPending) {
    return (
      <View style={[styles.fill, styles.list]}>
        <ListSkeleton rows={4} variant="card" />
      </View>
    );
  }
  if (orders.isError) return <ErrorView onRetry={() => orders.refetch()} />;

  const paid = orders.data.filter(o => o.status === 'paid');
  const totalPaise = paid.reduce((sum, o) => sum + o.amountPaise, 0);

  return (
    <FlatList
      style={styles.fill}
      data={orders.data}
      keyExtractor={o => o.id}
      contentContainerStyle={styles.list}
      refreshing={orders.isRefetching}
      onRefresh={() => {
        orders.refetch();
      }}
      ListHeaderComponent={
        orders.data.length ? (
          <Gradient from={colors.primaryDeep} to={colors.primary} style={styles.summary}>
            <Text style={styles.summaryLabel}>Total paid</Text>
            <Text style={styles.summaryValue}>{formatPrice(totalPaise)}</Text>
            <Text style={styles.summaryMeta}>{plural(paid.length, 'paid order')}</Text>
          </Gradient>
        ) : undefined
      }
      renderItem={({ item }) => {
        // A paid course opens to its lessons, an unpaid one to its page; a class opens its page.
        const open = item.courseSlug
          ? () =>
              item.status === 'paid'
                ? navigation.navigate('CoursePlayer', { slug: item.courseSlug! })
                : navigation.navigate('CourseDetail', { slug: item.courseSlug! })
          : item.liveClassId
            ? () => navigation.navigate('LiveClass', { id: item.liveClassId! })
            : undefined;
        return <OrderCard order={item} onOpen={open} />;
      }}
      ListFooterComponent={
        orders.data.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Get help with a payment"
            onPress={() => navigation.navigate('Help')}
            style={({ pressed }) => [styles.help, pressed && styles.pressed]}
          >
            <LifeBuoy size={18} color={colors.primary} />
            <Text style={styles.helpText}>Problem with a payment? Get help</Text>
          </Pressable>
        ) : undefined
      }
      ListEmptyComponent={
        <EmptyState
          icon={Receipt}
          title="No purchases yet"
          message="Courses and classes you buy will be listed here."
          action="Browse courses"
          onAction={() => navigation.navigate('Courses', undefined)}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  list: { padding: 20, flexGrow: 1 },
  summary: { borderRadius: radius.xl, padding: 18, marginBottom: 16, overflow: 'hidden' },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.onPrimaryMuted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  summaryValue: { fontSize: 28, fontWeight: '800', color: '#FFFFFF', marginTop: 4 },
  summaryMeta: { fontSize: 13, color: colors.onPrimaryMuted, marginTop: 2 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 12,
    marginBottom: 12,
    ...shadow.card,
  },
  cardTop: { flexDirection: 'row', gap: 12 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveIcon: { backgroundColor: colors.liveSoft },
  cardText: { flex: 1, gap: 3 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text, lineHeight: 20 },
  meta: { fontSize: 12, color: colors.muted },
  amount: { fontSize: 15, fontWeight: '800', color: colors.text },
  amountMuted: { color: colors.muted },
  cardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  orderId: { fontSize: 12, color: colors.muted, fontVariant: ['tabular-nums'] },
  orderRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  help: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
  },
  helpText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  pressed: { opacity: 0.7 },
});
