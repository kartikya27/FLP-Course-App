import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError, errorText } from '../api/client';
import { useMyAttendance, useSend } from '../api/hooks';
import type { MyAttendance, MyDay } from '../api/types';
import { STATUS, VERIFICATION } from '../lib/attendance';
import { addMonths, clock, longDay, monthName, shortDay, timeOf } from '../lib/dates';
import { currentPosition, LocationError } from '../lib/location';
import { useReloadOnFocus } from '../lib/useReloadOnFocus';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Notice } from '../ui/Notice';
import { Page } from '../ui/Page';
import { ErrorView, LoadingView } from '../ui/StateViews';
import { Stepper } from '../ui/Stepper';
import { toast } from '../ui/toast';
import { colors, typography } from '../ui/theme';

export function MyAttendanceScreen() {
  const [month, setMonth] = useState<string | null>(null);
  const { data, error, refetch, isRefetching } = useMyAttendance(month);
  useReloadOnFocus(refetch);

  if (!data) return error ? <ErrorView message={errorText(error)} onRetry={refetch} /> : <LoadingView />;

  const thisMonth = data.date.slice(0, 7);
  const shown = month ?? thisMonth;

  return (
    <Page refreshing={isRefetching} onRefresh={refetch}>
      <Today data={data} />
      <Card style={styles.history}>
        <Stepper
          unit="month"
          label={monthName(shown)}
          onBack={() => setMonth(addMonths(shown, -1))}
          onNext={shown < thisMonth ? () => setMonth(addMonths(shown, 1)) : undefined}
        />
        {data.records.map(record => (
          <Day key={record.date} record={record} />
        ))}
        {data.records.length === 0 ? <Text style={styles.empty}>Nothing marked in this month.</Text> : null}
      </Card>
    </Page>
  );
}

function Today({ data }: { data: MyAttendance }) {
  const send = useSend('POST', 'my-attendance', 'check-ins');
  const [busy, setBusy] = useState<'wait' | 'location' | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const { today } = data;

  const action = !today?.check_in_at ? 'check-in' : !today.check_out_at ? 'check-out' : null;
  // Leave, holiday or absent, set by the admin
  const decided = today && !today.check_in_at && !['P', 'LP', 'HP'].includes(today.status);
  const places = [...data.offices, ...data.networks.map(name => `Wi-Fi ${name}`)].join(', ');

  const mark = async () => {
    setProblem(null);
    setBusy('wait');
    const post = (position: object) => send.mutateAsync({ path: `/me/attendance/${action}`, body: position });
    const postWithLocation = async () => {
      setBusy('location');
      const position = await currentPosition();
      setBusy('wait');
      return post(position);
    };

    try {
      // On the office Wi-Fi no location is needed, so only look for it when the API asks.
      const answer = data.networks.length
        ? await post({}).catch(error => {
            if (error instanceof ApiError && error.code === 'LOCATION_REQUIRED') return postWithLocation();
            throw error;
          })
        : await postWithLocation();
      toast(answer.message ?? 'Saved');
    } catch (error) {
      setProblem(error);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card style={styles.today}>
      <View style={styles.center}>
        <Text style={typography.title}>{longDay(data.date)}</Text>
        <Text style={typography.text}>
          {data.is_day_off ? 'Day off' : `Working hours ${clock(data.shift.start)} – ${clock(data.shift.end)}`}
        </Text>
      </View>

      {today ? (
        <View style={styles.status}>
          <Badge large look={STATUS[today.status]} />
          {today.check_in_at ? (
            <Text style={[typography.text, styles.centered]}>
              In {timeOf(today.check_in_at)}
              {today.check_out_at ? ` · Out ${timeOf(today.check_out_at)}` : ''}
              {today.place ? `\n${today.place}` : ''}
            </Text>
          ) : null}
        </View>
      ) : null}

      {!data.is_enabled ? (
        <Notice text="Marking your own attendance is not switched on. Please ask your admin." />
      ) : action && !decided ? (
        <View style={styles.action}>
          <Button
            title={
              busy === 'location' ? 'Finding your location…' : action === 'check-in' ? 'Mark attendance' : 'Check out'
            }
            onPress={mark}
            // The label tells what is going on, so no spinner while searching.
            loading={busy === 'wait'}
            disabled={busy !== null}
            style={styles.button}
          />
          <Text style={[typography.caption, styles.centered]}>Only works at the office: {places}</Text>
        </View>
      ) : null}

      {problem ? (
        <Notice kind="error" text={errorText(problem)} action={problem instanceof LocationError ? problem.fix : null} />
      ) : null}
    </Card>
  );
}

function Day({ record }: { record: MyDay }) {
  const checked = record.verification && record.verification !== 'pending' ? VERIFICATION[record.verification] : null;

  return (
    <View style={styles.day}>
      <View style={styles.fill}>
        <Text style={typography.subheading}>{shortDay(record.date)}</Text>
        {record.check_in_at ? (
          <Text style={styles.times}>
            {timeOf(record.check_in_at)} – {timeOf(record.check_out_at)}
            {checked ? <Text style={{ color: checked.color }}> · {checked.label}</Text> : null}
          </Text>
        ) : null}
      </View>
      <Badge look={STATUS[record.status]} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center' },
  centered: { textAlign: 'center' },
  today: { padding: 20, gap: 18 },
  status: { gap: 10 },
  action: { gap: 10 },
  button: { height: 60, marginTop: 0 },
  history: { paddingHorizontal: 16, paddingVertical: 8 },
  day: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  times: { fontSize: 14, color: colors.textSecondary, marginTop: 2 },
  empty: { textAlign: 'center', color: colors.textSecondary, paddingVertical: 20 },
});
