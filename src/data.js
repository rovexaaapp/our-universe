import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL || 'https://qjspxavmaxgtzuzxmwkz.supabase.co';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_sCcHQWAqn3rZo0cxSQndSg_q0Htp-lH';
export const db = createClient(url, key, {
  auth: {storage: window.sessionStorage, detectSessionInUrl: false},
});

export async function membership() {
  const {data:{session}} = await db.auth.getSession();
  if (!session) return null;
  const {data:{user},error} = await db.auth.getUser();
  if (error || !user) return null;
  const {data,error: roleError} = await db.from('site_members').select('role').eq('user_id',user.id).maybeSingle();
  if (roleError) throw roleError;
  return data ? {id:user.id,role:data.role} : null;
}

export async function rows(table, sort='created_at') {
  const query=db.from(table).select().order(sort);
  if(table==='memories'&&sort==='memory_date')query.order('created_at').order('id');
  const {data,error} = await query.limit(500);
  if (error) throw error;
  return data;
}

export const bucket = db.storage.from('universe-media');
export async function signedMedia(path) {
  const {data,error} = await bucket.createSignedUrl(path,120);
  if (error) throw error;
  return data.signedUrl;
}
