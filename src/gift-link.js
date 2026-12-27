import {db, membership} from './data';

export async function openGiftLink() {
  const fragment=window.location.hash;
  if(!fragment.startsWith('#gift='))return undefined;

  // The recipient’s key stays in the fragment and is removed before any network request.
  window.history.replaceState(null,'',window.location.pathname+window.location.search);
  const token=fragment.slice(6);
  if(!/^[A-Za-z0-9_-]{50,240}$/.test(token))return false;

  try{
    const json=atob(token.replaceAll('-','+').replaceAll('_','/'));
    const {email,password}=JSON.parse(json);
    if(!/^gift-[a-f0-9]{24}@example\.com$/.test(email)||!(/^[A-Za-z0-9_-]{43}$/.test(password)))return false;
    const {error}=await db.auth.signInWithPassword({email,password});
    if(error)return false;
    if((await membership())?.role==='viewer')return true;
    await db.auth.signOut({scope:'local'});
    return false;
  }catch{
    return false;
  }
}
