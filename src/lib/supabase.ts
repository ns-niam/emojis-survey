import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** null when the backend is not configured — the app then refuses to run instead of faking storage. */
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: true, storageKey: 'emoji-survey-researcher-auth' } }) : null;

export const BACKEND_CONFIG_ERROR =
  'Backend is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see README).';
