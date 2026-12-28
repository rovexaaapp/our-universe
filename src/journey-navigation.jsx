import React from 'react';
import {BookHeart,Compass,House,Images,Focus,Minus,Plus,ScanLine,Sparkles} from 'lucide-react';

export function JourneyNav({section,actions,mobile=false}) {
  const links=[['home','Home',House],['story','Our Story',BookHeart],['memories','Memories',Images],
    ['midnight','For You',Sparkles],['universe','Universe',Compass]];
  return <nav className={mobile?'chapter-nav mobile-nav':'chapter-nav desktop-nav'} aria-label={mobile?'Mobile navigation':'Main navigation'}>
    {links.map(([id,label,Icon])=><button key={id} type="button" onClick={actions[id]}
      className={section===id?'selected':''} aria-current={section===id?'page':undefined}>
      {mobile&&<Icon size={17} aria-hidden="true"/>}<span>{label}</span>
    </button>)}
  </nav>;
}

export function ViewControls({horizon,canApproach,onApproach,onZoom,onReset}) {
  return <details className="view-tools">
    <summary><Focus size={16} aria-hidden="true"/> Change view</summary>
    <div className="view-tools-body" aria-label="Planet view controls">
      {canApproach&&<button className="text-button" type="button" aria-pressed={horizon} onClick={onApproach}>
        {horizon?'See the whole planet':'See the horizon'}
      </button>}
      {!horizon&&<div className="view-zoom">
        <button className="icon-button" type="button" aria-label="Zoom in" onClick={()=>onZoom(.84)}><Plus size={17}/></button>
        <button className="icon-button" type="button" aria-label="Zoom out" onClick={()=>onZoom(1.19)}><Minus size={17}/></button>
        <button className="icon-button" type="button" aria-label="Reset view" onClick={onReset}><ScanLine size={17}/></button>
      </div>}
    </div>
  </details>;
}
