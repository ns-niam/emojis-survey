import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

export function isValidSupabaseUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value.trim());
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

let backendConfigError = '';
let client: SupabaseClient | null = null;

if (!url || !key) {
  backendConfigError = 'Backend is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see README).';
} else if (!isValidSupabaseUrl(url)) {
  backendConfigError =
    'Invalid VITE_SUPABASE_URL: use the full HTTP or HTTPS Project URL from Supabase Settings → API, for example https://<project-ref>.supabase.co.';
} else {
  client = createClient(url, key, { auth: { persistSession: true, storageKey: 'emoji-survey-researcher-auth' } });
}

/** null when backend settings are missing or invalid; the UI then shows the setup error. */
export const supabase: SupabaseClient | null = client;
export const BACKEND_CONFIG_ERROR = backendConfigError;
