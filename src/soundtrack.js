import {useCallback,useEffect,useRef,useState} from 'react';

const preferenceKey='our-universe:soundtrack-muted';
const listeningGain=.5;

export function createSoundtrack({AudioContext,load,enabled,onFailure}) {
  const request=new AbortController();
  let context;
  let gain;
  let source;
  let loading=false;
  let disposed=false;
  let video=null;
  let running;

  function reconcile(gesture=false) {
    if(!context||disposed)return;
    const audible=enabled&&video===null;
    // Silence output immediately, as suspending the audio clock is asynchronous.
    gain.gain.value=audible?listeningGain:0;
    if(running===audible&&!(gesture&&audible&&context.state!=='running'))return;
    running=audible;
    const change=audible?context.resume():context.suspend();
    change.catch(()=>{
      if(running===audible)running=undefined;
    });
  }

  function begin() {
    if(disposed||!enabled||video!==null)return;
    try {
      if(!context){
        context=new AudioContext({latencyHint:'playback'});
        gain=context.createGain();
        gain.connect(context.destination);
      }
      // Call resume in the original user gesture, before fetching or decoding the MP3.
      reconcile(true);
    } catch {
      onFailure(true);
      return;
    }
    if(source||loading)return;
    loading=true;
    onFailure(false);
    load(request.signal).then(bytes=>{
      if(disposed)return;
      return context.decodeAudioData(bytes);
    }).then(buffer=>{
      if(disposed||!buffer)return;
      source=context.createBufferSource();
      source.buffer=buffer;
      source.loop=true;
      source.connect(gain);
      source.start();
    }).catch(()=>{
      if(!disposed)onFailure(true);
    }).finally(()=>{loading=false;});
  }

  return {
    begin,
    setEnabled(value){
      enabled=value;
      if(enabled)begin();
      else reconcile();
    },
    setVideo(token,playing){
      if(playing)video=token;
      else if(video===token)video=null;
      reconcile();
    },
    dispose(){
      disposed=true;
      request.abort();
      if(source){source.stop();source.disconnect();}
      if(context)context.close().catch(()=>{});
    },
  };
}

function preferredEnabled() {
  try{return localStorage.getItem(preferenceKey)!=='1';}
  catch{return true;}
}

export function useSoundtrack(getUrl) {
  const [enabled,setEnabled]=useState(preferredEnabled);
  const [failed,setFailed]=useState(false);
  const controller=useRef(null);
  const AudioContext=globalThis.AudioContext||globalThis.webkitAudioContext;
  const available=Boolean(getUrl&&AudioContext);

  useEffect(()=>{
    if(!available)return;
    const music=createSoundtrack({AudioContext,enabled:preferredEnabled(),onFailure:setFailed,
      async load(signal){
        const url=await getUrl();
        if(signal.aborted)throw signal.reason;
        const response=await fetch(url,{signal});
        if(!response.ok)throw new Error('The soundtrack could not load.');
        return response.arrayBuffer();
      },
    });
    controller.current=music;
    const activate=event=>{
      if(!event.isTrusted||event.target?.closest?.('[data-soundtrack-toggle]'))return;
      if(event.type==='keydown'&&(event.repeat||event.key!=='Enter'&&event.key!==' '))return;
      music.begin();
    };
    window.addEventListener('click',activate,true);
    window.addEventListener('keydown',activate,true);
    return ()=>{
      window.removeEventListener('click',activate,true);
      window.removeEventListener('keydown',activate,true);
      music.dispose();
      controller.current=null;
    };
  },[AudioContext,available,getUrl]);

  const onVideo=useCallback((token,playing)=>controller.current?.setVideo(token,playing),[]);
  const toggle=()=>{
    if(failed&&enabled){controller.current?.begin();return;}
    const next=!enabled;
    setEnabled(next);
    try{localStorage.setItem(preferenceKey,next?'0':'1');}catch{/* Keep the preference in this tab. */}
    controller.current?.setEnabled(next);
  };
  return {available,enabled:enabled&&!failed,toggle,onVideo};
}
