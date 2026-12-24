import type { ZoomApi } from '../../src/modules/zoom/zoom-api.js';

export interface FakeZoom extends ZoomApi {
  created: Array<{ host: string; topic: string; startsAt: Date; durationMinutes: number }>;
  updated: Array<{ meetingId: string; changes: object }>;
  deleted: string[];
  ended: string[];
  reset(): void;
}

// Records what the API asked Zoom to do; meeting ids count up from 900000001.
export function createFakeZoom(): FakeZoom {
  let next = 900000001;
  const fake: FakeZoom = {
    defaultHost: 'host@flp.test',
    created: [],
    updated: [],
    deleted: [],
    ended: [],
    async createMeeting(input) {
      fake.created.push(input);
      const id = String(next++);
      return { id, passcode: `pass-${id}`, joinUrl: `https://zoom.us/j/${id}` };
    },
    async updateMeeting(meetingId, changes) {
      fake.updated.push({ meetingId, changes });
    },
    async deleteMeeting(meetingId) {
      fake.deleted.push(meetingId);
    },
    async endMeeting(meetingId) {
      fake.ended.push(meetingId);
    },
    async startUrl(meetingId) {
      return `https://zoom.us/s/${meetingId}?zak=host-token`;
    },
    reset() {
      next = 900000001;
      fake.created = [];
      fake.updated = [];
      fake.deleted = [];
      fake.ended = [];
    },
  };
  return fake;
}

import type { BunnyStream, BunnyVideoStatus } from '../../src/modules/bunny/bunny-stream.js';

export interface FakeBunny extends BunnyStream {
  fetched: Array<{ url: string; title: string }>;
  statuses: Map<string, BunnyVideoStatus>;
  failNextFetch: boolean;
  uploads: string[];
}

export function createFakeBunny(): FakeBunny {
  let next = 1;
  const fake: FakeBunny = {
    fetched: [],
    statuses: new Map(),
    failNextFetch: false,
    uploads: [],
    async createUpload(title) {
      fake.uploads.push(title);
      const videoId = `bunny-upload-${next++}`;
      return { videoId, libraryId: 'lib-1', expiresAt: 2_000_000_000, signature: 'sig', endpoint: 'https://video.bunnycdn.com/tusupload' };
    },
    async fetchVideo(url, title) {
      if (fake.failNextFetch) {
        fake.failNextFetch = false;
        throw new Error('Bunny could not fetch the file');
      }
      fake.fetched.push({ url, title });
      const id = `bunny-video-${next++}`;
      fake.statuses.set(id, 'processing');
      return id;
    },
    async videoStatus(videoId) {
      return fake.statuses.get(videoId) ?? 'failed';
    },
  };
  return fake;
}
