import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,ChevronLeft,ChevronRight,Expand,FileText,Image,LockKeyhole,Play,Search,Sparkles,X} from 'lucide-react';
import {localArchiveEnabled,localMediaAccept,selectLocalMemories} from './local-memories';
import {dateLabel,samples} from './story';
import {Mark} from './ui';
import './gallery.css';

const emptyMemories=[];

function mediaKind(item) {
  if(item.mime_type?.startsWith('video/'))return 'video';
  if(item.artwork||item.archiveUrl||item.localFile||item.storage_path)return 'image';
  return 'letter';
}

function mediaPath(item,variant) {
  return variant==='poster'?item?.thumbnail_path:item?.storage_path;
}

function useMedia(item,loadMedia,enabled,variant='original',attempt=0) {
  const [media,setMedia]=useState(null);
  const direct=variant==='poster'?item?.thumbnail_url:item?.artwork||item?.archiveUrl;
  const path=mediaPath(item,variant);
  const localFile=variant==='poster'?null:item?.localFile;
  useEffect(()=>{
    if(!enabled){setMedia(null);return;}
    if(!item||direct)return;
    if(localFile){
      const url=URL.createObjectURL(localFile);
      setMedia({item,url,attempt});
      return ()=>URL.revokeObjectURL(url);
    }
    if(!path)return;
    let active=true;
    loadMedia(path,{refresh:attempt>0}).then(url=>{
      if(active)setMedia({item,url,attempt});
    }).catch(()=>{
      if(active)setMedia({item,failed:true,attempt});
    });
    return ()=>{active=false;};
  },[item,direct,path,localFile,loadMedia,enabled,attempt]);
  if(!enabled)return {};
  return direct?{url:direct}:media?.item===item&&media?.attempt===attempt?media:{};
}

function MemoryThumbnail({item,loadMedia}) {
  const region=useRef(null);
  const [nearby,setNearby]=useState(false);
  const [failedSource,setFailedSource]=useState('');
  const [loaded,setLoaded]=useState(null);
  const type=mediaKind(item);
  const hasPreview=type==='image'||(type==='video'&&Boolean(item.thumbnail_url||item.thumbnail_path));
  const {url}=useMedia(item,loadMedia,nearby&&hasPreview,type==='video'?'poster':'original');
  useEffect(()=>{
    if(!region.current||!hasPreview)return;
    const node=region.current;
    if(!window.IntersectionObserver){setNearby(true);return;}
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting){setNearby(true);observer.disconnect();}
    },{rootMargin:'80px'});
    observer.observe(node);
    return ()=>observer.disconnect();
  },[hasPreview]);
  function rememberImage(event){
    const {naturalWidth,naturalHeight}=event.currentTarget;
    setLoaded({url,portrait:naturalHeight>naturalWidth});
  }
  return <span className={`album-art album-art--${type}${loaded?.url===url&&loaded?.portrait?' album-art--portrait':''}`} ref={region} aria-hidden="true">
    {type==='letter'?<FileText size={24}/>:type==='image'?<Image size={24}/>:null}
    {url&&url!==failedSource&&<img src={url} alt="" loading="lazy" decoding="async" onLoad={rememberImage}
      onError={()=>setFailedSource(url)}/>}
    {type==='video'&&<><span className="album-film">Video</span><span className="album-play"><Play size={15} fill="currentColor"/></span></>}
  </span>;
}

