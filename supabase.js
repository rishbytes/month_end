/**
 * Month End - Supabase Client Configuration
 *
 * Configured for vanilla JavaScript in browser environments without bundlers (e.g. VS Code Live Server).
 * Uses publishable/anon key only. NEVER expose the service-role or secret key here.
 */
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

export const SUPABASE_URL = "https://elyfnadlbiqcvenlmogl.supabase.co";
export const SUPABASE_KEY = "sb_publishable_VMlVPgbLuhcGX27Pe-05qg_vhQvayy8";

export const isConfigured = Boolean(
  SUPABASE_URL &&
  SUPABASE_KEY &&
  !SUPABASE_KEY.includes("YOUR_") &&
  SUPABASE_URL.startsWith("http")
);

export const supabase = isConfigured
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;

// Expose on window for backward compatibility
if (typeof window !== "undefined") {
  window.supabaseClient = supabase;
  window.supabaseConfigured = isConfigured;
}
