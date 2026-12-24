// Settings baked into the admin panel when it is built (Vite reads VITE_* variables at build time).
// On a host like Vercel they come from the project's Environment Variables, not from .env.
export const REQUIRED_SETTINGS = ['VITE_API_URL', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] as const

export function missingSettings(env: Record<string, unknown> = import.meta.env): string[] {
  return REQUIRED_SETTINGS.filter((name) => typeof env[name] !== 'string' || !(env[name] as string).trim())
}
