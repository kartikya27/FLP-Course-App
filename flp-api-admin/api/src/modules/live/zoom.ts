import { SignJWT } from 'jose';

export interface ZoomSigner {
  sdkKey: string;
  // Meeting SDK signature for an attendee (role 0), valid for 2 hours.
  sign(meetingNumber: string): Promise<string>;
}

const TWO_HOURS_S = 2 * 60 * 60;

export function createZoomSigner(opts: { sdkKey: string; sdkSecret: string }): ZoomSigner {
  const key = new TextEncoder().encode(opts.sdkSecret);
  return {
    sdkKey: opts.sdkKey,
    async sign(meetingNumber) {
      const iat = Math.floor(Date.now() / 1000) - 30;
      return new SignJWT({
        appKey: opts.sdkKey,
        sdkKey: opts.sdkKey,
        mn: meetingNumber,
        role: 0,
        tokenExp: iat + TWO_HOURS_S,
      })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setIssuedAt(iat)
        .setExpirationTime(iat + TWO_HOURS_S)
        .sign(key);
    },
  };
}
