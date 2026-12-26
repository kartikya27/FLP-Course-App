import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { errorText } from '../api/client';
import { useChannels, useSend } from '../api/hooks';
import type { Channel, Channels } from '../api/types';
import { useUnsavedWarning } from '../lib/useUnsavedWarning';
import { Button } from '../ui/Button';
import { Chips, Section, SwitchRow } from '../ui/form';
import { Notice } from '../ui/Notice';
import { Page } from '../ui/Page';
import { ErrorView, LoadingView } from '../ui/StateViews';
import { TextField } from '../ui/TextField';
import { toast } from '../ui/toast';
import { colors } from '../ui/theme';

type Kind = 'email' | 'whatsapp';
type Values = Record<string, string>;

const MAIL_SERVERS: Record<string, { host: string; hint: string }> = {
  zoho: {
    host: 'smtppro.zoho.in',
    hint: 'Use an app password: accounts.zoho.in → Security → App passwords. For a free @zohomail.in address the server is smtp.zoho.in.',
  },
  gmail: {
    host: 'smtp.gmail.com',
    hint: 'Use an app password: Google Account → Security → 2-Step Verification → App passwords.',
  },
  other: { host: '', hint: 'Your email provider gives you these details.' },
};

interface Field {
  key: string;
  label: string;
  hint?: string;
  secret?: boolean;
  numeric?: boolean;
}

const EMAIL_FIELDS: Field[] = [
  { key: 'host', label: 'Mail server' },
  { key: 'username', label: 'Username' },
  { key: 'password', label: 'App password', secret: true },
  { key: 'from_address', label: 'Sender address' },
  { key: 'from_name', label: 'Sender name' },
];

const TEMPLATE_FIELDS: Field[] = [
  { key: 'attendance_template', label: 'Template: attendance marked' },
  { key: 'reminder_template', label: 'Template: attendance reminder' },
  { key: 'login_code_template', label: 'Template: login code', hint: 'Empty: staff cannot log in with WhatsApp.' },
];

const WHATSAPP_FIELDS: Record<string, Field[]> = {
  zoho: [
    { key: 'from', label: 'WhatsApp sender number', hint: 'As it is shown in Zoho, with country code.', numeric: true },
    { key: 'api_key', label: 'WhatsApp API key', hint: 'Zoho CPaaS → Agents → your agent → API setup.', secret: true },
    ...TEMPLATE_FIELDS,
  ],
  meta: [
    { key: 'phone_number_id', label: 'Phone number ID', hint: 'The ID, not the number itself.', numeric: true },
    { key: 'access_token', label: 'Access token', hint: 'A permanent token of a system user.', secret: true },
    { key: 'language', label: 'Template language', hint: 'As approved, for example en or en_US.' },
    ...TEMPLATE_FIELDS,
  ],
};

export function MessageSettingsScreen() {
  const { data, error, refetch } = useChannels();
  // Per form, because both are on this page
  const [changed, setChanged] = useState({ email: false, whatsapp: false });
  useUnsavedWarning(changed.email || changed.whatsapp);

  if (!data) return error ? <ErrorView message={errorText(error)} onRetry={refetch} /> : <LoadingView />;

  return (
    <Page bottomInset>
      <Account kind="email" all={data} onChanged={email => setChanged(c => ({ ...c, email }))} />
      <Account kind="whatsapp" all={data} onChanged={whatsapp => setChanged(c => ({ ...c, whatsapp }))} />
    </Page>
  );
}

function initial(kind: Kind, all: Channels): Values {
  const defaults: Values =
    kind === 'email'
      ? { host: MAIL_SERVERS.zoho.host, port: '465', from_name: all.institute_name }
      : {
          region: 'in',
          language: 'en',
          attendance_template: 'staff_attendance',
          reminder_template: 'attendance_reminder',
          // An account that was saved before login codes existed has no such template yet.
          login_code_template: all.whatsapp ? '' : 'login_code',
        };
  const saved = Object.entries(all[kind]?.config ?? {}).map(([key, value]) => [key, String(value ?? '')]);

  return { ...defaults, ...Object.fromEntries(saved) };
}

