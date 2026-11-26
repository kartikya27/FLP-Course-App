import { createHash } from 'node:crypto';

export type BunnyVideoStatus = 'processing' | 'finished' | 'failed';

// What the admin panel needs to upload one file straight to Bunny (TUS), without our API key.
export interface BunnyUpload {
  videoId: string;
  libraryId: string;
  // Unix seconds after which the signature stops working.
  expiresAt: number;
  signature: string;
  endpoint: string;
}

export const BUNNY_TUS_ENDPOINT = 'https://video.bunnycdn.com/tusupload';
const UPLOAD_WINDOW_S = 6 * 60 * 60;

// Bunny's presigned TUS upload: sha256(library_id + api_key + expiration_time + video_id).
export function signBunnyUpload(opts: { libraryId: string; apiKey: string; videoId: string; expiresAt: number }): string {
  return createHash('sha256')
    .update(`${opts.libraryId}${opts.apiKey}${opts.expiresAt}${opts.videoId}`)
    .digest('hex');
}

// Bunny Stream: FLP's own video storage. Recordings are copied in by URL, so no file passes through us.
export interface BunnyStream {
  // Asks Bunny to download the file at `url`; returns the new video's id.
  fetchVideo(url: string, title: string): Promise<string>;
  videoStatus(videoId: string): Promise<BunnyVideoStatus>;
  // Creates an empty video and signs an upload for it.
  createUpload(title: string): Promise<BunnyUpload>;
}

const API = 'https://video.bunnycdn.com';

export function createBunnyStream(opts: {
  libraryId: string;
  apiKey: string;
  fetch?: typeof globalThis.fetch;
}): BunnyStream {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const library = `${API}/library/${encodeURIComponent(opts.libraryId)}`;

  async function call(path: string, init: RequestInit = {}) {
    const res = await doFetch(`${library}${path}`, {
      ...init,
      headers: { AccessKey: opts.apiKey, accept: 'application/json', 'content-type': 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Bunny answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json() as Promise<Record<string, unknown>>;
  }

  return {
    async fetchVideo(url, title) {
      const body = await call('/videos/fetch', { method: 'POST', body: JSON.stringify({ url, title }) });
      const id = body.id ?? body.guid ?? body.videoId;
      if (typeof id === 'string' && id) return id;
      // Older API versions answer without the id; find the video by its (unique) title.
      const found = await call(`/videos?search=${encodeURIComponent(title)}&itemsPerPage=5&orderBy=date`);
      const items = (found.items as Array<{ guid: string; title: string }> | undefined) ?? [];
      const match = items.find((v) => v.title === title);
      if (!match) throw new Error('Bunny accepted the file but the video was not found');
      return match.guid;
    },
    async createUpload(title) {
      const video = await call('/videos', { method: 'POST', body: JSON.stringify({ title }) });
      const videoId = video.guid;
      if (typeof videoId !== 'string' || !videoId) throw new Error('Bunny did not return the new video id');
      const expiresAt = Math.floor(Date.now() / 1000) + UPLOAD_WINDOW_S;
      return {
        videoId,
        libraryId: opts.libraryId,
        expiresAt,
        signature: signBunnyUpload({ libraryId: opts.libraryId, apiKey: opts.apiKey, videoId, expiresAt }),
        endpoint: BUNNY_TUS_ENDPOINT,
      };
    },
    async videoStatus(videoId) {
      const video = await call(`/videos/${encodeURIComponent(videoId)}`);
      // 0 created, 1 uploaded, 2 processing, 3 transcoding, 4 finished, 5 error, 6 upload failed.
      const status = Number(video.status);
      if (status === 4) return 'finished';
      if (status === 5 || status === 6) return 'failed';
      return 'processing';
    },
  };
}
