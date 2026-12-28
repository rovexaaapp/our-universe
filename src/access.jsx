import React,{useState} from 'react';
import {ArrowRight,LogOut} from 'lucide-react';
import {db,membership} from './data';

export function Access({member,adminOnly=false,onComplete}) {
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  async function login(event){
    event.preventDefault();
    const form=event.currentTarget;
    const values=new FormData(form);
    setBusy(true);
    setStatus('');
    try{
      const {data,error}=await db.auth.signInWithPassword({email:values.get('email'),password:values.get('password')});
      if(error){setStatus('Sign-in failed. Check your email and password, then try again.');return;}
      const access=await membership(data);
      if(!access || (adminOnly && access.role!=='admin')){
        await db.auth.signOut({scope:'local'});
        setStatus('This account does not have access to this area.');
        return;
      }
      form.reset();
      onComplete?.();
    } catch {
      setStatus('The observatory could not connect. Try again in a moment.');
    } finally {setBusy(false);}
  }
  async function logout(){
    const {error}=await db.auth.signOut({scope:'local'});
    setStatus(error?'Sign-out could not finish. Please try again.':'');
    if(!error)onComplete?.();
  }
  if(member===undefined)return <p role="status">Checking access…</p>;
  if(member)return <div className="account-view">
    <p>{member.role==='admin'?'Signed in as Saeed.':'Your private archive is open.'}</p>
    {member.role==='admin'&&!adminOnly && <a className="text-button" href={`${import.meta.env.BASE_URL}admin/`}>Open Saeed’s observatory <ArrowRight size={15}/></a>}
    <button className="text-button" onClick={logout}>Sign out <LogOut size={16}/></button>
    <p role="status">{status}</p>
  </div>;
  return <form className="entry-form" onSubmit={login}>
    <label>Email<input type="email" name="email" autoComplete="username" required/></label>
    <label>Password<input type="password" name="password" autoComplete="current-password" required/></label>
    <button className="primary" type="submit" disabled={busy}>{busy?'Signing in…':'Sign in'} <ArrowRight size={16}/></button>
    {status&&<p role="status">{status}</p>}
  </form>;
}
