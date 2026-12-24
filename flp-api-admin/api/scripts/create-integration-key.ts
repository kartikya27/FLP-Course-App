// Creates a key for an external system (the LMS).
// Usage: npm run integration:key -w api -- --name lms
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { hashIntegrationKey } from '../src/lib/integration-keys.js';

const { values } = parseArgs({ options: { name: { type: 'string', default: 'lms' } } });
if (!/^[\w-]+$/.test(values.name)) {
  console.error('The name may only have letters, digits, "-" and "_".');
  process.exit(1);
}
const key = `flpk_${randomBytes(32).toString('base64url')}`;

console.log(`Key for ${values.name} (shown once, enter it in the LMS):\n\n  ${key}\n`);
console.log(`Add this to INTEGRATION_KEY_HASHES of the API and restart it:\n\n  ${values.name}:${hashIntegrationKey(key).toString('hex')}\n`);
