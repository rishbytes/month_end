import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://elyfnadlbiqcvenlmogl.supabase.co";
const SUPABASE_KEY = "sb_publishable_VMlVPgbLuhcGX27Pe-05qg_vhQvayy8";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY); 