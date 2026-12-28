import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Public values only. The publishable key is safe in the app because row-level security protects the data.
// The service-role key must never be added here.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

export const cloudConfigured = url.length > 0 && publishableKey.length > 0;

let client: SupabaseClient | null = null;

/** The Supabase client, or null when the app was built without cloud settings. */
export function getSupabase(): SupabaseClient | null {
  if (!cloudConfigured) return null;
  if (client === null) {
    client = createClient(url, publishableKey, {
      auth: {
        storage: AsyncStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}
