import { createHash, timingSafeEqual } from 'node:crypto';

export interface IntegrationKey {
  name: string;
  hash: Buffer;
}

export function parseIntegrationKeys(value: string): IntegrationKey[] {
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const match = /^([\w-]+):([0-9a-f]{64})$/i.exec(entry);
      if (!match) throw new Error('INTEGRATION_KEY_HASHES entries must look like "lms:<64 hex characters>"');
      return { name: match[1]!, hash: Buffer.from(match[2]!, 'hex') };
    });
}

export function hashIntegrationKey(key: string): Buffer {
  return createHash('sha256').update(key).digest();
}

export function findIntegrationClient(keys: IntegrationKey[], key: string): string | null {
  const hash = hashIntegrationKey(key);
  return keys.find((candidate) => timingSafeEqual(candidate.hash, hash))?.name ?? null;
}
