import { createHash } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';

// Signs a short-lived URL for a Bunny Stream video (a lesson or a class recording). `headers` are
// sent by the player with every request (Bunny's "allowed referrers" check needs a Referer).
export type Playback = { url: string; expiresAt: Date; headers?: Record<string, string> };
export type PlaybackProvider = (videoId: string | null) => Promise<Playback>;

export const playbackSchema = z.object({
  url: z.string(),
  expiresAt: z.date(),
  headers: z.record(z.string(), z.string()).optional(),
});

const THREE_HOURS_MS = 3 * 60 * 60 * 1000;

// Outside production, until Bunny Stream is configured, every video plays this one sample stream.
export function createSamplePlayback(url: string): PlaybackProvider {
  return async () => ({ url, expiresAt: new Date(Date.now() + THREE_HOURS_MS) });
}

// Bunny CDN token authentication. The token covers the whole video folder (token_path), so the
// player can load the playlist and every segment with the same token.
export function createBunnyPlayback(opts: {
  cdnHost: string;
  tokenKey: string;
  ttlSeconds?: number;
  now?: () => number;
  // When the library allows only listed referrers, the player sends this one.
  referer?: string;
}): PlaybackProvider {
  const ttl = opts.ttlSeconds ?? 3 * 60 * 60;
  const now = opts.now ?? Date.now;
  return async (videoId) => {
    if (!videoId) throw new AppError(404, 'VIDEO_NOT_READY', "This video hasn't been uploaded yet");
    const expires = Math.floor(now() / 1000) + ttl;
    const folder = `/${videoId}/`;
    const token = createHash('sha256')
      .update(`${opts.tokenKey}${folder}${expires}token_path=${folder}`)
      .digest('base64url');
    const query = `token=${token}&token_path=${encodeURIComponent(folder)}&expires=${expires}`;
    return {
      url: `https://${opts.cdnHost}${folder}playlist.m3u8?${query}`,
      expiresAt: new Date(expires * 1000),
      ...(opts.referer ? { headers: { Referer: opts.referer } } : {}),
    };
  };
}
