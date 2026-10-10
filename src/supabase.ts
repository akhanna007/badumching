import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
// Newer projects issue an `sb_publishable_…` key; older ones a JWT "anon" key. Either works here.
const publicKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as
  | string
  | undefined

// The address this page opened on, read before the client below finds (and clears) what a sign-in
// link puts in the hash.
const launch = typeof window !== 'undefined' ? window.location.hash + window.location.search : ''

/** True when this page was opened from the sign-in email's link: the tokens, or an error, ride in the hash. */
export const openedFromSignInLink = /(^|[#&?])(access_token|refresh_token|error_code)=|[#&?]type=(magiclink|email|signup)\b/.test(launch)

/** What went wrong with the link that opened this page, if anything ("Email link is invalid or has expired"). */
export const signInLinkError: string | null = (() => {
  const m = /[#&?]error_description=([^&]*)/.exec(launch)
  return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : null
})()

/**
 * The Supabase client, or null until VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
 * are set in .env (or .env.local). Without it the app runs exactly as before, on localStorage only.
 */
export const supabase: SupabaseClient | null = url && publicKey ? createClient(url, publicKey) : null
