import { useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { invalidatePurchases, useCreateOrder, useVerifyPayment } from '../../api/hooks';
import { ApiError } from '../../lib/api-error';
import { formatPrice } from '../../lib/format';
import { openRazorpayCheckout, PaymentCancelledError, PaymentFailedError } from '../../lib/payments';
import type { AppScreenProps } from '../../navigation/types';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { CourseCover } from '../../ui/CourseCover';
import { colors, radius, typography } from '../../ui/theme';

interface Problem {
  message: string;
  alreadyOwned?: boolean;
}

export function CheckoutScreen({ navigation, route }: AppScreenProps<'Checkout'>) {
  const item = route.params;
  const client = useQueryClient();
  const createOrder = useCreateOrder();
  const verify = useVerifyPayment();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const free = item.pricePaise === 0;

  const done = () => {
    invalidatePurchases(client);
    navigation.replace('PaymentSuccess', item);
  };

  async function pay() {
    setProblem(null);
    setBusy(true);
    try {
      const order = await createOrder.mutateAsync(
        item.kind === 'course' ? { courseId: item.courseId } : { liveClassId: item.liveClassId },
      );
      if (order.status === 'enrolled') {
        done();
        return;
      }
      const payment = await openRazorpayCheckout(order);
      try {
        await verify.mutateAsync(payment);
      } catch {
        // The webhook still records the payment; the purchase shows up once it does.
        invalidatePurchases(client);
        setProblem({ message: "Payment received. Confirming it can take a minute — check My Courses shortly." });
        return;
      }
      done();
    } catch (err) {
      if (err instanceof PaymentCancelledError) {
        setProblem({ message: 'Payment cancelled. You have not been charged.' });
      } else if (err instanceof PaymentFailedError) {
        setProblem({ message: err.message });
      } else if (err instanceof ApiError) {
        setProblem({ message: err.message, alreadyOwned: err.code === 'ALREADY_ENROLLED' });
      } else {
        setProblem({ message: 'Something went wrong. Please try again.' });
      }
    } finally {
      setBusy(false);
    }
  }

  const goToItem = () =>
    item.kind === 'course'
      ? navigation.replace('CoursePlayer', { slug: item.slug })
      : navigation.replace('LiveClass', { id: item.liveClassId });

  return (
    <SafeAreaView style={styles.fill} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Card style={styles.summary}>
          {item.kind === 'course' ? (
            <CourseCover slug={item.slug} height={64} style={styles.cover} />
          ) : (
            <View style={[styles.cover, styles.liveCover]}>
              <CalendarClock size={26} color="#FFFFFF" />
            </View>
          )}
          <View style={styles.summaryText}>
            <Text style={styles.kind}>{item.kind === 'course' ? 'COURSE' : 'LIVE CLASS'}</Text>
            <Text style={styles.itemTitle}>{item.title}</Text>
          </View>
        </Card>

        <Text style={[typography.heading, styles.heading]}>Price details</Text>
        <Card style={styles.priceCard}>
          <View style={styles.priceRow}>
            <Text style={styles.priceLabel}>Price</Text>
            <Text style={styles.priceValue}>{formatPrice(item.pricePaise)}</Text>
          </View>
          <View style={styles.priceRow}>
            <Text style={styles.priceLabel}>Taxes</Text>
            <Text style={styles.priceValue}>Included</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.priceRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{formatPrice(item.pricePaise)}</Text>
          </View>
        </Card>

        {!free ? (
          <View style={styles.secure}>
            <ShieldCheck size={20} color={colors.success} />
            <View style={styles.secureText}>
              <Text style={styles.secureTitle}>Secure payment by Razorpay</Text>
              <Text style={styles.secureSub}>UPI, cards, netbanking and wallets</Text>
            </View>
          </View>
        ) : null}

        {problem ? (
          <View accessibilityRole="alert" style={styles.problem}>
            <Text style={styles.problemText}>{problem.message}</Text>
            {problem.alreadyOwned ? (
              <Button
                title={item.kind === 'course' ? 'Go to course' : 'Go to class'}
                variant="secondary"
                size="sm"
                onPress={goToItem}
                style={styles.problemButton}
              />
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Button
          title={free ? 'Enroll for free' : `Pay ${formatPrice(item.pricePaise)}`}
          onPress={pay}
          loading={busy}
          style={styles.payButton}
        />
        <Text style={styles.terms}>By continuing you agree to FLP's terms and refund policy.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12 },
  cover: { width: 84, height: 64, borderRadius: radius.md },
  liveCover: { backgroundColor: colors.live, alignItems: 'center', justifyContent: 'center' },
  summaryText: { flex: 1, gap: 4 },
  kind: { fontSize: 11, fontWeight: '700', color: colors.primary, letterSpacing: 0.5 },
  itemTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  heading: { marginTop: 24, marginBottom: 10 },
  priceCard: { padding: 16, gap: 10 },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between' },
  priceLabel: { fontSize: 15, color: colors.textSecondary },
  priceValue: { fontSize: 15, color: colors.text, fontWeight: '600' },
  divider: { height: 1, backgroundColor: colors.border },
  totalLabel: { fontSize: 16, fontWeight: '700', color: colors.text },
  totalValue: { fontSize: 18, fontWeight: '800', color: colors.text },
  secure: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20, padding: 14, backgroundColor: colors.successSoft, borderRadius: radius.md },
  secureText: { flex: 1 },
  secureTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  secureSub: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  problem: { marginTop: 20, padding: 14, borderRadius: radius.md, backgroundColor: colors.dangerSoft, gap: 10 },
  problemText: { fontSize: 14, color: colors.danger, fontWeight: '600', lineHeight: 20 },
  problemButton: { alignSelf: 'flex-start' },
  footer: { padding: 20, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  payButton: { marginTop: 0 },
  terms: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 10 },
});