export function Gallery({memories,loadMedia,onLogin,localMemories,isFolderArchive,onImport,starIndex,
  onConstellation,onOpenEntry,onCloseEntry,isAlbumEntry=false,allowSamples=false,localMessages=[],recipientName,senderName,
  catalogLoading=false,onRetryCatalog,onVideo}) {
  const [year,setYear]=useState('');
  const [kind,setKind]=useState('all');
  const [query,setQuery]=useState('');
  const [selection,setSelection]=useState(null);
  const [personal,setPersonal]=useState(localMemories.length>0);
  const [importStatus,setImportStatus]=useState('');
  const [failed,setFailed]=useState(null);
  const [retry,setRetry]=useState(null);
  const [loaded,setLoaded]=useState(null);
  const [expanded,setExpanded]=useState(false);
  const [nativeFullscreen,setNativeFullscreen]=useState(false);
  const gallery=useRef(null);
  const focusEntry=useRef(null);
  const albumScroll=useRef(null);
  const backButton=useRef(null);
  const frame=useRef(null);
  const player=useRef(null);
  const playback=useRef(null);
  const gesture=useRef(null);
  const directory=useRef(null);
  const files=useRef(null);

  const fromStar=Number.isInteger(starIndex)&&!isAlbumEntry;
  const isLocal=(personal||fromStar)&&localMemories.length>0;
  const collection=isLocal?localMemories:memories?.length?memories:allowSamples?samples:emptyMemories;
  const showSamples=collection===samples;
  const entries=useMemo(()=>collection.map((item,originalIndex)=>({item,originalIndex,type:mediaKind(item)}))
    .sort((a,b)=>(b.item.memory_date??'').localeCompare(a.item.memory_date??'')||a.originalIndex-b.originalIndex),[collection]);
  const years=[...new Set(entries.map(({item})=>item.memory_date?.slice(0,4)).filter(Boolean))];
  const photos=entries.filter(entry=>entry.type==='image').length;
  const videos=entries.filter(entry=>entry.type==='video').length;
  const connection=navigator.connection;
  const canPrefetch=!connection?.saveData&&(!connection?.effectiveType||connection.effectiveType==='4g');
  const search=query.trim().toLocaleLowerCase();
  const shown=entries.filter(({item,type})=>(!year||item.memory_date?.startsWith(year))&&
    (kind==='all'||type===kind)&&(!search||[item.title,item.description,item.message,item.memory_date]
      .some(field=>field?.toLocaleLowerCase().includes(search))));
  const selectedIndex=selection&&selection.base===starIndex?selection.index:starIndex;
  const current=Number.isInteger(selectedIndex)?collection[selectedIndex]:null;
  const type=current&&mediaKind(current);
  const videoId=type==='video'?current.id:null;
  const viewing=Boolean(current);
  const sequence=fromStar?collection.map((item,originalIndex)=>({item,originalIndex})):
    shown.some(entry=>entry.originalIndex===selectedIndex)?shown:entries;
  const position=sequence.findIndex(entry=>entry.originalIndex===selectedIndex);
  const attempt=retry?.item===current?retry.attempt:0;
  const {url,failed:failedToLoad}=useMedia(current,loadMedia,viewing,'original',attempt);
  const {url:poster}=useMedia(current,loadMedia,type==='video','poster');
  const mediaError=failedToLoad||(failed?.item===current&&failed?.attempt===attempt);
  const mediaReady=loaded?.item===current&&loaded?.attempt===attempt;
  const next=position>=0?sequence[position+1]?.item:null;
  const nextPath=canPrefetch&&mediaReady&&!mediaError?next?.storage_path:null;
  const message=current?.message||(current&&isLocal&&localMessages.length?localMessages[selectedIndex%localMessages.length]:null);
  const closeDetail=()=>{
    setExpanded(false);
    setSelection(null);
    setRetry(null);
    onCloseEntry?.();
  };

  useEffect(()=>{
    if(!nextPath)return;
    const timer=window.setTimeout(()=>loadMedia(nextPath).catch(()=>{}),250);
    return ()=>window.clearTimeout(timer);
  },[nextPath,loadMedia]);

  useEffect(()=>{
    const video=player.current;
    if(!video||mediaError)return;
    return ()=>{
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  },[current,url,mediaError]);

  useEffect(()=>{
    if(videoId===null)return;
    return ()=>onVideo?.(videoId,false);
  },[videoId,onVideo]);

  useEffect(()=>{
    if(localMemories.length)setPersonal(true);
  },[localMemories]);

  useEffect(()=>{
    const syncFullscreen=()=>setNativeFullscreen(Boolean(frame.current&&document.fullscreenElement===frame.current));
    document.addEventListener('fullscreenchange',syncFullscreen);
    return ()=>document.removeEventListener('fullscreenchange',syncFullscreen);
  },[]);

  useEffect(()=>{
    const dialog=gallery.current?.closest('dialog');
    if(viewing){
      dialog?.scrollTo({top:0,behavior:'instant'});
      backButton.current?.focus({preventScroll:true});
      return;
    }
    const target=gallery.current?.querySelector(`[data-album-entry="${focusEntry.current}"]`);
    if(target){
      target.focus({preventScroll:true});
      if(dialog&&albumScroll.current!==null)dialog.scrollTop=albumScroll.current;
      else target.scrollIntoView({block:'nearest'});
    }
  },[viewing]);

  function openEntry(originalIndex,replace=false){
    const item=collection[originalIndex];
    if(!item)return;
    setFailed(null);
    setRetry(null);
    if(item.storage_path)loadMedia(item.storage_path).catch(()=>{});
    if(!replace){
      focusEntry.current=originalIndex;
      albumScroll.current=gallery.current?.closest('dialog')?.scrollTop??null;
    }
    if(!fromStar&&onOpenEntry)onOpenEntry(originalIndex,{replace});
    else setSelection({base:starIndex,index:originalIndex});
  }

  function markReady(){setLoaded({item:current,attempt});}

  function readyVideo(event){
    const video=event.currentTarget;
    if(playback.current?.item===current&&Number.isFinite(video.duration)){
      video.currentTime=Math.min(playback.current.time,Math.max(0,video.duration-.1));
      if(retry?.item===current&&retry.resume)video.play().catch(()=>{});
    }
    markReady();
  }

  function retryMedia(resume=false){
    setRetry({item:current,attempt:attempt+1,resume});
  }

  function advance(step){
    if(sequence.length<2)return;
    const next=sequence[(Math.max(0,position)+step+sequence.length)%sequence.length];
    openEntry(next.originalIndex,true);
  }

  function resetFilters() {
    setKind('all');
    setYear('');
    setQuery('');
  }

  function importMedia(event) {
    const input=event.currentTarget;
    const selected=Array.from(input.files);
    input.value='';
    if(!selected.length)return;
    const next=selectLocalMemories(selected);
    if(!next.length){setImportStatus('Choose a folder with supported photos or videos.');return;}
    onImport(next);
    resetFilters();
    setPersonal(true);
    setImportStatus(next.length===selected.length?'':`${selected.length-next.length} unsupported or empty files were skipped.`);
  }

  function toggleArchive() {
    setPersonal(!isLocal);
    resetFilters();
    setImportStatus('');
  }

  async function expandMedia() {
    if(document.fullscreenElement){await document.exitFullscreen();return;}
    if(player.current?.webkitEnterFullscreen){
      try{player.current.webkitEnterFullscreen();return;}catch{/* Use the in-page view. */}
    }
    if(frame.current?.requestFullscreen){
      try{await frame.current.requestFullscreen();return;}catch{/* Use the in-page view. */}
    }
    setExpanded(true);
  }

  async function closeExpandedMedia(){
    if(document.fullscreenElement===frame.current){await document.exitFullscreen();return;}
    setExpanded(false);
  }

  function trackSwipe(event){
    if(event.touches.length!==1||event.target===player.current){gesture.current=null;return;}
    const {clientX:x,clientY:y}=event.touches[0];
    gesture.current={x,y};
  }

  function swipeMemory(event){
    const start=gesture.current;
    gesture.current=null;
    const end=event.changedTouches[0];
    if(!start||!end)return;
    const dx=end.clientX-start.x;
    const dy=end.clientY-start.y;
    if(Math.abs(dx)>54&&Math.abs(dx)>Math.abs(dy)*1.35)advance(dx<0?1:-1);
  }

  const jumpMenu=isLocal&&!fromStar&&shown.length>1&&<label className="album-jump">Go to
    <select aria-label="Go to memory" value={viewing?String(shown.findIndex(entry=>entry.originalIndex===selectedIndex)):undefined}
      onChange={event=>openEntry(shown[Number(event.target.value)].originalIndex,viewing)}>
      {shown.map(({item},index)=><option key={item.id} value={index}>{item.title}</option>)}
    </select>
  </label>;

  return <div className="memory-album" ref={gallery} onKeyDown={event=>{
    if(event.key==='Escape'&&expanded){event.preventDefault();event.stopPropagation();setExpanded(false);}
  }}>
    {!viewing ? <>
      <div className="album-menu">
        {showSamples&&<span className="album-sample">Sample memories</span>}
        {isLocal&&<span className="archive-location"><LockKeyhole size={14}/> {isFolderArchive?'Private folder on this Mac':'This browser session'}</span>}
        <div className="album-links">
          {onConstellation&&<button className="text-button" onClick={onConstellation}><Sparkles size={15}/> Explore the stars</button>}
          {onLogin&&!isLocal&&!memories&&<button className="text-button" onClick={onLogin}><LockKeyhole size={14}/> Open private archive</button>}
        </div>
      </div>
      {entries.length>0&&<div className="album-filters">
        <div className="album-types" role="group" aria-label="Media type">
          {[['all',`All ${entries.length}`,entries.length],['image',`Photos ${photos}`,photos],['video',`Videos ${videos}`,videos]]
            .filter(([value,,count])=>value==='all'||count>0).map(([value,label])=>
              <button className="text-button" key={value} aria-pressed={kind===value} onClick={()=>setKind(value)}>{label}</button>)}
        </div>
        <div className="album-search-filters">
          <label className="album-search"><Search size={16} aria-hidden="true"/>
            <input type="search" placeholder="Find a memory" aria-label="Find a memory" value={query}
              onChange={event=>setQuery(event.target.value)} autoComplete="off"/>
          </label>
          {years.length>0&&<label className="album-year"><select aria-label="Memory year" value={year} onChange={event=>setYear(event.target.value)}>
            <option value="">All years</option>
            {years.map(value=><option key={value}>{value}</option>)}
          </select></label>}
        </div>
      </div>}
      {jumpMenu}
      {importStatus&&<p className="gallery-import-status" role="status">{importStatus}</p>}
      {shown.length ? <div className="album-grid">
        {shown.map(({item,originalIndex})=><button key={item.id} type="button" className="album-card" data-album-entry={originalIndex}
          aria-label={item.title} onClick={()=>openEntry(originalIndex)}>
          <MemoryThumbnail item={item} loadMedia={loadMedia}/>
          <span className="album-card-copy">
            <strong dir="auto">{item.title}</strong>
            {item.memory_date&&<time dateTime={item.memory_date}>{dateLabel(item.memory_date)}</time>}
          </span>
        </button>)}
      </div> : <div className="album-empty">
        {entries.length>0?<><p>No memories match these filters.</p><button className="text-button" onClick={resetFilters}>See all memories</button></>:
          catalogLoading?<p role="status">Opening your memories…</p>:
          onRetryCatalog?<><p role="status">The album couldn’t open.</p><button className="text-button" onClick={onRetryCatalog}>Try again</button></>:
            <p>Our memories will have a place here.</p>}
      </div>}
      {localArchiveEnabled&&onImport&&<details className="album-imports">
        <summary>Preview files from this device</summary>
        <div className="gallery-imports">
          <input ref={directory} type="file" webkitdirectory="" multiple hidden onChange={importMedia}/>
          <input ref={files} type="file" accept={localMediaAccept} multiple hidden onChange={importMedia}/>
          <button className="text-button" onClick={()=>directory.current.click()}>{localMemories.length?'Choose another folder':'Open memories folder'}</button>
          <button className="text-button" onClick={()=>files.current.click()}>Choose files</button>
          {localMemories.length>0&&<button className="text-button" onClick={toggleArchive}>{isLocal?'Back to gallery':'View local memories'}</button>}
        </div>
      </details>}
    </> : <>
      <div className="album-detail-menu">
        {(!fromStar||onCloseEntry)&&<button className="text-button" ref={backButton} onClick={closeDetail}><ArrowLeft size={16}/> Back to the album</button>}
        {fromStar&&<div className="eyebrow star-number">MEMORY STAR {String(selectedIndex+1).padStart(2,'0')} / {collection.length}</div>}
      </div>
      {jumpMenu}
      <div ref={frame} className={`gallery-frame album-frame ${fromStar?'picked-star':''} ${expanded?'album-frame-expanded':''}`}
        onTouchStart={trackSwipe} onTouchCancel={()=>{gesture.current=null;}} onTouchEnd={swipeMemory}>
        {url&&!mediaError ? type==='video' ?
          <video key={current.id+attempt} ref={player} controls playsInline preload={canPrefetch?'auto':'metadata'} src={url} poster={poster} aria-label={current.title}
            onPlay={()=>onVideo?.(videoId,true)}
            onLoadedMetadata={readyVideo} onTimeUpdate={event=>{
              if(event.currentTarget.currentTime>0)playback.current={item:current,time:event.currentTarget.currentTime,playing:!event.currentTarget.paused};
            }}
            onEnded={()=>{if(playback.current?.item===current)playback.current=null;}}
            onError={event=>{
              if(current.storage_path&&mediaReady&&attempt===0&&event.currentTarget.error?.code===2){
                retryMedia(Boolean(playback.current?.item===current&&playback.current.playing));
              }else setFailed({item:current,attempt});
            }}/> :
          <img key={current.id+attempt} src={url} alt={current.description||current.title} decoding="async"
            onLoad={markReady} onError={()=>setFailed({item:current,attempt})}/> : null}
        {(mediaError||!mediaReady)&&<div className={`album-media-status${mediaError?'':' album-media-status--waiting'}`} role="status">
          {mediaError?<><p>This memory couldn’t open.</p><button className="text-button" onClick={()=>retryMedia()}>Try again</button></>:
            type==='letter'?<><FileText size={24}/><p>A written memory</p></>:<p>Opening your memory…</p>}
        </div>}
        {(expanded||nativeFullscreen)&&<button className="icon-button album-fit" aria-label="Close full screen" autoFocus onClick={closeExpandedMedia}><X size={20}/></button>}
      </div>
      <div className="gallery-caption">
        <div>{showSamples&&<small className="eyebrow">SAMPLE ARTWORK</small>}
          <h3 dir="auto">{current.title}</h3>
          {current.memory_date&&<time dateTime={current.memory_date}>{dateLabel(current.memory_date)}</time>}
          {current.description&&<p dir="auto">{current.description}</p>}
        </div>
        {mediaReady&&!mediaError&&<button className="text-button album-expand" onClick={expandMedia}><Expand size={16}/> Full screen</button>}
      </div>
      {message&&<aside className="star-message">
        <Mark/><div><div className="eyebrow">{recipientName?`For ${recipientName}, from ${senderName}`:`From ${senderName}`}</div><p dir="auto">{message}</p></div>
      </aside>}
      <nav className="album-detail-controls" aria-label="Browse memories">
        <button className="text-button" aria-label="Previous memory" disabled={sequence.length<2} onClick={()=>advance(-1)}><ChevronLeft size={19}/> Previous</button>
        <span>{Math.max(0,position)+1} / {sequence.length}</span>
        <button className="text-button" aria-label="Next memory" disabled={sequence.length<2} onClick={()=>advance(1)}>Next <ChevronRight size={19}/></button>
      </nav>
    </>}
  </div>;
}
