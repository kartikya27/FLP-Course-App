import { Receipt } from 'lucide-react-native';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useMyOrders } from '../../api/hooks';
import type { Order } from '../../api/types';
import { formatIstDateTime, formatPrice } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { Badge } from '../../ui/Badge';
import { Card } from '../../ui/Card';
import { EmptyState, ErrorView, LoadingView } from '../../ui/StateViews';
import { colors } from '../../ui/theme';

const statusBadge: Record<Order['status'], { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  paid: { label: 'PAID', tone: 'success' },
  created: { label: 'NOT COMPLETED', tone: 'warning' },
  failed: { label: 'FAILED', tone: 'danger' },
  refunded: { label: 'REFUNDED', tone: 'neutral' },
};

export function OrdersScreen(_props: AppScreenProps<'Orders'>) {
  const orders = useMyOrders();

  if (orders.isPending) return <LoadingView />;
  if (orders.isError) return <ErrorView onRetry={() => orders.refetch()} />;

  return (
    <FlatList
      style={styles.fill}
      data={orders.data}
      keyExtractor={o => o.id}
      contentContainerStyle={styles.list}
      renderItem={({ item }) => {
        const badge = statusBadge[item.status];
        return (
          <Card style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.title} numberOfLines={2}>
                {item.itemTitle}
              </Text>
              <Text style={styles.amount}>{formatPrice(item.amountPaise)}</Text>
            </View>
            <Text style={styles.meta}>
              {item.itemType === 'course' ? 'Course' : 'Live class'} · {formatIstDateTime(item.paidAt ?? item.createdAt)}
            </Text>
            <Badge label={badge.label} tone={badge.tone} />
          </Card>
        );
      }}
      ListEmptyComponent={
        <EmptyState icon={Receipt} title="No purchases yet" message="Courses and classes you buy will be listed here." />
      }
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  list: { padding: 20, flexGrow: 1 },
  card: { padding: 14, gap: 6, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 12 },
  title: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  amount: { fontSize: 15, fontWeight: '800', color: colors.text },
  meta: { fontSize: 13, color: colors.muted },
});
