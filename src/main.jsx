import React,{lazy,Suspense,useCallback,useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  ArrowDownRight,ArrowLeft,ArrowRight,AudioLines,LockKeyhole,RotateCcw,Sparkles,Volume2,VolumeX,
} from 'lucide-react';
import '@fontsource-variable/cormorant-garamond';
import '@fontsource-variable/cormorant-garamond/wght-italic.css';
import '@fontsource-variable/manrope';
import './style.css';
import './journey.css';
import localStory from 'universe:local-story';
import {db,membership,rows,signedMedia} from './data';
import {dateLabel,journey,midnight,sampleNotes,sampleReasons,samples,worldRecordKey,worlds} from './story';
import {Atlas,Dialog,Mark,NoteReader,PlanetIcon,Timeline} from './ui';
import {Access} from './access';
import {Gallery} from './gallery';
import {openGiftLink} from './gift-link';
import {JourneyNav,ViewControls} from './journey-navigation';
import {connectLocalArchive} from './local-memories';
import {watchHostedMidnight,watchLocalMidnight} from './midnight';
import {MidnightCountdown,MidnightLetter} from './midnight-letter';
import {publicArtwork} from './public-artwork';

const offlineReview=import.meta.env.MODE==='offline-review';
const privateDelivery=import.meta.env.VITE_PRIVATE_DELIVERY==='1'&&!offlineReview;
const basePath=import.meta.env.BASE_URL;
const ambience=offlineReview?undefined:import.meta.env.VITE_AMBIENCE_URL;
const Admin=lazy(()=>import('./admin'));
const isAdmin=!offlineReview&&location.pathname.replace(/\/$/,'')===`${basePath}admin`;
const localArchive=privateDelivery?Promise.resolve([]):connectLocalArchive();
const giftLink=privateDelivery&&!isAdmin&&location.hash.startsWith('#gift=')?openGiftLink():null;
const stages=new Set(['opening','overview',...worlds.map(world=>world.id)]);
const horizonStages=new Set(['opening','beginning','distance','reunion','love','memories','midnight']);
const panels=new Set(['atlas','timeline','keepsake','gallery','memory','notes','reasons','midnight','wishes','credits',
  ...(!offlineReview?['audio']:[]),...(!offlineReview&&!privateDelivery?['access']:[])]);
const readLocation=()=>{
  const [rawStage,...options]=location.hash.slice(1).split('/');
  if(rawStage==='letters')return {stage:'favorite',panel:'keepsake',star:null,guided:false,horizon:false};
  if(rawStage==='love'&&options.includes('letter'))return {stage:'love',panel:'keepsake',star:null,guided:options.includes('journey'),horizon:false};
  const stage=stages.has(rawStage)?rawStage:'opening';
  const star=options.find(option=>/^star-[1-9][0-9]{0,3}$/.test(option));
  return {stage,panel:options.find(option=>panels.has(option))??'',
    star:star?Number(star.slice(5))-1:null,
    guided:journey.includes(stage)&&options.includes('journey'),
    horizon:horizonStages.has(stage)&&options.includes('horizon')};
};

const emptyMemories=[];
const contentTables={
  memories:['memories','memory_date'],notes:['star_notes'],reasons:['love_reasons'],
  planets:['planets'],wishes:['universe_wishes'],settings:['universe_settings'],
};

function useMembership() {
  const [member,setMember]=useState(undefined);
  useEffect(()=>{
    let active=true;
    let version=0;
    async function refresh(){
      const check=++version;
      const result=await membership().catch(()=>null);
      if(active && check===version)setMember(previous=>previous&&result&&previous.id===result.id&&previous.role===result.role?previous:result);
    }
    const {data:{subscription}}=db.auth.onAuthStateChange((event,session)=>{
      if(!session){version++;setMember(null);}
      else if(event!=='TOKEN_REFRESHED') setTimeout(()=>{if(active)refresh();},0);
    });
    return ()=>{active=false;subscription.unsubscribe();};
  },[]);
  return member;
}

function PrivateGiftGate({checking,linkFailed,contentFailed}) {
  const message=checking?'Opening your private gift…':linkFailed?'This gift link couldn’t be opened. Ask the sender for a fresh link.':
    contentFailed?'Your gift couldn’t open just now.':'Open the invitation you received to see your gift.';
  return <main className="private-gift-gate">
    <Mark/>
    <h1>Our Universe</h1>
    <p role="status">{message}</p>
    {contentFailed&&<button type="button" className="text-button" onClick={()=>location.reload()}>Try again</button>}
  </main>;
}

