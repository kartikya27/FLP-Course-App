export type BunnyVideoStatus = 'processing' | 'finished' | 'failed';

// Bunny Stream: FLP's own video storage. Recordings are copied in by URL, so no file passes through us.
export interface BunnyStream {
  // Asks Bunny to download the file at `url`; returns the new video's id.
  fetchVideo(url: string, title: string): Promise<string>;
  videoStatus(videoId: string): Promise<BunnyVideoStatus>;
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
