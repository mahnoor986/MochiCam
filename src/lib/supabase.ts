// the connection to MochiCam's Supabase project (accounts, the photos table, private photo storage).
//
// the URL and the publishable key are MEANT to be public: they only say which project to talk to. what protects
// everyone's photos is row level security inside the database (see the migration), not hiding these two values.
// NEVER put the project's service_role / secret key in this app.
import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://fkdikwbcruzeqvrcjxwb.supabase.co';
const PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_gX6BP2v0xlCMjaATfzP_yw_mkv16f-2';

/**
 * only the Playwright build sets EXPO_PUBLIC_E2E=1: it signs in a fake test user and skips the cloud, so the browser
 * tests don't create real accounts. real builds never set it (and the database refuses anyone without a real login).
 */
export const FAKE_BACKEND = process.env.EXPO_PUBLIC_E2E === '1';

export const supabase = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

/** name of the private bucket every photo lives in, under a folder named after the owner's user id */
export const PHOTO_BUCKET = 'photos';
