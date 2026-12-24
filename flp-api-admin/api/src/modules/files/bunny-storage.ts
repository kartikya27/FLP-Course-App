// Private file storage in a Bunny Storage zone (lesson PDFs). Files are never given a public
// address: the API reads them with the zone's password and streams them to signed-in students.
export interface FileStorage {
  put(path: string, body: Buffer, contentType: string): Promise<void>;
  get(path: string): Promise<Buffer>;
  remove(path: string): Promise<void>;
}

export function createBunnyStorage(opts: {
  zone: string;
  accessKey: string;
  // The zone's main region: empty for Falkenstein (storage.bunnycdn.com), or e.g. "sg", "ny", "uk".
  region?: string;
  fetch?: typeof globalThis.fetch;
}): FileStorage {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const host = opts.region ? `${opts.region}.storage.bunnycdn.com` : 'storage.bunnycdn.com';
  const url = (path: string) =>
    `https://${host}/${encodeURIComponent(opts.zone)}/${path.split('/').map(encodeURIComponent).join('/')}`;

  async function call(path: string, init: RequestInit) {
    const res = await doFetch(url(path), {
      ...init,
      headers: { AccessKey: opts.accessKey, ...(init.headers as Record<string, string> | undefined) },
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok && !(init.method === 'DELETE' && res.status === 404)) {
      throw new Error(`Bunny Storage answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }
    return res;
  }

  return {
    async put(path, body, contentType) {
      await call(path, { method: 'PUT', body: new Uint8Array(body), headers: { 'content-type': contentType } });
    },
    async get(path) {
      const res = await call(path, { method: 'GET' });
      return Buffer.from(await res.arrayBuffer());
    },
    async remove(path) {
      await call(path, { method: 'DELETE' });
    },
  };
}
