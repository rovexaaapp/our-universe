import { createClient } from '@supabase/supabase-js';
import {createSignedMediaCache} from './signed-media';

const url = import.meta.env.VITE_SUPABASE_URL || 'https://qjspxavmaxgtzuzxmwkz.supabase.co';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_sCcHQWAqn3rZo0cxSQndSg_q0Htp-lH';
export const db = createClient(url, key, {
  auth: {storage: window.sessionStorage, detectSessionInUrl: false},
});

export const bucket = db.storage.from('universe-media');
const mediaAccess=createSignedMediaCache(async (paths,expiresIn)=>{
  if(paths.length===1){
    const {data,error}=await bucket.createSignedUrl(paths[0],expiresIn);
    if(error)throw error;
    return new Map([[paths[0],data.signedUrl]]);
  }
  const {data,error}=await bucket.createSignedUrls(paths,expiresIn);
  if(error)throw error;
  return new Map(data.filter(item=>!item.error).map(item=>[item.path,item.signedUrl]));
});

let activeSession=null;
let authGeneration=0;
let memberCheck;

function sessionKey(session) {
  if(!session?.access_token)return null;
  try {
    const payload=session.access_token.split('.')[1].replaceAll('-','+').replaceAll('_','/');
    const {session_id:sessionId}=JSON.parse(atob(payload));
    // This claim only identifies the cache across token refreshes. Auth and RLS verify access.
    if(sessionId)return `${session.user.id}:${sessionId}`;
  } catch {/* Older sessions and test fixtures use the access token as their scope. */}
  return session.access_token;
}

function observeSession(key) {
  if(key===activeSession)return;
  activeSession=key;
  authGeneration++;
  memberCheck=undefined;
  mediaAccess.setScope(key?authGeneration:null);
}

// Avoid any Auth call while Supabase is dispatching an auth event.
db.auth.onAuthStateChange((_event,session)=>observeSession(sessionKey(session)));

export async function membership(authResult) {
  const before=authGeneration;
  const {data:{session}} = await db.auth.getSession();
  const key=sessionKey(session);
  if(before!==authGeneration&&key!==activeSession)return null;
  observeSession(key);
  if(!key)return null;
  if(memberCheck&&performance.now()<memberCheck.until)return memberCheck.promise;

  const generation=authGeneration;
  const check={until:Infinity};
  memberCheck=check;
  check.promise=(async()=>{
    try {
      // A successful sign-in or setSession already returns the user from Auth.
      const verified=authResult?.session?.access_token===session.access_token?authResult.user:null;
      const user=verified??(await db.auth.getUser(session.access_token)).data.user;
      if(generation!==authGeneration)return null;
      if(!user){mediaAccess.setScope(null);return null;}
      const {data,error:roleError}=await db.from('site_members').select('role').eq('user_id',user.id).maybeSingle();
      if(generation!==authGeneration)return null;
      if(!data)mediaAccess.setScope(null);
      if(roleError)throw roleError;
      if(!data)return null;
      mediaAccess.setScope(generation);
      // The signed-in event and invitation completion can request the same verified membership.
      check.until=performance.now()+5_000;
      return {id:user.id,role:data.role};
    } finally {
      if(check.until===Infinity&&memberCheck===check)memberCheck=undefined;
    }
  })();
  return check.promise;
}

export async function rows(table, sort='created_at') {
  const query=db.from(table).select().order(sort);
  if(table==='memories'&&sort==='memory_date')query.order('created_at').order('id');
  const {data,error} = await query.limit(500);
  if (error) throw error;
  return data;
}

export const signedMedia=mediaAccess.get;
