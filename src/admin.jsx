import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,BookOpen,Camera,Image,Layers,Orbit,Plus,Sparkles,Stars} from 'lucide-react';
import {Access} from './access';
import {bucket,db,rows,signedMedia} from './data';
import {worldRecordKey,worlds} from './story';
import {Dialog,Mark} from './ui';

const sections = {
  memories:{label:'Memories',icon:Camera,fields:[['title','Title'],['memory_date','Date','date'],['description','Story','textarea'],['message','Personal message','textarea']],media:true},
  planets:{label:'Planet editor',icon:Orbit,fields:[['name','Chapter heading'],['event_date','Event date','date'],['description','Chapter text','textarea'],['world_key','Destination','world']]},
  star_notes:{label:'Love notes',icon:Stars,fields:[['message','Love note','textarea'],['sort_order','Display order','number'],['published','Visible to viewer','checkbox']]},
  love_reasons:{label:'Reasons',icon:Sparkles,fields:[['reason','Reason','textarea'],['sort_order','Display order','number'],['published','Visible to viewer','checkbox']]},
  love_letters:{label:'Letter archive',icon:BookOpen,fields:[['title','Title'],['message','Letter','textarea'],['sort_order','Archive order','number']]},
  universe_settings:{label:'Settings',icon:Layers,fields:[['site_title','Opening title'],['dedication','Dedication'],['intro_text','Opening text','textarea'],['favoriteNote','Neptune keepsake','textarea'],['confessionNote','Saturn keepsake','textarea']]},
  universe_wishes:{label:'Future wishes',icon:Stars,fields:[['message','Wish','textarea'],['published','Visible to viewer','checkbox']]},
  universe_surprise:{label:'Midnight surprise',icon:Sparkles,fields:[['message','New Year letter','textarea'],['published','Release at Cairo midnight','checkbox']]},
};

const allowed=['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'];
const caption = item => item.title || item.name || item.message || item.reason || 'Untitled';
const migratedFields={planets:['world_key'],star_notes:['published','sort_order'],love_reasons:['published','sort_order']};
const recordOrder={love_letters:'sort_order',universe_surprise:'release_at'};
const settingsLimits={site_title:120,dedication:120,intro_text:1500,favoriteNote:1500,confessionNote:1500};
const keepsakeFields=['favoriteNote','confessionNote'];
const optional=(table,field)=>field==='description'||keepsakeFields.includes(field)||(table==='memories'&&field==='message');

function CelebrationPreview({message}) {
  const canvas=useRef();
  const current=useRef();
  const [fallback,setFallback]=useState(false);
  useEffect(()=>{
    let active=true;
    import('./space').then(({Space})=>{
      if(!active)return;
      try {
        current.current=new Space(canvas.current,{onSelect(){},onStar(){},onError(){setFallback(true);},onReady(){}});
        current.current.go('midnight',true);
        current.current.celebrate();
      } catch {setFallback(true);}
    }).catch(()=>{if(active)setFallback(true);});
    return ()=>{active=false;current.current?.dispose();};
  },[]);
  return <>
    <div className="admin-sky"><canvas ref={canvas} aria-hidden="true"/>{fallback&&<span>Illustrated preview</span>}</div>
    <p dir="auto">{message || 'The letter will appear here after you write it.'}</p>
    <button className="text-button" onClick={()=>current.current?.celebrate()}>Replay celebration <Sparkles size={15}/></button>
  </>;
}

