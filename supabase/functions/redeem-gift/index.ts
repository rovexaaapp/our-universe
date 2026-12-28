import {createClient} from 'npm:@supabase/supabase-js@2.121.0';
import {corsHeaders} from 'npm:@supabase/supabase-js@2.121.0/cors';
import {giftRedemptionHandler} from './handler.js';

function setting(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error('Gift invitation service is not configured.');
  return value;
}

const url = setting('SUPABASE_URL');
const serviceKey = setting('SUPABASE_SERVICE_ROLE_KEY');
const publicKey = setting('SUPABASE_ANON_KEY');
const authOptions = {auth: {persistSession: false, autoRefreshToken: false, detectSessionInUrl: false}};
const backend = createClient(url, serviceKey, authOptions);

Deno.serve(giftRedemptionHandler({
  origin: Deno.env.get('GIFT_FRONTEND_ORIGIN') || 'https://rovexaaapp.github.io',
  corsHeaders,
  async findViewer(digest: string) {
    const {data, error} = await backend.rpc('resolve_universe_gift_invitation', {digest});
    if (error) throw error;
    return data;
  },
  async issueSession(viewer: string) {
    const {data: account, error: accountError} = await backend.auth.admin.getUserById(viewer);
    if (accountError) throw accountError;
    const email = account.user?.email;
    if (!email || !/^gift-[a-f0-9]{24}@example\.com$/.test(email) || !account.user?.email_confirmed_at) return null;

    // generateLink exposes the token only to this function and does not send an email.
    const {data: link, error: linkError} = await backend.auth.admin.generateLink({type: 'magiclink', email});
    if (linkError) throw linkError;
    if (link.user?.id !== viewer || !link.properties?.hashed_token) return null;

    const auth = createClient(url, publicKey, authOptions).auth;
    const {data, error} = await auth.verifyOtp({type: 'email', token_hash: link.properties.hashed_token});
    if (error) throw error;
    return data.session;
  },
}));
