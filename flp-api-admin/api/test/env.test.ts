import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const required = {
  DATABASE_URL: 'postgresql://localhost:5432/flp',
  SUPABASE_URL: 'https://abc.supabase.co',
};

describe('loadEnv', () => {
  it('applies defaults', () => {
    const env = loadEnv(required);

    expect(env.PORT).toBe(4000);
    expect(env.HOST).toBe('0.0.0.0');
    expect(env.NODE_ENV).toBe('development');
    expect(env.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
  });

  it('rejects an invalid port', () => {
    expect(() => loadEnv({ ...required, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('requires DATABASE_URL and SUPABASE_URL', () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL[\s\S]*SUPABASE_URL/);
  });

  it('treats a blank optional value as not set, like a fresh copy of .env.example', () => {
    const env = loadEnv({ ...required, SUPABASE_SERVICE_ROLE_KEY: '' });

    expect(env.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
  });

  describe('demo OTP', () => {
    const demo = { DEMO_OTP_CODE: '123456', DEMO_AUTH_SECRET: 'x'.repeat(32) };

    it('is allowed outside production', () => {
      expect(loadEnv({ ...required, ...demo, APP_ENV: 'staging' }).DEMO_OTP_CODE).toBe('123456');
    });

    it('refuses to start in production', () => {
      expect(() => loadEnv({ ...required, ...demo, APP_ENV: 'production' })).toThrow(
        /DEMO_OTP_CODE must not be set when APP_ENV=production/,
      );
    });

    it('needs a long DEMO_AUTH_SECRET', () => {
      expect(() => loadEnv({ ...required, DEMO_OTP_CODE: '123456' })).toThrow(/DEMO_AUTH_SECRET/);
      expect(() =>
        loadEnv({ ...required, DEMO_OTP_CODE: '123456', DEMO_AUTH_SECRET: 'short' }),
      ).toThrow(/DEMO_AUTH_SECRET/);
    });

    it('must be six digits', () => {
      expect(() => loadEnv({ ...required, ...demo, DEMO_OTP_CODE: '12ab' })).toThrow(/DEMO_OTP_CODE/);
    });

    it('is off when blank', () => {
      expect(loadEnv({ ...required, DEMO_OTP_CODE: '', DEMO_AUTH_SECRET: '' }).DEMO_OTP_CODE).toBeUndefined();
    });
  });

  describe('demo admin login', () => {
    const admin = {
      DEMO_ADMIN_EMAIL: 'admin@flp.com',
      DEMO_ADMIN_PASSWORD: 'admin1234',
      DEMO_AUTH_SECRET: 'x'.repeat(32),
    };

    it('is allowed outside production', () => {
      expect(loadEnv({ ...required, ...admin }).DEMO_ADMIN_EMAIL).toBe('admin@flp.com');
    });

    it('refuses to start in production', () => {
      expect(() => loadEnv({ ...required, ...admin, APP_ENV: 'production' })).toThrow(
        /Demo admin login must not be set when APP_ENV=production/,
      );
    });

    it('needs both the email and the password', () => {
      expect(() => loadEnv({ ...required, ...admin, DEMO_ADMIN_PASSWORD: '' })).toThrow(/DEMO_ADMIN_PASSWORD/);
    });
  });

  describe('demo teacher login', () => {
    const teacher = { DEMO_TEACHER_PASSWORD: 'teacher1234', DEMO_AUTH_SECRET: 'x'.repeat(32) };

    it('is allowed outside production', () => {
      expect(loadEnv({ ...required, ...teacher }).DEMO_TEACHER_PASSWORD).toBe('teacher1234');
    });

    it('refuses to start in production', () => {
      expect(() => loadEnv({ ...required, ...teacher, APP_ENV: 'production' })).toThrow(
        /DEMO_TEACHER_PASSWORD must not be set when APP_ENV=production/,
      );
    });

    it('needs DEMO_AUTH_SECRET', () => {
      expect(() => loadEnv({ ...required, DEMO_TEACHER_PASSWORD: 'teacher1234' })).toThrow(/DEMO_AUTH_SECRET/);
    });
  });

  it("sends Bunny's player domain as the video Referer unless told otherwise", () => {
    expect(loadEnv(required).BUNNY_STREAM_REFERER).toBe('https://iframe.mediadelivery.net/');
    expect(loadEnv({ ...required, BUNNY_STREAM_REFERER: 'off' }).BUNNY_STREAM_REFERER).toBe('off');
    expect(loadEnv({ ...required, BUNNY_STREAM_REFERER: 'https://flp.test/' }).BUNNY_STREAM_REFERER).toBe('https://flp.test/');
    expect(() => loadEnv({ ...required, BUNNY_STREAM_REFERER: 'nope' })).toThrow(/BUNNY_STREAM_REFERER/);
  });
});