function AuthorizedApp({linkFailed}) {
  const member=useMembership();
  const [giftSettings,setGiftSettings]=useState(null);
  useEffect(()=>{
    if(!privateDelivery||isAdmin||!member)return;
    let active=true;
    rows('universe_settings').then(settings=>{if(active)setGiftSettings({memberId:member.id,settings});})
      .catch(()=>{if(active)setGiftSettings({memberId:member.id,settings:null});});
    return ()=>{active=false;};
  },[member]);
  if(isAdmin)return <Suspense fallback={<div className="loading-page"><Mark/> Opening the observatory…</div>}><Admin member={member}/></Suspense>;
  if(privateDelivery&&!member)return <PrivateGiftGate checking={member===undefined} linkFailed={linkFailed}/>;
  if(privateDelivery&&giftSettings?.memberId!==member.id)return <PrivateGiftGate checking/>;
  if(privateDelivery&&!giftSettings.settings?.[0]?.gift_content?.name)return <PrivateGiftGate contentFailed/>;
  return <GiftExperience key={member?.id??'local'} member={member} initialSettings={giftSettings?.settings}/>;
}

function App() {
  const [linkState,setLinkState]=useState(()=>giftLink?{checking:true}:{});
  useEffect(()=>{
    if(!privateDelivery||isAdmin)return;
    let active=true;
    let version=0;
    const verify=link=>{
      const check=++version;
      setLinkState({checking:true});
      link.catch(()=>false).then(result=>{if(active&&check===version)setLinkState({linkFailed:result===false});});
    };
    const openInvitation=()=>{
      if(location.hash.startsWith('#gift='))verify(openGiftLink());
    };
    if(giftLink)verify(giftLink);
    window.addEventListener('hashchange',openInvitation);
    return ()=>{active=false;window.removeEventListener('hashchange',openInvitation);};
  },[]);
  if(linkState.checking)return <PrivateGiftGate checking/>;
  return <AuthorizedApp linkFailed={linkState.linkFailed}/>;
}

