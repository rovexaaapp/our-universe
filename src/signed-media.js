const ttlSeconds=120;
const refreshMargin=10_000;
const batchLimit=24;
const cacheLimit=192;

export function createSignedMediaCache(sign,{wallTime=Date.now,monotonicTime=()=>performance.now()}={}) {
  const cache=new Map();
  const pending=new Map();
  const queued=new Map();
  let scope=null;
  let generation=0;
  let timer;

  function setScope(next) {
    if(scope===next)return;
    scope=next;
    generation++;
    clearTimeout(timer);
    timer=undefined;
    cache.clear();
    for(const request of pending.values())request.reject(new Error('Private media session changed.'));
    pending.clear();
    queued.clear();
  }

  function fresh(entry) {
    const wall=wallTime();
    return wall>=entry.issuedAt&&wall<entry.wallDeadline&&monotonicTime()<entry.monotonicDeadline;
  }

  async function signBatch(requests,issuedGeneration) {
    const issuedAt=wallTime();
    const startedAt=monotonicTime();
    const reuseFor=ttlSeconds*1000-refreshMargin;
    let urls;
    try {
      urls=await sign(requests.map(([path])=>path),ttlSeconds);
    } catch {
      // A failed batch is settled below. Retrying can request fresh access.
    }
    if(generation!==issuedGeneration)return;

    for(const [path,request] of requests){
      pending.delete(path);
      const url=urls?.get(path);
      const entry={url,issuedAt,wallDeadline:issuedAt+reuseFor,monotonicDeadline:startedAt+reuseFor};
      if(typeof url!=='string'||!url||!fresh(entry)){
        request.reject(new Error('Private media could not be opened.'));
        continue;
      }
      cache.set(path,entry);
      if(cache.size>cacheLimit)cache.delete(cache.keys().next().value);
      request.resolve(url);
    }
  }

  function flush() {
    timer=undefined;
    const requests=[...queued];
    queued.clear();
    for(let start=0;start<requests.length;start+=batchLimit){
      void signBatch(requests.slice(start,start+batchLimit),generation);
    }
  }

  function get(path,{refresh=false}={}) {
    if(!scope)return Promise.reject(new Error('Private media requires an active session.'));
    if(pending.has(path))return pending.get(path).promise;
    const cached=cache.get(path);
    cache.delete(path);
    if(!refresh&&cached&&fresh(cached)){
      cache.set(path,cached);
      return Promise.resolve(cached.url);
    }

    const request={};
    request.promise=new Promise((resolve,reject)=>{
      request.resolve=resolve;
      request.reject=reject;
    });
    pending.set(path,request);
    queued.set(path,request);
    // IntersectionObserver delivers the newly visible grid cells together.
    timer??=setTimeout(flush,0);
    return request.promise;
  }

  return {get,setScope};
}
