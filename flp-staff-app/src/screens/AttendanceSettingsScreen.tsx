import { MapPin, Plus, Wifi } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { errorText } from '../api/client';
import { useAttendanceSettings, useSend } from '../api/hooks';
import type { AttendanceSettings } from '../api/types';
import { toDay } from '../lib/dates';
import { currentPosition, LocationError, openMap } from '../lib/location';
import { fromForm, toForm, type SettingsForm } from '../lib/settings-form';
import { useUnsavedWarning } from '../lib/useUnsavedWarning';
import { Button } from '../ui/Button';
import { Chips, Columns, Entry, Fill, PickerField, Section, SwitchRow } from '../ui/form';
import { Notice } from '../ui/Notice';
import { Page } from '../ui/Page';
import { ErrorView, LoadingView } from '../ui/StateViews';
import { TextField } from '../ui/TextField';
import { toast } from '../ui/toast';
import { colors } from '../ui/theme';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(day => ({
  value: day,
  label: day.slice(0, 3),
}));

export function AttendanceSettingsScreen() {
  const { data, error, refetch } = useAttendanceSettings();

  if (!data) return error ? <ErrorView message={errorText(error)} onRetry={refetch} /> : <LoadingView />;
  return <Form saved={data} />;
}

// The parts of the form that are lists of entries
type Lists = Pick<SettingsForm, 'offices' | 'networks' | 'holidays'>;

