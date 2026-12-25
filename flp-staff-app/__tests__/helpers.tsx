import type { Me, MyAttendance } from '../src/api/types';

type Reply = { status?: number; body: object };
type Handler = (request: { body: any; token: string | undefined }) => Reply;

/** Answers the app's requests; the keys look like "GET /me". Every request is kept in `calls`. */
export function fakeServer(handlers: Record<string, Handler>) {
  const calls: { key: string; body: any; token?: string }[] = [];

  globalThis.fetch = jest.fn(async (url: string, options: any) => {
    const key = `${options.method} ${url.split('/api')[1]}`;
    const token = options.headers.Authorization?.replace('Bearer ', '');
    const body = options.body ? JSON.parse(options.body) : undefined;
    calls.push({ key, body, token });
    const handler = handlers[key];
    if (!handler) throw new Error(`No answer for ${key}`);
    const { status = 200, body: answer } = handler({ body, token });
    return { ok: status < 400, status, json: async () => answer };
  }) as any;

  return { calls, count: (key: string) => calls.filter(call => call.key === key).length };
}

export const me = (change: Partial<Me> = {}): Me => ({
  id: 1,
  name: 'Asha Rao',
  email: 'asha@alpha.in',
  role: 'receptionist',
  must_change_password: false,
  institute: { id: 1, name: 'Alpha Coaching', type: 'coaching' },
  marks_attendance: true,
  access: { me: 'rw' },
  ...change,
});

export const attendance = (change: Partial<MyAttendance> = {}): MyAttendance => ({
  is_enabled: true,
  date: '2026-12-24',
  is_day_off: false,
  shift: { start: '09:00', end: '18:00' },
  offices: ['Office'],
  networks: [],
  today: null,
  records: [],
  ...change,
});
