import { AppError } from '../../lib/errors.js';

export interface ZoomMeeting {
  id: string;
  passcode: string;
  joinUrl: string;
}

export interface MeetingInput {
  host: string;
  topic: string;
  startsAt: Date;
  durationMinutes: number;
  agenda?: string;
}

export type MeetingChanges = Partial<Omit<MeetingInput, 'host'>>;

// Zoom Server-to-Server OAuth app: creates and runs class meetings in FLP's Zoom account.
export interface ZoomApi {
  // Zoom user that hosts meetings for teachers without their own Zoom user.
  defaultHost: string;
  createMeeting(input: MeetingInput): Promise<ZoomMeeting>;
  updateMeeting(meetingId: string, changes: MeetingChanges): Promise<void>;
  // Missing meetings are ignored.
  deleteMeeting(meetingId: string): Promise<void>;
  // Removes everyone from a running meeting.
  endMeeting(meetingId: string): Promise<void>;
  // A fresh host link (Zoom's start links expire after about two hours).
  startUrl(meetingId: string): Promise<string>;
}

const OAUTH_URL = 'https://zoom.us/oauth/token';
const API_URL = 'https://api.zoom.us/v2';
const MEETING_NOT_FOUND = 3001;

// Zoom wants "yyyy-MM-ddTHH:mm:ssZ" (no milliseconds).
const zoomTime = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');

function meetingBody(input: MeetingChanges) {
  const body: Record<string, unknown> = {};
  if (input.topic !== undefined) body.topic = input.topic.slice(0, 200);
  if (input.startsAt !== undefined) body.start_time = zoomTime(input.startsAt);
  if (input.durationMinutes !== undefined) body.duration = input.durationMinutes;
  if (input.agenda !== undefined) body.agenda = input.agenda.slice(0, 2000);
  return body;
}

class ZoomRequestError extends Error {
  constructor(
    readonly status: number,
    readonly zoomCode: number | undefined,
    message: string,
  ) {
    super(message);
  }
}

export function createZoomApi(opts: {
  accountId: string;
  clientId: string;
  clientSecret: string;
  defaultHost?: string;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
}): ZoomApi {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const timeoutMs = opts.timeoutMs ?? 10_000;
  let token: { value: string; expiresAt: number } | null = null;

  async function send(url: string, init: RequestInit): Promise<Response> {
    try {
      return await doFetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      throw new AppError(502, 'UPSTREAM_ERROR', 'Zoom did not respond. Please try again.');
    }
  }

  async function accessToken(): Promise<string> {
    if (token && token.expiresAt > Date.now()) return token.value;
    const basic = Buffer.from(`${opts.clientId}:${opts.clientSecret}`).toString('base64');
    const res = await send(
      `${OAUTH_URL}?grant_type=account_credentials&account_id=${encodeURIComponent(opts.accountId)}`,
      { method: 'POST', headers: { authorization: `Basic ${basic}` } },
    );
    if (!res.ok) throw new AppError(502, 'UPSTREAM_ERROR', 'Zoom refused the app keys. Check the Zoom keys in api/.env.');
    const body = (await res.json()) as { access_token: string; expires_in: number };
    // Renew a minute early.
    token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in - 60) * 1000 };
    return token.value;
  }

  async function request(method: string, path: string, body?: object): Promise<Response> {
    const res = await send(`${API_URL}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await accessToken()}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { code?: number; message?: string };
      throw new ZoomRequestError(res.status, err.code, err.message ?? `Zoom answered ${res.status}`);
    }
    return res;
  }

  async function call<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (err) {
      if (err instanceof ZoomRequestError) {
        throw new AppError(502, 'UPSTREAM_ERROR', `Zoom did not accept this: ${err.message}`);
      }
      throw err;
    }
  }

  const meetingPath = (meetingId: string) => `/meetings/${encodeURIComponent(meetingId)}`;

  return {
    defaultHost: opts.defaultHost ?? 'me',

    createMeeting: (input) =>
      call(async () => {
        const res = await request('POST', `/users/${encodeURIComponent(input.host)}/meetings`, {
          ...meetingBody(input),
          type: 2,
          timezone: 'Asia/Kolkata',
          settings: {
            auto_recording: 'cloud',
            join_before_host: false,
            waiting_room: false,
            mute_upon_entry: true,
            participant_video: false,
            host_video: true,
            approval_type: 2,
            meeting_authentication: false,
          },
        });
        const meeting = (await res.json()) as { id: number | string; password?: string; join_url: string };
        return { id: String(meeting.id), passcode: meeting.password ?? '', joinUrl: meeting.join_url };
      }),

    updateMeeting: (meetingId, changes) =>
      call(async () => {
        await request('PATCH', meetingPath(meetingId), meetingBody(changes));
      }),

    deleteMeeting: (meetingId) =>
      call(async () => {
        try {
          await request('DELETE', meetingPath(meetingId));
        } catch (err) {
          if (err instanceof ZoomRequestError && (err.status === 404 || err.zoomCode === MEETING_NOT_FOUND)) return;
          throw err;
        }
      }),

    endMeeting: (meetingId) =>
      call(async () => {
        await request('PUT', `${meetingPath(meetingId)}/status`, { action: 'end' });
      }),

    startUrl: (meetingId) =>
      call(async () => {
        const res = await request('GET', meetingPath(meetingId));
        return ((await res.json()) as { start_url: string }).start_url;
      }),
  };
}
