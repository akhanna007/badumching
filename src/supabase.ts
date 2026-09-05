import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
// Newer projects issue an `sb_publishable_…` key; older ones a JWT "anon" key. Either works here.
const publicKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as
  | string
  | undefined

/**
 * The Supabase client, or null until VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
 * are set in .env (or .env.local). Without it the app runs exactly as before, on localStorage only.
 */
export const supabase: SupabaseClient | null = url && publicKey ? createClient(url, publicKey) : null
