interface VercelLikeRequest {
  method?: string;
}

interface VercelLikeResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => {
    json: (body: unknown) => void;
    end: () => void;
  };
}

function cleanEnvValue(raw: string | undefined): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^['"`]+|['"`]+$/g, '').trim();
}

function normalizeSupabaseUrl(raw: string | undefined): string {
  const cleaned = cleanEnvValue(raw);
  if (!cleaned) return '';
  const candidate =
    !/^[a-z]+:\/\//i.test(cleaned) && /^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(cleaned)
      ? `https://${cleaned}`
      : cleaned;
  try {
    const parsed = new URL(candidate);
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

function cleanSupabaseKey(raw: string | undefined): string {
  return cleanEnvValue(raw)
    .replace(/^bearer\s+/i, '')
    .replace(/\s+/g, '');
}

function isSafePublicSupabaseKey(key: string): boolean {
  if (key.length < 16) return false;
  if (key.startsWith('sb_secret_')) return false;
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const payload = JSON.parse(atob(padded)) as { role?: unknown };
      if (payload.role === 'service_role' || payload.role === 'supabase_admin') {
        return false;
      }
    } catch {
      // Non-JWT or malformed payload — let Supabase client validate
    }
  }
  return true;
}

/**
 * Exposes ONLY the two public Supabase browser settings (URL + anon/publishable key)
 * when configured as runtime-only environment variables on Vercel (e.g. SUPABASE_URL
 * and SUPABASE_ANON_KEY). Private/service_role keys are never read or returned.
 */
export default function handler(req: VercelLikeRequest, res: VercelLikeResponse): void {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

  const url = normalizeSupabaseUrl(
    cleanEnvValue(env.VITE_SUPABASE_URL) ||
      cleanEnvValue(env.SUPABASE_URL) ||
      cleanEnvValue(env.NEXT_PUBLIC_SUPABASE_URL) ||
      cleanEnvValue(env.PUBLIC_SUPABASE_URL),
  );

  const anonKey = cleanSupabaseKey(
    cleanEnvValue(env.VITE_SUPABASE_ANON_KEY) ||
      cleanEnvValue(env.SUPABASE_ANON_KEY) ||
      cleanEnvValue(env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
      cleanEnvValue(env.PUBLIC_SUPABASE_ANON_KEY) ||
      cleanEnvValue(env.VITE_SUPABASE_PUBLISHABLE_KEY) ||
      cleanEnvValue(env.SUPABASE_PUBLISHABLE_KEY) ||
      cleanEnvValue(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
      cleanEnvValue(env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY) ||
      cleanEnvValue(env.SUPABASE_PUBLISHABLE_DEFAULT_KEY),
  );

  if (!url || !isSafePublicSupabaseKey(anonKey)) {
    res.status(200).json({ url: '', anonKey: '' });
    return;
  }

  res.status(200).json({ url, anonKey });
}
