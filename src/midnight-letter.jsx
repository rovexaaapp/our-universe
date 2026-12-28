import React,{Fragment,useEffect,useRef,useState} from 'react';
import {remainingUntilMidnight} from './midnight.js';
import './midnight-reading.css';

export function MidnightCountdown({clock}) {
  const [,tick] = useState(0);
  const remaining = remainingUntilMidnight(clock);

  useEffect(() => {
    if(!clock) return;
    let timeout;
    function refresh() {
      window.clearTimeout(timeout);
      const left = remainingUntilMidnight(clock);
      tick(previous=>previous+1);
      if(left > 0) timeout = window.setTimeout(refresh,(left%1000 || 1000)+8);
    }
    refresh();
    window.addEventListener('focus',refresh);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('focus',refresh);
    };
  },[clock]);

  if(remaining === null) return <p className="midnight-clock-status" role="status">Checking Cairo time…</p>;
  const seconds = Math.ceil(remaining/1000);
  const units = [
    ['Days',Math.floor(seconds/86_400)],
    ['Hours',Math.floor(seconds/3600)%24],
    ['Minutes',Math.floor(seconds/60)%60],
    ['Seconds',seconds%60],
  ];
  return <>
    <div className="countdown" role="timer" aria-label="Countdown">
      {units.map(([label,value])=><div key={label}><strong>{String(value).padStart(2,'0')}</strong><span>{label}</span></div>)}
    </div>
    {!seconds && !clock.message && <p className="midnight-clock-status" role="status">It’s midnight in Cairo. Your surprise is opening.</p>}
  </>;
}

export function MidnightLetter({message}) {
  const reader = useRef(null);
  useEffect(()=>reader.current?.focus({preventScroll:true}),[]);
  return <div ref={reader} className="midnight-letter-text" tabIndex="0" role="region" aria-label="Read the complete letter">
    {message.split(/((?:\r?\n){2,})/).map((part,index)=>{
      if(index%2) return <Fragment key={index}>{part}</Fragment>;
      if(!part) return null;
      return <p key={index} dir="auto">
        {part.split(/(\*\*[^*]+\*\*)/).map((text,position)=>position%2
          ? <strong key={position}>{text.slice(2,-2)}</strong>
          : text)}
      </p>;
    })}
  </div>;
}
