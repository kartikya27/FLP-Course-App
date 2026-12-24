import type { SupabaseClient } from '@supabase/supabase-js';
import type { CreatePhoneUser } from '../modules/integration/people.service.js';

// phone_confirm: the person can log in with an OTP right away; no SMS is sent now.
export function createPhoneUserWith(supabase: SupabaseClient): CreatePhoneUser {
  return async (phone) => {
    const { data, error } = await supabase.auth.admin.createUser({ phone, phone_confirm: true });
    if (error) throw error;
    return { id: data.user.id };
  };
}