function GiftExperience({member,initialSettings}) {
  const [route,setRoute]=useState(readLocation);
  const [resume,setResume]=useState(0);
  const [note,setNote]=useState(0);
  const [content,setContent]=useState(()=>({settings:initialSettings}));
  const [localMemories,setLocalMemories]=useState([]);
  const [folderMemories,setFolderMemories]=useState([]);
  const [localClock,setLocalClock]=useState(null);
  const [hostedClock,setHostedClock]=useState(null);
  const [ready,setReady]=useState(false);
  const [fallback,setFallback]=useState(false);
  const [readingMidnight,setReadingMidnight]=useState(false);
  const [volume,setVolume]=useState(()=>offlineReview ? .34 : Number(localStorage.getItem('universe-volume') ?? .34));
  const [sound,setSound]=useState(false);
  const [soundError,setSoundError]=useState(false);
  const space=useRef();
  const canvas=useRef();
  const audio=useRef();
  const requestedContent=useRef(new Map());
  const routeRef=useRef(route);
  const localCollection=localMemories.length?localMemories:folderMemories;
  const site=content.settings?.[0];
  const gift=site?.gift_content??localStory;
  const recipientName=gift?.name||(offlineReview?'Guest':'For you');
  const constellationName=gift?.shortName||recipientName;
  const hiddenName=gift?.hiddenName||recipientName;
  const senderName=offlineReview?'Your stargazer':'Saeed';
  const clock=folderMemories.length?localClock:hostedClock;
  const memoryCollection=localCollection.length?localCollection:content.memories?.length?content.memories:offlineReview?samples:emptyMemories;
  const letter=offlineReview?localStory?.sampleMidnight:clock?.message;
  const surpriseReady=Boolean(letter);
  const midnightLocked=!surpriseReady;
  const horizonVisible=route.horizon&&(route.stage!=='midnight'||!midnightLocked);
  const lockRef=useRef(midnightLocked);
  const horizonRef=useRef(horizonVisible);
  const memoryCount=useRef(memoryCollection.length);
  const releaseWasLocked=useRef(false);
  const constellationRef=useRef(constellationName);
  const navigate=useCallback((stage,panel='',horizon=false,star=null,guided=false,{replace=false}={})=>{
    const hash=stage==='opening' && !panel && !horizon ? '' :
      '#'+[stage,guided?'journey':'',horizon?'horizon':'',panel,star===null?'':`star-${star+1}`].filter(Boolean).join('/');
    if(location.hash!==hash){
      const previous=replace?window.history.state?.universeReturn:location.hash;
      window.history[replace?'replaceState':'pushState'](panel?{universeReturn:previous}:null,'',location.pathname+location.search+hash);
    }
    setRoute({stage,panel,horizon,star,guided});
  },[]);
  const open=panel=>navigate(route.stage,panel,route.horizon,null,route.guided);
  const close=()=>{
    if(typeof window.history.state?.universeReturn==='string'){window.history.back();return;}
    navigate(route.stage,'',route.horizon,null,route.guided,{replace:true});
  };
  const visit=useCallback(id=>{
    if(!stages.has(id))return;
    navigate(id);
  },[navigate]);
  const showMemory=useCallback(index=>navigate('memories','memory',false,index,routeRef.current.guided),[navigate]);
  const reveal=useCallback(i=>{
    setNote(i);
    const {stage,horizon,guided}=routeRef.current;
    navigate(stage,'notes',horizon,null,guided);
  },[navigate]);

  useEffect(()=>{
    let active=true;
    localArchive.then(files=>{if(active)setFolderMemories(files);});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    memoryCount.current=memoryCollection.length;
    space.current?.setMemoryCount(memoryCount.current);
  },[memoryCollection.length]);
  useEffect(()=>{
    if(folderMemories.length)return watchLocalMidnight(setLocalClock);
  },[folderMemories.length]);
  useEffect(()=>{
    constellationRef.current=constellationName;
    space.current?.setRecipientName?.(constellationName);
    document.title=privateDelivery?'Our Universe':offlineReview?'Our Universe — Offline Review':`Our Universe — ${senderName} & ${recipientName}`;
  },[constellationName,recipientName,senderName]);
  useEffect(()=>{
    const restore=()=>{
      const restored=readLocation();
      if(/^#(?:letters(?:\/|$)|love\/(?:journey\/)?letter(?:\/|$))/.test(location.hash)){
        const hash=[restored.stage,restored.guided?'journey':'',restored.panel].filter(Boolean).join('/');
        window.history.replaceState(window.history.state,'',location.pathname+location.search+'#'+hash);
      }
      setRoute(restored);
    };
    restore();
    addEventListener('popstate',restore);
    addEventListener('hashchange',restore);
    return ()=>{removeEventListener('popstate',restore);removeEventListener('hashchange',restore);};
  },[]);
  useEffect(()=>{
    if(route.guided)setResume(journey.indexOf(route.stage));
    if(!route.panel)window.scrollTo(0,0);
  },[route.stage,route.guided,route.panel]);
  useEffect(()=>{
    let active=true;
    import('./space').then(({Space})=>{
      if(!active)return;
      try {
        space.current=new Space(canvas.current,{
          onSelect:visit,onStar:reveal,onMemory:showMemory,onReady:()=>setReady(true),onError:()=>setFallback(true),
        });
        space.current.setMemoryCount(memoryCount.current);
        space.current.setRecipientName?.(constellationRef.current);
        const initial=routeRef.current;
        space.current.setMidnightLock(lockRef.current);
        space.current.setInteractive(initial.stage!=='opening'&&!initial.guided);
        if(initial.stage!=='opening'||horizonRef.current)space.current.go(initial.stage,true,horizonRef.current);
        space.current.setCovered(Boolean(initial.panel));
      } catch { setFallback(true); }
    }).catch(()=>{if(active)setFallback(true);});
    return ()=>{active=false;space.current?.dispose();space.current=null;};
  },[reveal,showMemory,visit]);
  useEffect(()=>{
    routeRef.current=route;
    lockRef.current=midnightLocked;
    horizonRef.current=horizonVisible;
    space.current?.setMidnightLock(midnightLocked);
    space.current?.setInteractive(route.stage!=='opening'&&!route.guided);
    if(space.current && (space.current.dial!==route.stage || Boolean(space.current.horizon)!==horizonVisible)){
      space.current.go(route.stage,false,horizonVisible);
    }
    space.current?.setCovered(Boolean(route.panel));
    if(route.stage!=='midnight')setReadingMidnight(false);
  },[route,midnightLocked,horizonVisible]);
  const loadContent=useCallback((name,retry=false)=>{
    const requests=requestedContent.current;
    const state=requests.get(name);
    if(!member||(state&&!(retry&&state==='failed')))return;
    requests.set(name,'pending');
    if(retry)setContent(previous=>({...previous,[name]:undefined}));
    rows(...contentTables[name]).then(data=>{
      requests.set(name,'loaded');
      setContent(previous=>({...previous,[name]:data}));
    }).catch(()=>{
      requests.set(name,'failed');
      setContent(previous=>({...previous,[name]:null}));
    });
  },[member]);

  useEffect(()=>{
    loadContent('planets');
    if(!initialSettings)loadContent('settings');
    const connection=navigator.connection;
    if(privateDelivery&&!connection?.saveData&&(!connection?.effectiveType||connection.effectiveType==='4g')){
      // Load only the catalog while the opening renders. Individual media waits for the album.
      loadContent('memories');
    }
  },[initialSettings,loadContent]);

  useEffect(()=>{
    if(route.stage==='memories')loadContent('memories');
    if(['notes','reasons','wishes'].includes(route.panel))loadContent(route.panel);
  },[loadContent,route.stage,route.panel]);

  useEffect(()=>{
    if(offlineReview||member?.role!=='viewer'||folderMemories.length)return;
    return watchHostedMidnight({
      async readClock(signal){
        const {data,error}=await db.rpc('universe_release_clock').abortSignal(signal);
        if(error)throw error;
        return data;
      },
      async readLetter(signal){
        const {data,error}=await db.from('universe_surprise').select('message').eq('key','new-year-2027').maybeSingle().abortSignal(signal);
        if(error)throw error;
        return data?.message;
      },
      onUpdate:setHostedClock,
    });
  },[member?.role,folderMemories.length]);

  const toggleSound=async()=>{
    if(!audio.current) {
      audio.current=new Audio(ambience);
      audio.current.loop=true;
    }
    if(sound){audio.current.pause();setSound(false);return;}
    audio.current.volume=Number.isFinite(volume)?Math.min(1,Math.max(0,volume)):.34;
    try{await audio.current.play();setSound(true);setSoundError(false);}
    catch{setSoundError(true);open('audio');}
  };
  const adjustVolume=value=>{
    const fraction=Number(value);
    setVolume(fraction);
    localStorage.setItem('universe-volume',String(fraction));
    if(audio.current)audio.current.volume=fraction;
  };

  const showMidnightLetter=useCallback((playCelebration)=>{
    if(!surpriseReady)return;
    if(!offlineReview)sessionStorage.setItem('universe-midnight-opened','1');
    navigate('midnight');
    setReadingMidnight(true);
    space.current?.setMidnightLock(false);
    if(playCelebration){
      space.current?.go('midnight',true);
      space.current?.celebrate();
    }
  },[navigate,surpriseReady]);
  useEffect(()=>{
    if(offlineReview||!surpriseReady||route.stage!=='midnight'||route.panel)return;
    if(sessionStorage.getItem('universe-midnight-opened')==='1')setReadingMidnight(true);
  },[route.panel,route.stage,surpriseReady]);
  useEffect(()=>{
    if(offlineReview)return;
    if(clock?.serverTime<midnight)releaseWasLocked.current=true;
    if(!surpriseReady||!releaseWasLocked.current)return;
    releaseWasLocked.current=false;
    if(route.stage==='midnight'&&(!route.panel||route.panel==='midnight'))showMidnightLetter(true);
  },[clock,route.panel,route.stage,showMidnightLetter,surpriseReady]);

  const opening=route.stage==='opening';
  const overview=route.stage==='overview';
  const chapterIndex=journey.indexOf(route.stage);
  const storyWorlds=worlds.map(world=>({...world,...gift?.worlds?.find(item=>item.id===world.id)}));
  const chapter=(world)=>content.planets?.find(item=>item.world_key===worldRecordKey(world.id))
    ?? (world.date?content.planets?.find(item=>!item.world_key&&item.event_date===world.date):null);
  const current=storyWorlds.find(world=>world.id===route.stage)??storyWorlds[4];
  const privateOverride=chapter(current);
  const chapterDate=privateOverride?.event_date||current.date;
  const revealed=route.stage==='midnight'&&readingMidnight&&surpriseReady;
  const ordered = items => [...items].sort((a,b)=>(a.sort_order??0)-(b.sort_order??0));
  const notes=content.notes?.length ? ordered(content.notes.filter(item=>item.published!==false)).map(item=>item.message) : localStory?.notes??sampleNotes;
  const quickWorlds=storyWorlds.slice(0,5);
  const enterUniverse=()=>visit('overview');
  const startChapter=index=>navigate(journey[index],'',false,null,true);
  const enterGalaxy=()=>navigate('memories','',false,null,route.guided&&route.stage==='memories');
  const openAlbum=()=>{
    loadContent('memories');
    navigate('memories','gallery',false,null,route.guided&&route.stage==='memories');
  };
  const openMidnight=()=>navigate('midnight','midnight',false,null,route.guided&&route.stage==='midnight');
  const activeSection=route.panel==='timeline'||route.guided&&!route.panel?'story':
    route.stage==='memories'?'memories':route.stage==='midnight'?'midnight':opening?'home':'universe';
  const navActions={home:()=>visit('opening'),story:()=>open('timeline'),memories:openAlbum,midnight:openMidnight,universe:enterUniverse};
  const starIndex=Number.isInteger(route.star)&&memoryCollection.length?Math.min(route.star,memoryCollection.length-1):null;
  const galleryOpen=route.panel==='gallery'||route.panel==='memory';
  const albumEntry=route.panel==='gallery'&&Number.isInteger(route.star);
  const openAlbumEntry=(index,options)=>navigate(route.stage,'gallery',route.horizon,index,route.guided,options);
  const backToAlbum=()=>{
    if(window.history.state?.universeReturn?.endsWith('/gallery')){window.history.back();return;}
    navigate(route.stage,'gallery',route.horizon,null,route.guided,{replace:true});
  };
  const freeView=!opening&&!route.guided&&!fallback&&!revealed&&!(current.id==='midnight'&&midnightLocked);

  const chapterAction=()=>{
    if(current.id==='memories')return ['Open our album',openAlbum];
    if(current.id==='reasons')return ['Read a reason',()=>open('reasons')];
    if(current.id==='favorite')return ['A little something for you',()=>open('keepsake')];
    if(current.id==='midnight')return [surpriseReady?'Open the surprise':'See the countdown',openMidnight];
    if(current.id==='future')return ['Read our wishes',()=>open('wishes')];
    if(current.id==='love')return ['What I meant that day',()=>open('keepsake')];
    return ['See our milestones',()=>open('timeline')];
  };
  const [buttonText,buttonAction]=overview?['Choose a world',()=>open('atlas')]:chapterAction();
  const guidedExtra=['love','memories','reasons','favorite','future','midnight'].includes(route.stage);

  return <div className={`universe ${opening?'intro':overview?'overview':'destination'} ${route.guided?'guided':''} ${fallback?'fallback':''} ${revealed?'midnight-awake':''}`}
    data-stage={route.stage} data-view={horizonVisible?'horizon':'orbit'} data-ready={ready&&!fallback}>
    <canvas ref={canvas} className="space" aria-hidden="true" data-memory-stars={route.stage==='memories'?memoryCollection.length:0}/>
    {fallback && <div className="fallback-sky" aria-hidden="true">
      {['love','reunion','beginning'].includes(current.id) ? <img className="fallback-render" src={publicArtwork(`sample/${current.id}.webp`)} alt=""/> : <PlanetIcon world={current}/>}
    </div>}
    <div className="stage-shade" aria-hidden="true"/>
    <a href="#main-content" className="skip-link" onClick={event=>{event.preventDefault();document.getElementById('main-content').focus();}}>Skip to content</a>
    <header className="topbar story-header">
      <button className="brand" onClick={()=>visit('opening')} aria-label="Our Universe, home"><Mark/><span>OUR UNIVERSE<small>{offlineReview?'OFFLINE REVIEW':`SAEED & ${gift?.shortName||recipientName}`}</small></span></button>
      {!opening&&<JourneyNav section={activeSection} actions={navActions}/>}
      <div className="top-actions">
        {ambience&&!opening&&<button className="icon-button" aria-label="Audio settings" onClick={()=>open('audio')}>{sound?<Volume2 size={17}/>:<VolumeX size={17}/>}</button>}
        {!offlineReview&&!privateDelivery&&!opening&&<button className="icon-button member-button" aria-label={member?'Private account':'Private sign in'} onClick={()=>open('access')}><LockKeyhole size={16}/></button>}
      </div>
    </header>
    <main id="main-content" className="stage" tabIndex="-1">
      {revealed ? <section className="hero-copy midnight-letter" aria-label="New Year letter">
        <div className="eyebrow hero-eyebrow"><span/> {offlineReview?'SAMPLE CELEBRATION':'1 JANUARY 2027 · CAIRO'}</div>
        <h1>For you, <em>{recipientName}.</em></h1>
        <MidnightLetter message={letter}/>
        <div className="hero-actions">
          <button className="primary" onClick={()=>showMidnightLetter(true)}>Replay celebration <RotateCcw size={16}/></button>
          <button className="text-button return-map" onClick={enterUniverse}><ArrowLeft size={15}/> Back to the universe</button>
        </div>
      </section> : <div className="hero-copy" key={`copy-${route.stage}`}>
        {!opening&&<div className="eyebrow hero-eyebrow"><span/> {overview?'OUR UNIVERSE':current.id==='memories'&&memoryCollection.length?`${memoryCollection.length} MEMORY STARS`:chapterDate?dateLabel(chapterDate):current.label}</div>}
        {opening ? <>
          {site?.site_title&&site.site_title!=='Our Universe'&&<div className="eyebrow hero-eyebrow" dir="auto">{site.site_title}</div>}
          <h1 className="recipient-opening" dir="auto"><em>{recipientName}<span>.</span></em></h1>
          {(site?.dedication||gift?.greeting)&&<div className="dedication" dir="auto">{site?.dedication||gift.greeting}</div>}
          <p className="opening-dedication" dir="auto">{site?.intro_text||gift?.dedication||'I saved a little piece of the sky for you.'}</p>
          <p className="sender-signature">With love, {senderName}.</p>
        </> : overview ? <>
          <h1>A sky of <em>our own.</em></h1>
          <p>Take me to whichever part of our story you want to visit first.</p>
        </> : <>
          <h1 dir="auto">{privateOverride?.name || current.heading} {!privateOverride && <em>{current.accent}</em>}</h1>
          <p dir="auto">{privateOverride?.description || current.copy}</p>
        </>}
        {route.stage==='midnight'&&!route.guided&&!route.panel&&!surpriseReady&&<div className="inline-countdown">
          <span className="lock-status"><LockKeyhole size={15}/> Opens at midnight in Cairo</span>
          <MidnightCountdown clock={clock}/>
        </div>}
        {opening ? <div className="hero-actions opening-actions">
          <button className="primary" onClick={()=>startChapter(0)}>Begin Our Journey <ArrowRight size={17}/></button>
          <div className="opening-links">
            <button className="text-button" onClick={enterUniverse}>Explore Our Universe</button>
            <button className="text-button" onClick={openMidnight}>New Year Surprise <Sparkles size={14} aria-hidden="true"/></button>
          </div>
        </div> : route.guided ? <>
          {guidedExtra&&<button className="text-button scene-keepsake" onClick={buttonAction}>{buttonText}<ArrowDownRight size={15}/></button>}
          <div className="journey-progress" aria-label={`Chapter ${chapterIndex+1} of ${journey.length}`}>
            <span>Chapter {chapterIndex+1} of {journey.length}</span><progress max={journey.length} value={chapterIndex+1} aria-label="Journey progress"/>
          </div>
          <div className="hero-actions journey-actions">
            <button className="primary" onClick={()=>chapterIndex<journey.length-1?startChapter(chapterIndex+1):enterUniverse()}>
              {chapterIndex<journey.length-1?'Next Chapter':'Explore Our Universe'}<ArrowRight size={17}/>
            </button>
            {chapterIndex>0&&<button className="text-button previous-chapter" onClick={()=>startChapter(chapterIndex-1)}><ArrowLeft size={15}/> Previous Chapter</button>}
          </div>
        </> : <div className="hero-actions">
          <button className="primary" onClick={buttonAction}>{buttonText}<ArrowRight size={17}/></button>
          {!overview&&<button className="text-button return-map" onClick={enterUniverse}><ArrowLeft size={15}/> Back to the universe</button>}
        </div>}
        {overview&&<div className="universe-links">
          <button className="text-button" onClick={()=>reveal(0)}>Hidden Stars <Sparkles size={14}/></button>
          <button className="text-button" onClick={()=>navigate('reasons','reasons')}>Reasons I Love You</button>
          <button className="text-button" onClick={openMidnight}>New Year Surprise</button>
        </div>}
        {route.stage==='memories'&&memoryCollection.length>0&&!fallback&&!horizonVisible&&<p className="star-instruction">Tap a rose-gold star to open a memory, or browse the album.</p>}
      </div>}

      {freeView&&ready&&<ViewControls key={`view-${route.stage}`} horizon={horizonVisible} canApproach={horizonStages.has(route.stage)}
        onApproach={()=>navigate(route.stage,'',!route.horizon)} onZoom={direction=>space.current?.zoom(direction)}
        onReset={()=>space.current?.go(route.stage)}/>}
      {overview&&<section className="chapter-rail" aria-label="Featured worlds">
        <div className="rail-header"><span>WORLDS IN OUR STORY</span>
          <button className="text-button" onClick={()=>open('atlas')}>All worlds <ArrowDownRight size={15}/></button></div>
        <div className="rail-worlds">{quickWorlds.map((world,i)=><button key={world.id} onClick={()=>visit(world.id)} className={current.id===world.id?'selected':''} aria-current={current.id===world.id&&!opening?'location':undefined}>
          <PlanetIcon world={world}/><span><small>0{i+1} / {world.planet.toUpperCase()}</small><strong>{world.name}</strong></span>
        </button>)}</div>
        <div className="rail-foot">
          <button className="text-button" onClick={()=>open('credits')}>Astronomy credits</button>
        </div>
      </section>}
    </main>
    <JourneyNav mobile section={activeSection} actions={navActions}/>

    {route.panel==='atlas' && <Dialog title="Choose a world" onClose={close} wide><Atlas options={storyWorlds} selected={route.stage} onVisit={visit} onNotes={()=>reveal(0)} onMidnight={openMidnight}/>
      <button className="text-button credits-link" onClick={()=>open('credits')}>Astronomy credits</button></Dialog>}
    {route.panel==='timeline' && <Dialog title="Our Story" onClose={close}>
      <button className="primary timeline-start" onClick={()=>startChapter(resume)}>{resume?'Continue Our Journey':'Begin Our Journey'}<ArrowRight size={17}/></button>
      <Timeline milestones={storyWorlds.map(world=>({...world,date:chapter(world)?.event_date||world.date,name:chapter(world)?.name||world.name})).filter(world=>world.date)}
        onVisit={id=>startChapter(journey.indexOf(id))}/>
    </Dialog>}
    {route.panel==='wishes' && <Dialog title="Our hopes for tomorrow" onClose={close}>
      {content.wishes?.length?content.wishes.filter(wish=>wish.published!==false).map(wish=><p key={wish.id} dir="auto">{wish.message}</p>):<p>There’s room here for the things we’ll dream up together.</p>}
    </Dialog>}
    {route.panel==='keepsake' && <Dialog title={route.stage==='favorite'?'My Favorite Person':'What I meant that day'} onClose={close}>
      <div className="keepsake-note">
        <span className="reading-star" aria-hidden="true"><Mark/></span>
        <p className="love-letter" dir="auto">{route.stage==='favorite'
          ? gift?.favoriteNote||'If I could keep just one thing from this whole sky, I’d keep the way it feels to be with you.'
          : gift?.confessionNote||'I meant it with all my heart. I still do.'}</p>
        <p className="keepsake-signature">With love, {senderName}.</p>
      </div>
    </Dialog>}
    {galleryOpen&&<Dialog title={starIndex!==null?'A memory in starlight':'Our Memory Album'}
      onClose={close} wide>
      <Gallery memories={member?content.memories:undefined}
        localMemories={localCollection} isFolderArchive={!localMemories.length&&folderMemories.length>0}
        onImport={privateDelivery?undefined:setLocalMemories} onLogin={offlineReview||privateDelivery?undefined:()=>open('access')} loadMedia={signedMedia}
        catalogLoading={Boolean(member)&&content.memories===undefined&&!offlineReview}
        onRetryCatalog={member&&content.memories===null?()=>loadContent('memories',true):undefined}
        localMessages={localStory?.memoryMessages} recipientName={gift?.shortName} senderName={senderName}
        starIndex={route.panel==='memory'||albumEntry?starIndex:null} onConstellation={enterGalaxy} allowSamples={offlineReview}
        isAlbumEntry={albumEntry} onOpenEntry={openAlbumEntry} onCloseEntry={backToAlbum}/>
    </Dialog>}
    {route.panel==='notes' && <Dialog title="A hidden star" kicker="A LITTLE LIGHT FOR YOU" onClose={close}><div className="hidden-name" aria-hidden="true">{hiddenName}<span>✦</span></div><NoteReader notes={notes} initial={note}/></Dialog>}
    {route.panel==='reasons' && <Dialog title="Reasons I Love You" onClose={close}><NoteReader notes={content.reasons?.length?ordered(content.reasons.filter(item=>item.published!==false)).map(item=>item.reason):localStory?.reasons??sampleReasons} reason/></Dialog>}
    {route.panel==='midnight' && <Dialog title={surpriseReady?'A new year with you':'Meet me here at midnight.'} kicker="01 JANUARY 2027 · 00:00 · CAIRO" onClose={close}>
      {surpriseReady ? <button className="primary" onClick={()=>showMidnightLetter(offlineReview||sessionStorage.getItem('universe-midnight-opened')!=='1')}>
        {offlineReview?'Preview celebration':sessionStorage.getItem('universe-midnight-opened')==='1'?'Read your New Year letter':'Reveal the surprise'} <Sparkles size={17}/>
      </button> : <>
        <div className="lock-emblem"><LockKeyhole size={26} aria-hidden="true"/></div>
        <MidnightCountdown clock={clock}/>
        <p className="small-note">{gift?.midnightTeaser||'I saved the first words of the new year for you. Come find me here when Cairo’s clock strikes twelve.'}</p>
        {!member&&!localClock&&!privateDelivery&&<button className="text-button" onClick={()=>open('access')}>Sign in for the private surprise <ArrowRight size={15}/></button>}
        <button className="text-button" onClick={close}>Keep exploring <ArrowRight size={15}/></button>
      </>}
    </Dialog>}
    {route.panel==='access' && <Dialog title={member?'Your private account':'A sky just for us'} kicker="PRIVATE OBSERVATORY" onClose={close}><Access member={member} onComplete={close}/></Dialog>}
    {route.panel==='credits' && <Dialog title="Astronomical credits" kicker="OUR UNIVERSE" onClose={close}><p>Planet and ring maps adapted from <a href="https://www.solarsystemscope.com/textures/" rel="noreferrer">Solar System Scope</a> under <a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer">CC BY 4.0</a>. Maps were resized, compressed, graded and lit in Three.js.</p><p>Measured lunar albedo and elevation from <a href="https://science.nasa.gov/svs/cgi-moon-kit/" rel="noreferrer">NASA’s CGI Moon Kit</a>. Martian elevation from the <a href="https://pds-geosciences.wustl.edu/missions/mgs/megdr.html" rel="noreferrer">NASA PDS MOLA archive</a>.</p><p>Milky Way panorama © <a href="https://www.eso.org/public/images/eso0932a/" rel="noreferrer">ESO/S. Brunier</a> · CC BY 4.0. Resized and colour graded.</p></Dialog>}
    {route.panel==='audio' && <Dialog title="Sound in the observatory" kicker="SOUND DESIGN" onClose={close}>
      <p>{ambience?'Listen to a quiet space ambience while you explore.':'Ambience is unavailable in this preview.'}</p>
      {ambience && <div className="sound-controls"><button className="primary" onClick={toggleSound}>{sound?'Mute ambience':'Play ambience'}<AudioLines size={17}/></button>
      <label>Volume <input type="range" min="0" max="1" step=".02" value={Number.isFinite(volume)?volume:.34} onChange={e=>adjustVolume(e.target.value)}/></label></div>}
      {soundError && <p role="status">Ambience is unavailable in this browser.</p>}
    </Dialog>}

  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
