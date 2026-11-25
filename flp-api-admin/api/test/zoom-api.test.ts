import { describe, expect, it, vi } from 'vitest';
import { createZoomApi } from '../src/modules/zoom/zoom-api.js';

function jsonResponse(status: number, body: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Zoom API client', () => {
  it('gets an account token once and creates a recorded meeting in India time', async () => {
    const fetch = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      const href = String(url);
      if (href.startsWith('https://zoom.us/oauth/token')) return jsonResponse(200, { access_token: 'tok', expires_in: 3599 });
      return jsonResponse(201, { id: 81234567890, password: 'abc123', join_url: 'https://zoom.us/j/81234567890?pwd=x' });
    });
    const zoom = createZoomApi({ accountId: 'acc', clientId: 'cid', clientSecret: 'secret', fetch });

    const first = await zoom.createMeeting({
      host: 'meera@flp.com',
      topic: 'Pricing basics',
      startsAt: new Date('2030-01-15T14:00:00.000Z'),
      durationMinutes: 60,
    });
    await zoom.createMeeting({ host: 'me', topic: 'Second', startsAt: new Date('2030-01-16T14:00:00.000Z'), durationMinutes: 45 });

    expect(first).toEqual({ id: '81234567890', passcode: 'abc123', joinUrl: 'https://zoom.us/j/81234567890?pwd=x' });
    const tokenCalls = fetch.mock.calls.filter(([u]) => String(u).includes('/oauth/token'));
    expect(tokenCalls).toHaveLength(1);
    expect(String(tokenCalls[0]![0])).toBe('https://zoom.us/oauth/token?grant_type=account_credentials&account_id=acc');
    const tokenInit = tokenCalls[0]![1]!;
    expect((tokenInit.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from('cid:secret').toString('base64')}`);

    const [url, init] = fetch.mock.calls[1]! as [string, RequestInit];
    expect(url).toBe('https://api.zoom.us/v2/users/meera%40flp.com/meetings');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body as string)).toMatchObject({
      topic: 'Pricing basics',
      type: 2,
      start_time: '2030-01-15T14:00:00Z',
      duration: 60,
      timezone: 'Asia/Kolkata',
      settings: { auto_recording: 'cloud', join_before_host: false, waiting_room: false, mute_upon_entry: true },
    });
  });

  it('ends, updates and deletes meetings, ignoring a meeting Zoom no longer has', async () => {
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      if (href.includes('/oauth/token')) return jsonResponse(200, { access_token: 'tok', expires_in: 3599 });
      if (init?.method === 'DELETE') return jsonResponse(404, { code: 3001, message: 'Meeting does not exist' });
      return new Response(null, { status: 204 });
    });
    const zoom = createZoomApi({ accountId: 'acc', clientId: 'cid', clientSecret: 'secret', fetch });

    await zoom.endMeeting('81234567890');
    await zoom.updateMeeting('81234567890', { durationMinutes: 90 });
    await zoom.deleteMeeting('81234567890');

    const calls = fetch.mock.calls.slice(1).map(([u, i]) => [String(u), (i as RequestInit).method, (i as RequestInit).body]);
    expect(calls).toEqual([
      ['https://api.zoom.us/v2/meetings/81234567890/status', 'PUT', JSON.stringify({ action: 'end' })],
      ['https://api.zoom.us/v2/meetings/81234567890', 'PATCH', JSON.stringify({ duration: 90 })],
      ['https://api.zoom.us/v2/meetings/81234567890', 'DELETE', undefined],
    ]);
  });

  it('turns a Zoom error into a 502 with Zoom’s message', async () => {
    const fetch = vi.fn(async (url: string | URL | Request) =>
      String(url).includes('/oauth/token')
        ? jsonResponse(200, { access_token: 'tok', expires_in: 3599 })
        : jsonResponse(400, { code: 1001, message: 'User does not exist: nobody@flp.com.' }),
    );
    const zoom = createZoomApi({ accountId: 'acc', clientId: 'cid', clientSecret: 'secret', fetch });

    await expect(
      zoom.createMeeting({ host: 'nobody@flp.com', topic: 'x', startsAt: new Date(), durationMinutes: 30 }),
    ).rejects.toMatchObject({ statusCode: 502, code: 'UPSTREAM_ERROR', message: expect.stringContaining('User does not exist') });
  });
});
