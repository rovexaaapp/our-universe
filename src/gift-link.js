import {db, membership} from './data';

async function signInWithGift(token) {
  if (/^[A-Za-z0-9_-]{43}$/.test(token)) {
    const {data, error} = await db.functions.invoke('redeem-gift', {body: {token}});
    if (error || typeof data?.access_token !== 'string' || typeof data?.refresh_token !== 'string') return null;
    const {access_token,refresh_token} = data;
    const {data:auth,error:sessionError} = await db.auth.setSession({access_token,refresh_token});
    return sessionError?null:auth;
  }

  // The old invitation remains valid until the owner has verified its replacement.
  if (!/^[A-Za-z0-9_-]{50,240}$/.test(token)) return null;
  const {email,password} = JSON.parse(atob(token.replaceAll('-','+').replaceAll('_','/')));
  if (!/^gift-[a-f0-9]{24}@example\.com$/.test(email) || !/^[A-Za-z0-9_-]{43}$/.test(password)) return null;
  const {data,error} = await db.auth.signInWithPassword({email,password});
  return error?null:data;
}

export async function openGiftLink() {
  const fragment=window.location.hash;
  if(!fragment.startsWith('#gift='))return undefined;

  // The recipient’s key stays in the fragment and is removed before any network request.
  window.history.replaceState(null,'',window.location.pathname+window.location.search);
  const token=fragment.slice(6);
  try{
    const auth=await signInWithGift(token);
    if(!auth?.session)return false;
    if((await membership(auth).catch(()=>null))?.role==='viewer')return true;
    await db.auth.signOut({scope:'local'});
    return false;
  }catch{
    return false;
  }
}