export default function Admin({member}) {
  const [section,setSection]=useState('overview');
  const [collection,setCollection]=useState({});
  const [selected,setSelected]=useState(null);
  const [status,setStatus]=useState('');
  const [query,setQuery]=useState('');
  const [busy,setBusy]=useState(false);
  const [preview,setPreview]=useState(null);
  const editor=useRef(null);
  const administrator=member?.role==='admin';
  const config=sections[section==='media'?'memories':section];
  const table=section==='media'?'memories':section;

  async function refresh(name) {
    try {
      const items=await rows(name,recordOrder[name]??'created_at');
      setCollection(prev=>({...prev,[name]:items}));
    } catch {setCollection(prev=>({...prev,[name]:null}));}
  }
  useEffect(()=>{
    if(!administrator){setCollection({});setSelected(null);setPreview(null);return;}
    let active=true;
    for(const name of Object.keys(sections)){
      rows(name,recordOrder[name]??'created_at')
        .then(items=>{if(active)setCollection(prev=>({...prev,[name]:items}));})
        .catch(()=>{if(active)setCollection(prev=>({...prev,[name]:null}));});
    }
    return ()=>{active=false;};
  },[administrator,member?.id]);
  useEffect(()=>()=>{if(preview?.localUrl)URL.revokeObjectURL(preview.url);},[preview]);
  function switchTo(next){
    if(busy)return;
    setSection(next);setSelected(null);setStatus('');setQuery('');
  }
  const overviewRows=[
    ['Memories',collection.memories?.length],['Photos',collection.memories?.filter(item=>item.mime_type?.startsWith('image/')).length],
    ['Videos',collection.memories?.filter(item=>item.mime_type?.startsWith('video/')).length],
    ['Love notes',collection.star_notes?.length],['Reasons',collection.love_reasons?.length],
    ['Archived letters',collection.love_letters?.length],
    ['Chapters edited',collection.planets?.length],['Midnight letter',collection.universe_surprise?.length ? 'Saved' : '—'],
  ];
  const edit=item=>{if(!busy){setStatus('');setSelected(item);}};
  const records=['universe_surprise','universe_settings'].includes(table) ? collection[table]?.length ? collection[table]:[{key:table==='universe_surprise'?'new-year-2027':'public-copy'}] :
    (collection[table]??[]).filter(row=>section!=='media'||row.storage_path);
  const search=query.trim().toLowerCase();
  const visibleRecords=records.filter(item=>caption(item).toLowerCase().includes(search)||item.message?.toLowerCase().includes(search));
  const missing=config&&['love_letters','universe_wishes','universe_surprise','universe_settings'].includes(table)&&collection[table]===null;
  // These legacy-table columns were introduced together with universe_settings.
  const publicationReady=Array.isArray(collection.universe_settings);
  const recipientSettings=collection.universe_settings?.[0];
  const giftReady=import.meta.env.VITE_PRIVATE_DELIVERY==='1'||Object.hasOwn(recipientSettings??{},'gift_content');
  const fields=config?.fields.filter(([field])=>keepsakeFields.includes(field)||(table==='memories'&&field==='message')?giftReady:publicationReady||!migratedFields[table]?.includes(field));

  async function save(event) {
    event.preventDefault();
    if(!administrator || busy || missing || !selected)return;
    const form=event.currentTarget;
    const values=new FormData(form);
    const record={};
    for(const [key,,type] of fields){
      record[key]=type==='checkbox' ? values.has(key) : type==='number'? Number(values.get(key)||0):String(values.get(key) || '').trim() || null;
      if(type!=='checkbox' && type!=='date' && type!=='world' && type!=='number' && !optional(table,key) && !record[key]){
        setStatus('Enter the requested text before saving.');return;
      }
    }
    if(table==='universe_settings'&&giftReady){
      const before=selected.gift_content??{};
      const keepsakes=Object.fromEntries(keepsakeFields.map(field=>[field,record[field]]));
      if(keepsakeFields.some(field=>(before[field]??null)!==keepsakes[field]))record.gift_content={...before,...keepsakes};
      keepsakeFields.forEach(field=>delete record[field]);
    }
    const file=values.get('media');
    if(file?.size && (!allowed.includes(file.type) || file.size>80*1024*1024)){
      setStatus('Choose a supported photo or video under 80 MB.');return;
    }
    setBusy(true);
    let uploaded='';
    try {
      if(file?.size){
        setStatus('Uploading private media…');
        const extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','video/mp4':'mp4','video/webm':'webm'}[file.type];
        uploaded=`${member.id}/${crypto.randomUUID()}.${extension}`;
        const {error}=await bucket.upload(uploaded,file,{contentType:file.type,upsert:false});
        if(error){uploaded='';throw error;}
        record.storage_path=uploaded;
        record.mime_type=file.type;
      }
      setStatus('Saving…');
      if(table==='universe_surprise')record.key='new-year-2027';
      if(table==='universe_settings')record.key='public-copy';
      const request=selected.id ? db.from(table).update(record).eq('id',selected.id) :
        ['universe_surprise','universe_settings'].includes(table) ? db.from(table).upsert(record,{onConflict:'key'}) :
        db.from(table).insert(record);
      const {data,error}=await request.select().single();
      if(error)throw error;
      setSelected(data);
      if(file?.size)form.querySelector('[type=file]').value='';
      setStatus(selected.storage_path&&uploaded?'Saved. The prior file is retained in private Storage.':'Saved.');
      await refresh(table);
    } catch {
      // A failed response can arrive after the database committed. Keep the uploaded object
      // so it remains available if a refresh reveals a successful save.
      setStatus(uploaded?'Save could not be confirmed. The upload is in private Storage. Refresh the list before retrying.':'Could not save the changes. Check the connection and try again.');
    } finally {setBusy(false);}
  }

  async function remove() {
    if(!administrator || busy || !selected?.id || !confirm('Delete this entry from the archive?'))return;
    setBusy(true);
    try {
      const {error}=await db.from(table).delete().eq('id',selected.id).select('id').single();
      if(error)throw error;
      setStatus(selected.storage_path?'Entry deleted. Its file remains in private Storage.':'Entry deleted.');
      setSelected(null);
      await refresh(table);
    } catch {setStatus('This entry could not be deleted.');}
    finally {setBusy(false);}
  }

  async function previewEntry() {
    if(!administrator||busy||!editor.current)return;
    const values=new FormData(editor.current);
    const draft={
      title:values.get('title')||values.get('name')||values.get('site_title')||config.label,
      lines:['dedication','intro_text','description','message','reason',...keepsakeFields].map(key=>values.get(key)?.trim()).filter(Boolean),
    };
    const file=values.get('media');
    if(file?.size){
      if(!allowed.includes(file.type)){setStatus('Choose a supported photo or video for preview.');return;}
      setPreview({...draft,url:URL.createObjectURL(file),video:file.type.startsWith('video/'),localUrl:true});
    } else if(config.media&&selected.storage_path){
      setBusy(true);
      try {setPreview({...draft,url:await signedMedia(selected.storage_path),video:selected.mime_type?.startsWith('video/')});}
      catch {setStatus('This file could not be opened.');}
      finally {setBusy(false);}
    } else setPreview(draft);
  }

  function previewCelebration(){
    setPreview({celebration:true,title:'Midnight preview',message:'This sample message previews how the New Year celebration opens.'});
  }

  return <div className="admin-app">
    <header className="admin-top">
      <a className="brand" href="/"><Mark/><span>OUR UNIVERSE<small>THE OBSERVATORY</small></span></a>
      <a className="text-button" href="/"><ArrowLeft size={15}/> Back to the universe</a>
    </header>
    {!administrator ? <main className="admin-login">
      <div className="eyebrow">PRIVATE OBSERVATORY</div><h1>Welcome, <em>Saeed.</em></h1>
      {member && <p>Your account has viewer access. Sign out to switch accounts.</p>}
      <Access member={member} adminOnly/>
    </main> : <main className="admin-layout">
      <aside className="admin-nav" aria-label="Observatory sections">
        <button className={section==='overview'?'selected':''} onClick={()=>switchTo('overview')} disabled={busy}><Layers size={16}/> Overview</button>
        {Object.entries(sections).map(([name,item])=><button key={name} className={section===name?'selected':''} onClick={()=>switchTo(name)} disabled={busy}><item.icon size={16}/> {item.label}</button>)}
        <button className={section==='media'?'selected':''} onClick={()=>switchTo('media')} disabled={busy}><Image size={16}/> Media library</button>
        <Access member={member} adminOnly/>
      </aside>
      <section className="admin-content">
        <div className="eyebrow">SAEED’S OBSERVATORY</div>
        <h1>{section==='overview'?'The private archive':section==='media'?'Media library':config.label}</h1>
        {section==='overview' ? <>
          <div className="admin-metrics">{overviewRows.map(([label,value])=><div key={label}><strong>{value??'—'}</strong><span>{label}</span></div>)}</div>
          <button className="primary" onClick={()=>{switchTo('memories');setSelected({});}}>Add a memory <Plus size={17}/></button>
        </> : <>
          {missing && <p>The database update for this section is pending.{table==='universe_surprise' && ' The celebration preview is available.'}</p>}
          <div className="editor-heading">
            <label>Search <input value={query} onChange={event=>setQuery(event.target.value)} type="search"/></label>
            {!['universe_surprise','universe_settings'].includes(table)&&!missing&&<button className="primary" onClick={()=>edit({})} disabled={busy||collection[table]===undefined}>{table==='love_letters'?'New letter':section==='media'?'Add media':'New entry'} <Plus size={15}/></button>}
            {table==='universe_surprise' && <button className="text-button" onClick={previewCelebration}>Preview celebration <Sparkles size={15}/></button>}
          </div>
          <div className="editor-split">
            <div className="record-list" aria-label="Entries">
              {visibleRecords.length===0 && <p>No entries to show.</p>}
              {visibleRecords.map(item=><button key={item.id??item.key}
                className={selected&&(selected.id??selected.key)===(item.id??item.key)?'selected':''} onClick={()=>edit(item)} disabled={busy}>
                <span dir="auto">{table==='universe_surprise'?'New Year 2027':table==='universe_settings'?'Opening and keepsakes':caption(item)}</span><ArrowRight size={14}/></button>)}
            </div>
            {selected && !missing && <form className="edit-form" ref={editor} onSubmit={save} key={selected.id??selected.key??'new'}>
              {fields.map(([field,label,type])=><label key={field}>
                {label}{type==='textarea' ? <textarea name={field} aria-label={label} dir="auto" defaultValue={(keepsakeFields.includes(field)?selected.gift_content?.[field]:selected[field])??''} maxLength={settingsLimits[field]??16000} rows={5} required={!optional(table,field)}/> :
                  type==='checkbox' ? <input name={field} aria-label={label} type="checkbox" defaultChecked={selected[field]??false}/> :
                  type==='world' ? <select name={field} aria-label={label} defaultValue={selected[field]??''}><option value="">Match by event date</option>
                    {worlds.map(world=><option value={worldRecordKey(world.id)} key={world.id}>{world.name}</option>)}</select> :
                  <input name={field} aria-label={label} type={type||'text'} dir="auto" defaultValue={selected[field]??''} required={!type} maxLength={settingsLimits[field]??200}/>}
              </label>)}
              {table==='planets' && <small>Choose a destination or match one of the story dates. {worlds.filter(world=>world.date).map(world=>world.date).join(' · ')}</small>}
              {config.media && <>
                <label>{selected.storage_path?'Replace photo or video':'Private photo or video'}<input type="file" name="media" accept={allowed.join(',')}/></label>
                <small>JPEG, PNG, WebP, GIF, MP4 or WebM · up to 80 MB</small>
              </>}
              <div className="form-actions"><button className="primary" disabled={busy}>Save entry <ArrowRight size={15}/></button>
                {table!=='universe_surprise'&&<button type="button" className="text-button" onClick={previewEntry} disabled={busy}>{config.media?'Preview media':table==='love_letters'?'Preview letter':'Preview entry'}</button>}
                {selected.id&&<button type="button" className="text-button" onClick={remove} disabled={busy}>Delete entry</button>}</div>
            </form>}
          </div>
          {status&&<p role="status" className="editor-status">{status}</p>}
        </>}
      </section>
    </main>}
    {administrator&&preview&&<Dialog title={preview.title} kicker="PRIVATE PREVIEW" onClose={()=>setPreview(null)} wide>
      {preview.celebration ? <CelebrationPreview message={preview.message}/> : <>
        {preview.url&&<div className="gallery-frame">{preview.video ? <video src={preview.url} playsInline controls aria-label="Video preview"/> : <img src={preview.url} alt="Memory preview"/>}</div>}
        {preview.lines.map((line,index)=><p key={index} dir="auto" className="love-letter">{line}</p>)}
        {!preview.url&&!preview.lines.length&&<p>Fill in the entry to preview it here.</p>}
      </>}
    </Dialog>}
  </div>;
}