function Form({ saved }: { saved: AttendanceSettings }) {
  const send = useSend<AttendanceSettings>('PUT', 'check-ins', 'my-attendance', 'me');
  const [form, setForm] = useState(() => toForm(saved));
  const [changed, setChanged] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const [locating, setLocating] = useState(false);
  useUnsavedWarning(changed);

  const set = (change: Partial<SettingsForm>) => {
    setForm(old => ({ ...old, ...change }));
    setChanged(true);
  };
  const add = <K extends keyof Lists>(list: K, entry: Lists[K][number]) => set({ [list]: [...form[list], entry] });
  const edit = <K extends keyof Lists>(list: K, index: number, change: Partial<Lists[K][number]>) =>
    set({ [list]: form[list].map((entry, i) => (i === index ? { ...entry, ...change } : entry)) });
  const remove = (list: keyof Lists, index: number) =>
    set({ [list]: (form[list] as unknown[]).filter((_, i) => i !== index) });

  const addOfficeHere = async () => {
    setProblem(null);
    setLocating(true);
    try {
      const { latitude, longitude, accuracy, mocked } = await currentPosition();
      if (mocked) throw new Error('This phone is using a fake location app. Turn it off first.');
      setForm(old => ({
        ...old,
        offices: [
          ...old.offices,
          { name: 'Office', latitude: latitude.toFixed(6), longitude: longitude.toFixed(6), radius: '100' },
        ],
      }));
      setChanged(true);
      toast(`Location found, exact to ${Math.round(accuracy)} m. Check it on the map, then save.`);
    } catch (error) {
      setProblem(error);
    } finally {
      setLocating(false);
    }
  };

  const save = async () => {
    setProblem(null);
    try {
      const answer = await send.mutateAsync({ path: '/attendance-settings', body: fromForm(form) });
      setForm(toForm(answer.data));
      setChanged(false);
      toast(answer.message ?? 'Saved');
    } catch (error) {
      setProblem(error);
    }
  };

  return (
    <Page
      bottomInset
      footer={
        <>
          {problem ? (
            <Notice
              kind="error"
              text={errorText(problem)}
              action={problem instanceof LocationError ? problem.fix : null}
            />
          ) : null}
          <Button title="Save" onPress={save} loading={send.isPending} disabled={!changed} />
        </>
      }
    >
      <Section title="Self attendance">
        <SwitchRow
          label="Staff mark their own attendance"
          value={form.is_enabled}
          onChange={is_enabled => set({ is_enabled })}
        />
      </Section>

      <Section title="Office locations" hint="Attendance can be marked inside this distance from the office.">
        {form.offices.map((office, i) => (
          <Entry key={i} name={office.name} onRemove={() => remove('offices', i)}>
            <Columns>
              <Fill>
                <TextField label="Name" value={office.name} onChangeText={name => edit('offices', i, { name })} />
              </Fill>
              <Fill>
                <TextField
                  label="Within (metres)"
                  keyboardType="number-pad"
                  value={office.radius}
                  onChangeText={radius => edit('offices', i, { radius })}
                />
              </Fill>
            </Columns>
            <Columns>
              <Fill>
                <TextField
                  label="Latitude"
                  keyboardType="numeric"
                  value={office.latitude}
                  onChangeText={latitude => edit('offices', i, { latitude })}
                />
              </Fill>
              <Fill>
                <TextField
                  label="Longitude"
                  keyboardType="numeric"
                  value={office.longitude}
                  onChangeText={longitude => edit('offices', i, { longitude })}
                />
              </Fill>
            </Columns>
            {office.latitude && office.longitude ? (
              <Text
                accessibilityRole="link"
                onPress={() => openMap(office.latitude, office.longitude)}
                style={styles.map}
              >
                Show on the map
              </Text>
            ) : null}
          </Entry>
        ))}
        <Button
          icon={MapPin}
          variant="secondary"
          title={locating ? 'Finding your location…' : 'I am at the office: use my location'}
          disabled={locating}
          onPress={addOfficeHere}
        />
        <Button
          variant="ghost"
          title="Enter it myself"
          onPress={() => add('offices', { name: 'Office', latitude: '', longitude: '', radius: '100' })}
        />
      </Section>

      <Section
        title="Office Wi-Fi"
        hint="Recognised by the internet address of the office, not by the Wi-Fi name. Ask your internet provider for a fixed (static) address: with a changing one, staff need the location instead."
      >
        {form.networks.map((network, i) => (
          <Entry key={i} name={network.name} onRemove={() => remove('networks', i)}>
            <TextField label="Name" value={network.name} onChangeText={name => edit('networks', i, { name })} />
            <TextField
              label="Internet address"
              autoCapitalize="none"
              value={network.address}
              onChangeText={address => edit('networks', i, { address })}
            />
          </Entry>
        ))}
        <Button
          icon={Wifi}
          variant="secondary"
          title="I am on the office Wi-Fi: use it"
          disabled={!saved.current_network}
          onPress={() => add('networks', { name: 'Office Wi-Fi', address: saved.current_network ?? '' })}
        />
        <Text style={styles.hint}>
          {saved.current_network
            ? `You are on ${saved.current_network}. Turn mobile data off before you open this page.`
            : 'Your current network cannot be recognised here.'}
        </Text>
      </Section>

      <Section title="Working hours">
        <Columns>
          <PickerField
            mode="time"
            label="Start"
            value={form.shift_start}
            onChange={shift_start => set({ shift_start })}
          />
          <PickerField mode="time" label="End" value={form.shift_end} onChange={shift_end => set({ shift_end })} />
        </Columns>
        <Columns>
          <Fill>
            <TextField
              label="Late after (minutes)"
              keyboardType="number-pad"
              value={form.grace_minutes}
              onChangeText={grace_minutes => set({ grace_minutes })}
            />
          </Fill>
          <PickerField
            mode="time"
            label="Half day after"
            value={form.half_day_after}
            onChange={half_day_after => set({ half_day_after })}
          />
        </Columns>
        <Chips
          label="Weekly days off"
          options={WEEKDAYS}
          selected={form.weekly_off}
          onPress={day =>
            set({
              weekly_off: form.weekly_off.includes(day)
                ? form.weekly_off.filter(d => d !== day)
                : [...form.weekly_off, day],
            })
          }
        />
      </Section>

      <Section title="Holidays">
        {form.holidays.map((holiday, i) => (
          <Entry key={i} name={holiday.name || 'holiday'} onRemove={() => remove('holidays', i)}>
            <Columns>
              <PickerField
                mode="date"
                label="Date"
                value={holiday.date}
                onChange={date => edit('holidays', i, { date })}
              />
              <Fill>
                <TextField
                  label="Name"
                  placeholder="Diwali"
                  value={holiday.name}
                  onChangeText={name => edit('holidays', i, { name })}
                />
              </Fill>
            </Columns>
          </Entry>
        ))}
        <Button
          icon={Plus}
          variant="secondary"
          title="Add holiday"
          onPress={() => add('holidays', { date: toDay(new Date()), name: '' })}
        />
      </Section>

      <Section title="WhatsApp to the admin" hint="These numbers get a message when somebody marks attendance.">
        {form.alert_phones.map((phone, i) => (
          <TextField
            key={i}
            label={`Mobile number ${i + 1}`}
            keyboardType="phone-pad"
            placeholder="9876543210"
            value={phone}
            onChangeText={text => set({ alert_phones: form.alert_phones.map((p, j) => (j === i ? text : p)) })}
          />
        ))}
        {form.alert_phones.length === 0 ? (
          <Notice kind="warning" text="Without a number, nobody is told when attendance is marked." />
        ) : null}
        {form.alert_phones.length < 5 ? (
          <Button
            icon={Plus}
            variant="secondary"
            title="Add number"
            onPress={() => set({ alert_phones: [...form.alert_phones, ''] })}
          />
        ) : null}
        {form.alert_phones.length ? <Text style={styles.hint}>Empty a number to remove it.</Text> : null}
      </Section>

      <Section title="Reminders">
        <SwitchRow
          label="Remind staff who have not marked"
          hint="By WhatsApp, or by email without WhatsApp."
          value={form.reminder_enabled}
          onChange={reminder_enabled => set({ reminder_enabled })}
        />
        <Columns>
          <Fill>
            <TextField
              label="Every (minutes)"
              keyboardType="number-pad"
              value={form.reminder_interval}
              onChangeText={reminder_interval => set({ reminder_interval })}
            />
          </Fill>
          <Fill>
            <TextField
              label="Stop after (minutes)"
              keyboardType="number-pad"
              value={form.reminder_stop_after}
              onChangeText={reminder_stop_after => set({ reminder_stop_after })}
            />
          </Fill>
        </Columns>
      </Section>

      <Section title="Salary">
        <SwitchRow
          label="Calculate monthly salary from attendance"
          hint="Absent and unmarked working days are not paid, half days are paid half. Days off and holidays are paid."
          value={form.payroll_from_attendance}
          onChange={payroll_from_attendance => set({ payroll_from_attendance })}
        />
        <TextField
          label="Paid leave per month (days)"
          hint="Empty: every approved leave is paid."
          keyboardType="number-pad"
          value={form.paid_leave_days}
          onChangeText={paid_leave_days => set({ paid_leave_days })}
        />
      </Section>
    </Page>
  );
}

const styles = StyleSheet.create({
  map: {
    color: colors.primary,
    fontWeight: '700',
    fontSize: 14,
    paddingVertical: 10,
    marginTop: -10,
    marginBottom: -28,
    alignSelf: 'flex-start',
  },
  hint: { fontSize: 13, lineHeight: 19, color: colors.textSecondary, marginTop: 10 },
});
