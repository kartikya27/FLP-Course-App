import { AppError } from '../../lib/errors.js';

// The new order must name every existing item exactly once.
export function assertSameSet(given: string[], existing: string[]): void {
  const unique = new Set(given);
  const ok =
    unique.size === given.length &&
    given.length === existing.length &&
    existing.every((id) => unique.has(id));
  if (!ok) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The new order must list every item exactly once');
  }
}
