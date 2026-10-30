import type { Lesson } from '../../db/schema/index.js';

export type PlaybackProvider = (lesson: Lesson) => Promise<{ url: string; expiresAt: Date }>;

const THREE_HOURS_MS = 3 * 60 * 60 * 1000;

// Outside production, until Bunny Stream is configured, every video plays this one sample stream.
export function createSamplePlayback(url: string): PlaybackProvider {
  return async () => ({ url, expiresAt: new Date(Date.now() + THREE_HOURS_MS) });
}
