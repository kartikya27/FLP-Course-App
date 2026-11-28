import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { BatchDetail, BatchSession, LiveClassDetail } from '../src/api/types';
import { apiFetch } from '../src/lib/api';
import { ApiError } from '../src/lib/api-error';
import { BatchScreen } from '../src/screens/batches/BatchScreen';
import { LiveClassScreen } from '../src/screens/live/LiveClassScreen';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { batch, liveClass } from './helpers/data';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;

const batchClass = (overrides: Partial<LiveClassDetail> = {}): LiveClassDetail => ({
  ...liveClass({ batch: { id: 'batch-1', name: 'A1 Jhotwara Batch' }, course: null }),
  attendance: { mode: 'online', modeChosen: false, status: null, canChangeMode: true },
  ...overrides,
});

describe('choosing how to attend a batch class', () => {
  async function show(data: LiveClassDetail, extra: Record<string, unknown> = {}) {
    routeApi(api, { '/v1/live-classes/live-1': data, ...extra });
    await renderWithQuery(<LiveClassScreen {...screenProps({ id: 'live-1' }, navigationStub())} />);
    await screen.findByText(data.title);
  }

  beforeEach(() => api.mockReset());

  it('asks online or offline, and saves offline', async () => {
    await show(batchClass(), {
      'PUT /v1/live-classes/live-1/attendance-mode': { mode: 'offline', modeChosen: true, status: null, canChangeMode: true },
    });

    expect(screen.getByText('How will you attend?')).toBeOnTheScreen();
    expect(screen.getByText(/You're marked present when you join/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Offline' }));

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/v1/live-classes/live-1/attendance-mode', {
        method: 'PUT',
        body: JSON.stringify({ mode: 'offline' }),
      }),
    );
  });

  it('explains offline attendance', async () => {
    await show(batchClass({ attendance: { mode: 'offline', modeChosen: true, status: null, canChangeMode: true } }));

    expect(screen.getByText(/Come to the classroom. Your teacher marks your attendance there./)).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Offline' })).toBeSelected();
  });

  it("shows the API's reason when the choice is locked", async () => {
    await show(batchClass(), {
      'PUT /v1/live-classes/live-1/attendance-mode': new ApiError(409, 'ALREADY_MARKED', 'Your teacher has already marked your attendance for this class'),
    });

    await fireEvent.press(screen.getByRole('radio', { name: 'Offline' }));

    expect(await screen.findByText('Your teacher has already marked your attendance for this class')).toBeOnTheScreen();
  });

  it('shows the mark once the teacher has taken attendance', async () => {
    await show(batchClass({ status: 'ended', attendance: { mode: 'offline', modeChosen: false, status: 'present', canChangeMode: false } }));

    expect(screen.getByText('You were marked present')).toBeOnTheScreen();
    expect(screen.getByText('Offline (in the classroom)')).toBeOnTheScreen();
    expect(screen.queryByText('How will you attend?')).toBeNull();
  });

  it('shows nothing about attendance for a class outside a batch', async () => {
    await show({ ...liveClass(), attendance: null });

    expect(screen.queryByText('How will you attend?')).toBeNull();
  });
});

describe('attendance on the batch page', () => {
  beforeEach(() => api.mockReset());

  const session = (overrides: Partial<BatchSession>): BatchSession => ({
    id: 's',
    title: 'Class',
    startsAt: '2026-11-20T11:00:00.000Z',
    endsAt: '2026-11-20T12:00:00.000Z',
    status: 'ended',
    canJoin: false,
    recordingCount: 0,
    attendance: { mode: 'online', modeChosen: false, status: null, canChangeMode: false },
    ...overrides,
  });

  it('shows totals, marks on past classes, and offline on coming ones', async () => {
    const future = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const detail: BatchDetail = {
      ...batch(),
      myMode: 'offline',
      attendance: { held: 4, present: 3, absent: 1 },
      sessions: [
        session({ id: 'a', title: 'Class 1', attendance: { mode: 'offline', modeChosen: false, status: 'present', canChangeMode: false } }),
        session({ id: 'b', title: 'Class 2', attendance: { mode: 'offline', modeChosen: false, status: 'absent', canChangeMode: false } }),
        session({
          id: 'c',
          title: 'Class 3',
          status: 'scheduled',
          startsAt: future.toISOString(),
          endsAt: new Date(future.getTime() + 3600_000).toISOString(),
          attendance: { mode: 'offline', modeChosen: false, status: null, canChangeMode: true },
        }),
      ],
    };
    routeApi(api, {
      '/v1/batches/batch-1': detail,
      '/v1/batches/batch-1/messages': [],
      'POST /v1/batches/batch-1/read': { ok: true },
    });
    await renderWithQuery(<BatchScreen {...screenProps({ id: 'batch-1' }, navigationStub())} />);

    await act(async () => {
      await fireEvent.press(await screen.findByRole('tab', { name: 'Classes' }));
    });

    expect(await screen.findByText('75%')).toBeOnTheScreen();
    expect(screen.getByText(/3 of 4 classes, 1 absent · You usually attend offline/)).toBeOnTheScreen();
    expect(screen.getByText('PRESENT')).toBeOnTheScreen();
    expect(screen.getByText('ABSENT')).toBeOnTheScreen();
    expect(screen.getByText('OFFLINE')).toBeOnTheScreen();
  });
});
