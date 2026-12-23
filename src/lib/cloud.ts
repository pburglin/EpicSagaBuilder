import { createClient } from '@supabase/supabase-js';
import type { Database } from '../types/supabase';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
if (Boolean(url) !== Boolean(key)) throw new Error('Set both Supabase variables.');
export const cloud = url && key ? createClient<Database>(url, key) : null;
export const inviteMode = import.meta.env.VITE_INVITE_CODE_MODE || 'none';

export function checked<T extends { data: unknown; error: { message: string } | null }>(result: T): T["data"] {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export async function authenticate(email: string, password: string, register: boolean, code: string) {
  if (!cloud) throw new Error('Supabase is unavailable.');
  if (!register) {
    checked(await cloud.auth.signInWithPassword({ email, password }));
    return;
  }
  if (inviteMode !== 'none') {
    let query = cloud.from('user_invites').select('id').eq('code', code);
    if (inviteMode === 'single_use') query = query.is('used_by', null);
    if (!checked(await query.maybeSingle())) throw new Error('Invalid or used invite code.');
  }
  // The database creates the profile and claims single-use invites atomically.
  const { session } = checked(await cloud.auth.signUp({
    email, password, options: {
      emailRedirectTo: window.location.origin,
      data: inviteMode === 'single_use' ? { signup_invite: code } : {},
    }
  }));
  if (!session) throw new Error('Check your email to confirm your account, then sign in.');
}
