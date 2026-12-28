import React, {useEffect,useId,useRef,useState} from 'react';
import {ArrowDownRight, ArrowLeft, ArrowRight, Orbit, X} from 'lucide-react';
import {cairoMidnight,dateLabel,worlds} from './story';
import {publicArtwork} from './public-artwork';
import './reading.css';

export function Mark({className=''}) {
  return <span className={`orb-mark ${className}`} aria-hidden="true"><span>✦</span></span>;
}

export function PlanetIcon({world}) {
  return <img className={`planet-icon ${world.rings ? 'ringed-icon' : ''}`} src={publicArtwork(`space/thumbs/${world.planet}.webp`)} alt="" width="38" height="38"/>;
}

export function Dialog({title,kicker,onClose,children,wide=false}) {
  const ref = useRef();
  const titleId=useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => { if(dialog.open) dialog.close(); };
  },[]);
  return <dialog ref={ref} className={`chapter-dialog ${wide ? 'wide' : ''}`}
    aria-labelledby={titleId} onCancel={event=>{event.preventDefault();onClose();}}
    onClick={event=>{if(event.target===event.currentTarget)onClose();}}>
    <div className="dialog-interior">
      <button className="icon-button close" aria-label="Close" onClick={onClose}><X size={19}/></button>
      {kicker && <div className="eyebrow">{kicker}</div>}
      <h2 id={titleId} dir="auto">{title}</h2>
      {children}
    </div>
  </dialog>;
}

function useClock() {
  const [time,setTime] = useState(Date.now);
  useEffect(() => {
    const interval = setInterval(()=>setTime(Date.now()),1000);
    return ()=>clearInterval(interval);
  },[]);
  return time;
}

function clockParts(milliseconds) {
  const diff=Math.floor(Math.max(0,milliseconds)/1000);
  return [
    ['Days', Math.floor(diff/86400)],
    ['Hours', Math.floor(diff/3600)%24],
    ['Minutes', Math.floor(diff/60)%60],
    ['Seconds', diff%60],
  ];
}

export function Timeline({milestones=[],onVisit}) {
  const now=useClock();
  return <div className="timeline">
    {milestones.map(world=><button className="timeline-entry" key={world.id} onClick={()=>onVisit(world.id)}>
      <span className="timeline-star"><Mark/></span>
      <span><time dateTime={world.date}>{dateLabel(world.date)}</time><strong dir="auto">{world.name}</strong>
        <span className="milestone-counter">
          {clockParts(now-cairoMidnight(world.date)).map(([unit,value])=><small key={unit}>
            <b>{unit==='Days'?value.toLocaleString('en'):String(value).padStart(2,'0')}</b> {unit.toLowerCase()}
          </small>)}
        </span>
      </span>
      <PlanetIcon world={world}/>
      <ArrowDownRight size={18}/>
    </button>)}
  </div>;
}

export function Atlas({onVisit,onNotes,onMidnight,selected,options=worlds}) {
  return <>
    <div className="atlas-grid">{options.map(world=><button key={world.id} className="atlas-entry" onClick={()=>onVisit(world.id)} aria-current={selected===world.id ? 'location' : undefined}>
      <PlanetIcon world={world}/>
      <span>{world.name}<small>{world.planet}</small></span>
      <ArrowDownRight size={15}/>
    </button>)}</div>
    <div className="row-links">
      <button className="text-button" onClick={onNotes}><Orbit size={17}/> Hidden stars</button>
      <button className="text-button" onClick={onMidnight}><ArrowRight size={17}/> New Year Surprise</button>
    </div>
  </>;
}

export function NoteReader({notes,initial=0,reason=false}) {
  const [index,setIndex]=useState(initial);
  const count=notes.length;
  const current = count ? index%count : 0;
  useEffect(()=>setIndex(initial),[initial]);
  if(!count)return <p>{reason?'The first reason is still being written.':'There are no notes in this constellation yet.'}</p>;
  return <div className={`note-experience ${reason?'reason-experience':''}`}>
    <div aria-live="polite">
      <figure className="note">
        <span className="reading-star" aria-hidden="true"><Mark/></span>
        <blockquote key={current} dir="auto">{notes[current]}</blockquote>
      </figure>
    </div>
    {count>1 && <>
      <div className="note-progress">{reason?'Reason':'Note'} {current+1} of {count}</div>
      <div className="reader-controls">
        <button className="text-button" onClick={()=>setIndex((current+count-1)%count)}>
          <ArrowLeft size={16}/> {reason?'Previous Reason':'Previous note'}
        </button>
        <button className="primary" onClick={()=>setIndex((current+1)%count)}>
          {reason?'Another Reason':'Next note'} <ArrowRight size={16}/>
        </button>
      </div>
    </>}
  </div>;
}
