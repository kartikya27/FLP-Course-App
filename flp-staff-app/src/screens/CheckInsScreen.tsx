import { MapPin, Phone } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { errorText } from '../api/client';
import { useCheckIns, useSend } from '../api/hooks';
import type { CheckIn, CheckInDay, Verification } from '../api/types';
import { NOT_MARKED, STATUS, VERIFICATION } from '../lib/attendance';
import { addDays, shortDay, timeOf, toDay } from '../lib/dates';
import { openMap } from '../lib/location';
import { useReloadOnFocus } from '../lib/useReloadOnFocus';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { openDatePicker } from '../ui/form';
import { Notice } from '../ui/Notice';
import { Page } from '../ui/Page';
import { ErrorView, LoadingView } from '../ui/StateViews';
import { Stepper } from '../ui/Stepper';
import { toast } from '../ui/toast';
import { colors, typography } from '../ui/theme';

/** Who marked their attendance, from where, and whether the admin believes it. */
export function CheckInsScreen() {
  const [date, setDate] = useState<string | null>(null);
  const { data, error, refetch, isRefetching } = useCheckIns(date);
  const verify = useSend('PUT', 'check-ins', 'my-attendance');
  useReloadOnFocus(refetch);

  if (!data) return error ? <ErrorView message={errorText(error)} onRetry={refetch} /> : <LoadingView />;

  const shown = date ?? data.date;
  const today = toDay(new Date());
  const marked = data.staff.filter(person => person.attendance).length;

  const send = (id: number, verification: Verification) =>
    verify.mutate(
      { path: `/staff-check-ins/${id}`, body: { verification } },
      { onSuccess: answer => toast(answer.message ?? 'Saved'), onError: e => Alert.alert('Not saved', errorText(e)) },
    );

  const reject = (id: number, name: string) =>
    Alert.alert(
      `Was the attendance of ${name} fake?`,
      'The day then counts as absent, also for the salary. You can confirm it later if this was a mistake.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Mark as fake', style: 'destructive', onPress: () => send(id, 'rejected') },
      ],
    );

  return (
    <Page refreshing={isRefetching && !verify.isPending} onRefresh={refetch}>
      <View>
        <Stepper
          unit="day"
          label={shown === today ? `Today, ${shortDay(shown)}` : shortDay(shown)}
          onBack={() => setDate(addDays(shown, -1))}
          onNext={shown < today ? () => setDate(addDays(shown, 1)) : undefined}
          onPressLabel={() => openDatePicker(shown, setDate, today)}
        />
        <Text style={styles.summary}>
          {marked} of {data.staff.length} marked{data.is_day_off ? ' · day off' : ''}
        </Text>
      </View>
      {!data.is_enabled ? (
        <Notice text="Staff cannot mark their own attendance yet. Set the office location in Settings → Staff attendance." />
      ) : null}
      {data.staff.length === 0 ? <Notice text="No staff yet. Add them in the web panel under Staff." /> : null}
      {data.staff.map(person => (
        <Person
          key={person.user_id}
          person={person}
          busy={verify.isPending}
          onConfirm={id => send(id, 'verified')}
          onReject={id => reject(id, person.name)}
        />
      ))}
    </Page>
  );
}

interface PersonProps {
  person: CheckInDay['staff'][number];
  busy: boolean;
  onConfirm: (id: number) => void;
  onReject: (id: number) => void;
}

function Person({ person, busy, onConfirm, onReject }: PersonProps) {
  const a = person.attendance;

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={styles.fill}>
          <Text style={typography.heading}>{person.name}</Text>
          {person.designation ? <Text style={styles.detail}>{person.designation}</Text> : null}
        </View>
        <Badge look={a ? STATUS[a.status] : NOT_MARKED} />
      </View>

      {a?.check_in_at ? (
        <>
          <Text style={typography.text}>
            In {timeOf(a.check_in_at)} · Out {timeOf(a.check_out_at)}
          </Text>
          <Place checkIn={a} />
          {a.verification && a.verification !== 'pending' ? <Badge look={VERIFICATION[a.verification]} /> : null}
          <View style={styles.buttons}>
            <Button
              size="sm"
              title="Confirm"
              variant="secondary"
              disabled={busy || a.verification === 'verified'}
              onPress={() => onConfirm(a.id)}
              style={styles.fill}
            />
            <Button
              size="sm"
              title="Fake"
              variant="danger"
              disabled={busy || a.verification === 'rejected'}
              onPress={() => onReject(a.id)}
              style={styles.fill}
            />
          </View>
        </>
      ) : a ? (
        <Text style={styles.detail}>Entered by admin</Text>
      ) : person.phone ? (
        <Button
          size="sm"
          variant="secondary"
          icon={Phone}
          title={`Call ${person.phone}`}
          onPress={() => Linking.openURL(`tel:${person.phone}`)}
        />
      ) : null}
    </Card>
  );
}

function Place({ checkIn: a }: { checkIn: CheckIn }) {
  const how =
    a.check_in_via === 'network'
      ? 'office network'
      : `GPS, ${a.check_in_distance} m from the office (± ${a.check_in_accuracy} m)`;
  const { check_in_latitude: latitude, check_in_longitude: longitude } = a;

  return (
    <View style={styles.place}>
      <MapPin size={16} color={colors.muted} />
      <Text style={[styles.detail, styles.fill]}>
        {a.check_in_place} · {how}
      </Text>
      {latitude !== null && longitude !== null ? (
        <Text accessibilityRole="link" onPress={() => openMap(latitude, longitude)} style={styles.link}>
          Map
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  summary: { textAlign: 'center', color: colors.textSecondary, fontSize: 14 },
  card: { padding: 16, gap: 10 },
  head: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  detail: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  link: { color: colors.primary, fontWeight: '700', fontSize: 14, paddingVertical: 8, paddingLeft: 12 },
  buttons: { flexDirection: 'row', gap: 10 },
});
