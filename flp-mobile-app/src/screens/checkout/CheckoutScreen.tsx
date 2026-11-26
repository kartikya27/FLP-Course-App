import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CalendarClock, Lock, ShieldCheck, User } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { invalidatePurchases, useCreateOrder, useVerifyPayment } from '../../api/hooks';
import { ApiError } from '../../lib/api-error';
import { formatPhone, formatPrice } from '../../lib/format';
import { openRazorpayCheckout, PaymentCancelledError, PaymentFailedError } from '../../lib/payments';
import type { AppScreenProps } from '../../navigation/types';
import { useSession } from '../../state/session';
import { BottomBar } from '../../ui/BottomBar';
import { Button } from '../../ui/Button';
import { CourseCover } from '../../ui/CourseCover';
import { colors, radius, shadow } from '../../ui/theme';

interface Problem {
  message: string;
  alreadyOwned?: boolean;
  tone?: 'danger' | 'info';
}

const METHODS = ['UPI', 'Cards', 'Net banking', 'Wallets'];

export function CheckoutScreen({ navigation, route }: AppScreenProps<'Checkout'>) {
  const item = route.params;
  const client = useQueryClient();
  const profile = useSession(s => s.profile);
  const createOrder = useCreateOrder();
  const verify = useVerifyPayment();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const free = item.pricePaise === 0;
  const price = formatPrice(item.pricePaise);

  const done = () => {
    invalidatePurchases(client);
    navigation.replace('PaymentSuccess', item);
  };

  async function pay() {
    if (busy) return;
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
        setProblem({
          tone: 'info',
          message: 'Payment received. Confirming it can take a minute — check My Courses shortly.',
        });
        return;
      }
      done();
    } catch (err) {
      if (err instanceof PaymentCancelledError) {
        setProblem({ tone: 'info', message: 'Payment cancelled. You have not been charged.' });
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

  const info = problem?.tone === 'info';

  return (
    <View style={styles.fill}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <View style={styles.summary}>
            {item.kind === 'course' ? (
              <CourseCover slug={item.slug} height={68} style={styles.cover} />
            ) : (
              <View style={[styles.cover, styles.liveCover]}>
                <CalendarClock size={26} color="#FFFFFF" />
              </View>
            )}
            <View style={styles.summaryText}>
              <Text style={styles.kind}>{item.kind === 'course' ? 'COURSE' : 'LIVE CLASS'}</Text>
              <Text style={styles.itemTitle} numberOfLines={3}>
                {item.title}
              </Text>
            </View>
          </View>
          <View style={styles.perks}>
            <Text style={styles.perk}>
              {item.kind === 'course' ? '✓  Instant access to every lesson' : '✓  Your seat is booked right away'}
            </Text>
            <Text style={styles.perk}>
              {item.kind === 'course' ? '✓  Ask doubts in the course Q&A' : '✓  Join from your phone through Zoom'}
            </Text>
          </View>
        </View>

        {profile ? (
          <>
            <Text style={styles.heading}>Billed to</Text>
            <View style={[styles.card, styles.billed]}>
              <View style={styles.billedIcon}>
                <User size={18} color={colors.primary} />
              </View>
              <View style={styles.summaryText}>
                <Text style={styles.billedName}>{profile.fullName}</Text>
                <Text style={styles.billedMeta}>
                  {[formatPhone(profile.phone), profile.email].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </View>
          </>
        ) : null}

        <Text style={styles.heading}>Price details</Text>
        <View style={[styles.card, styles.bill]}>
          <View style={styles.priceRow}>
            <Text style={styles.priceLabel}>{item.kind === 'course' ? 'Course price' : 'Class price'}</Text>
            <Text style={styles.priceValue}>{price}</Text>
          </View>
          <View style={styles.priceRow}>
            <Text style={styles.priceLabel}>Taxes</Text>
            <Text style={styles.priceValue}>Included</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.priceRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{price}</Text>
          </View>
        </View>

        {!free ? (
          <View style={styles.secure}>
            <View style={styles.secureTop}>
              <ShieldCheck size={20} color={colors.success} />
              <View style={styles.summaryText}>
                <Text style={styles.secureTitle}>100% secure payment by Razorpay</Text>
                <Text style={styles.secureSub}>FLP never sees your card or UPI PIN.</Text>
              </View>
            </View>
            <View style={styles.methods}>
              {METHODS.map(m => (
                <View key={m} style={styles.method}>
                  <Text style={styles.methodText}>{m}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {problem ? (
          <View accessibilityRole="alert" style={[styles.problem, info && styles.problemInfo]}>
            <View style={styles.problemTop}>
              <AlertCircle size={18} color={info ? colors.primaryDark : colors.danger} />
              <Text style={[styles.problemText, info && styles.problemInfoText]}>{problem.message}</Text>
            </View>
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

      <BottomBar>
        <View style={styles.payRow}>
          <View>
            <Text style={styles.payLabel}>Total</Text>
            <Text style={styles.payTotal}>{price}</Text>
          </View>
          <Button
            title={free ? 'Enroll for free' : `Pay ${price}`}
            icon={free ? undefined : Lock}
            onPress={pay}
            loading={busy}
            style={styles.payButton}
          />
        </View>
        <Text style={styles.terms}>By continuing you agree to FLP's terms and refund policy.</Text>
      </BottomBar>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 28 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12 },
  cover: { width: 92, height: 68, borderRadius: radius.md },
  liveCover: { backgroundColor: colors.live, alignItems: 'center', justifyContent: 'center' },
  summaryText: { flex: 1, gap: 3 },
  kind: { fontSize: 11, fontWeight: '800', color: colors.primary, letterSpacing: 0.6 },
  itemTitle: { fontSize: 16, fontWeight: '800', color: colors.text, lineHeight: 21 },
  perks: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 4,
  },
  perk: { fontSize: 13, color: colors.success, fontWeight: '600' },
  heading: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.muted,
    letterSpacing: 0.6,
    marginTop: 22,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  billed: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  billedIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  billedName: { fontSize: 15, fontWeight: '700', color: colors.text },
  billedMeta: { fontSize: 13, color: colors.textSecondary },
  bill: { padding: 16, gap: 12 },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between' },
  priceLabel: { fontSize: 15, color: colors.textSecondary },
  priceValue: { fontSize: 15, color: colors.text, fontWeight: '600' },
  divider: { height: 1, backgroundColor: colors.border, borderStyle: 'dashed' },
  totalLabel: { fontSize: 16, fontWeight: '800', color: colors.text },
  totalValue: { fontSize: 18, fontWeight: '800', color: colors.text },
  secure: { marginTop: 18, padding: 14, backgroundColor: colors.successSoft, borderRadius: radius.lg, gap: 12 },
  secureTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  secureTitle: { fontSize: 14, fontWeight: '800', color: colors.text },
  secureSub: { fontSize: 13, color: colors.textSecondary },
  methods: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  method: { backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  methodText: { fontSize: 12, fontWeight: '700', color: colors.textSecondary },
  problem: { marginTop: 18, padding: 14, borderRadius: radius.md, backgroundColor: colors.dangerSoft, gap: 10 },
  problemInfo: { backgroundColor: colors.primarySoft },
  problemTop: { flexDirection: 'row', gap: 10 },
  problemText: { flex: 1, fontSize: 14, color: colors.danger, fontWeight: '600', lineHeight: 20 },
  problemInfoText: { color: colors.primaryDark },
  problemButton: { alignSelf: 'flex-start' },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  payLabel: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  payTotal: { fontSize: 22, fontWeight: '800', color: colors.text },
  payButton: { flex: 1, marginTop: 0 },
  terms: { fontSize: 11, color: colors.muted, textAlign: 'center', marginTop: 8 },
});