function Account({ kind, all, onChanged }: { kind: Kind; all: Channels; onChanged: (changed: boolean) => void }) {
  const isEmail = kind === 'email';
  const put = useSend<Channel>('PUT');
  const test = useSend('POST');
  const [saved, setSaved] = useState(all[kind]);
  const [provider, setProvider] = useState(saved?.provider ?? 'zoho');
  const [values, setValues] = useState(() => initial(kind, all));
  const [active, setActive] = useState(saved?.is_active ?? true);
  const [changed, setChanged] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [to, setTo] = useState(isEmail ? all.my_email : '');

  const markChanged = (now: boolean) => {
    setChanged(now);
    onChanged(now);
  };
  const set = (change: Values) => {
    setValues(old => ({ ...old, ...change }));
    markChanged(true);
  };
  const chooseProvider = (next: string) => {
    setProvider(next);
    set(isEmail ? { host: MAIL_SERVERS[next].host, port: '465' } : {});
  };

  const fields = isEmail ? EMAIL_FIELDS : WHATSAPP_FIELDS[provider];
  const extra = isEmail ? ['port'] : provider === 'zoho' ? ['region'] : [];

  const save = async () => {
    setProblem(null);
    // Only what belongs to this provider
    const config = Object.fromEntries(
      [...fields.map(f => f.key), ...extra].map(key => [key, (values[key] ?? '').trim()]),
    );
    try {
      const answer = await put.mutateAsync({
        path: `/message-channels/${kind}`,
        body: { ...config, provider, is_active: active },
      });
      setSaved(answer.data);
      // The secret is stored on the server and never comes back.
      setValues(old => ({ ...old, password: '', api_key: '', access_token: '' }));
      markChanged(false);
      toast(answer.message ?? 'Saved');
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  const sendTest = (template?: string) => {
    setProblem(null);
    test.mutate(
      { path: `/message-channels/${kind}/test`, body: { to: to.trim(), ...(template ? { template } : null) } },
      {
        onSuccess: answer => Alert.alert('Test message sent', answer.message),
        onError: error => setProblem(errorText(error)),
      },
    );
  };

  return (
    <Section
      title={isEmail ? 'Email' : 'WhatsApp'}
      hint={
        isEmail
          ? 'New staff and teachers get their login and first password from this address.'
          : 'Tells the admin when staff mark their attendance, reminds staff who have not, and sends login codes.'
      }
    >
      <Chips
        label="Provider"
        options={
          isEmail
            ? [
                { value: 'zoho', label: 'Zoho Mail' },
                { value: 'gmail', label: 'Gmail' },
                { value: 'other', label: 'Other' },
              ]
            : [
                { value: 'zoho', label: 'Zoho CPaaS' },
                { value: 'meta', label: 'Meta Cloud API' },
              ]
        }
        selected={[provider]}
        onPress={chooseProvider}
      />
      {isEmail ? <Text style={styles.hint}>{MAIL_SERVERS[provider].hint}</Text> : null}
      {!isEmail && provider === 'zoho' ? (
        <Chips
          label="Zoho account in"
          options={[
            { value: 'in', label: 'India (zoho.in)' },
            { value: 'com', label: 'Global (zoho.com)' },
          ]}
          selected={[values.region]}
          onPress={region => set({ region })}
        />
      ) : null}

      {fields.map(field => (
        <TextField
          key={`${provider}-${field.key}`}
          label={field.label}
          hint={field.hint}
          value={values[field.key] ?? ''}
          onChangeText={text => set({ [field.key]: text })}
          secureTextEntry={field.secret}
          placeholder={field.secret && saved?.provider === provider ? 'Saved. Type only to change it' : undefined}
          autoCapitalize={field.key === 'from_name' ? 'words' : 'none'}
          autoCorrect={false}
          autoComplete="off"
          keyboardType={field.numeric ? 'number-pad' : 'default'}
        />
      ))}
      {isEmail ? (
        <Chips
          label="Port"
          options={['465', '587', '2525'].map(port => ({ value: port, label: port }))}
          selected={[values.port]}
          onPress={port => set({ port })}
        />
      ) : (
        <Text style={styles.hint}>
          What to send to WhatsApp for approval is in the web panel under Settings → Email & WhatsApp.
        </Text>
      )}
      <SwitchRow
        label="Use this account"
        value={active}
        onChange={on => {
          setActive(on);
          markChanged(true);
        }}
      />
      {problem ? <Notice kind="error" text={problem} /> : null}
      <Button title="Save" onPress={save} loading={put.isPending} disabled={!changed} style={styles.save} />

      {saved?.is_active && !changed ? (
        <>
          <TextField
            label="Send a test to"
            value={to}
            onChangeText={setTo}
            autoCapitalize="none"
            placeholder={isEmail ? 'you@example.com' : '9876543210'}
            keyboardType={isEmail ? 'email-address' : 'phone-pad'}
          />
          {isEmail ? (
            <Button title="Send test" variant="secondary" loading={test.isPending} onPress={() => sendTest()} />
          ) : (
            <>
              <Button
                title="Test: attendance marked"
                variant="secondary"
                disabled={test.isPending}
                onPress={() => sendTest('attendance')}
              />
              <Button
                title="Test: reminder"
                variant="secondary"
                disabled={test.isPending}
                onPress={() => sendTest('reminder')}
              />
              <Button
                title="Test: login code"
                variant="secondary"
                disabled={test.isPending}
                onPress={() => sendTest('login_code')}
              />
            </>
          )}
        </>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13, lineHeight: 19, color: colors.textSecondary, marginTop: -8, marginBottom: 16 },
  save: { marginBottom: 20 },
});
