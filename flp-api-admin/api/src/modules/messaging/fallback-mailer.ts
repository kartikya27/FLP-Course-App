import { MessagingError, type Mailer } from './messaging.js';

// Tries each mailer in order until one takes the email. onFailure hears about every one that
// failed, so a broken provider shows in the log even while another one covers for it.
export function createFallbackMailer(
  mailers: Mailer[],
  onFailure?: (failure: { provider: string; reason: string }) => void,
): Mailer {
  return {
    provider: mailers.map((m) => m.provider).join(' → '),
    providers: mailers,
    async send(message) {
      const failures: string[] = [];
      for (const mailer of mailers) {
        try {
          await mailer.send(message);
          return;
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          failures.push(reason);
          onFailure?.({ provider: mailer.provider, reason });
        }
      }
      throw new MessagingError('email', 0, failures.join('; '));
    },
  };
}
