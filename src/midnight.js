import {midnight} from './story.js';

const syncInterval = 30_000;
const retryInterval = 2_000;
const requestTimeout = 12_000;

export function remainingUntilMidnight(clock, now = performance.now()) {
  if(!clock) return null;
  return Math.max(0,clock.releaseAt - clock.serverTime - (now - clock.monotonicTime));
}

function observeRelease(load, onUpdate, environment = {
  now: () => performance.now(),
  window,
  document,
}) {
  const {now,window:browser,document:page} = environment;
  let active = true;
  let clock = null;
  let timer;
  let request;

  function cancel() {
    browser.clearTimeout(timer);
    if(!request) return;
    const pending = request;
    request = undefined;
    browser.clearTimeout(pending.timeout);
    pending.controller.abort();
  }

  function schedule(delay) {
    if(active && !page.hidden && !clock?.message) timer = browser.setTimeout(refresh,delay);
  }

  async function refresh() {
    if(!active || page.hidden || request || clock?.message) return;
    cancel();
    const task = {controller:new AbortController(),timeout:undefined};
    request = task;
    const started = now();
    let sampledTime = null;
    task.timeout = browser.setTimeout(() => {
      cancel();
      schedule(retryInterval);
    },requestTimeout);
    const publish = update => {
      if(!active || request !== task) return;
      if(update.serverTime === undefined) {
        clock = {...clock,...update};
        onUpdate(clock);
        return;
      }
      const received = now();
      sampledTime = update.serverTime;
      const sample = {...update,monotonicTime:(started+received)/2};
      if(clock && sample.releaseAt === clock.releaseAt) {
        const previous = clock.serverTime + received - clock.monotonicTime;
        const estimated = sample.serverTime + received - sample.monotonicTime;
        if(estimated < previous) {
          sample.serverTime = previous;
          sample.monotonicTime = received;
        }
      }
      clock = sample;
      onUpdate(clock);
    };
    try {
      await load(task.controller.signal,publish);
    } catch {
      // Retain the last authenticated clock sample while reconnecting.
    } finally {
      browser.clearTimeout(task.timeout);
      if(request === task) {
        request = undefined;
        const remaining = remainingUntilMidnight(clock,now());
        if(remaining > 0) schedule(Math.min(syncInterval,Math.max(100,remaining+35)));
        else schedule(sampledTime !== null && sampledTime < clock.releaseAt ? 200 : retryInterval);
      }
    }
  }

  function visibility() {
    if(page.hidden) cancel();
    else refresh();
  }

  browser.addEventListener('focus',refresh);
  browser.addEventListener('online',refresh);
  browser.addEventListener('pageshow',refresh);
  page.addEventListener('visibilitychange',visibility);
  refresh();
  return () => {
    active = false;
    cancel();
    browser.removeEventListener('focus',refresh);
    browser.removeEventListener('online',refresh);
    browser.removeEventListener('pageshow',refresh);
    page.removeEventListener('visibilitychange',visibility);
  };
}

export function watchHostedMidnight({readClock,readLetter,onUpdate}, environment) {
  return observeRelease(async (signal,publish) => {
    const epoch = await readClock(signal);
    if(typeof epoch !== 'number' && typeof epoch !== 'string') return;
    const serverTime = Number(epoch);
    if(!Number.isSafeInteger(serverTime) || serverTime <= 0) return;
    const sample = {serverTime,releaseAt:midnight,message:null};
    publish(sample);
    if(serverTime < midnight || signal.aborted) return;

    // The database decides when its timed row is available. The estimate only drives the display.
    const message = await readLetter(signal);
    if(typeof message === 'string' && message.trim()) publish({message});
  },onUpdate,environment);
}

export function watchLocalMidnight(onUpdate) {
  return observeRelease(async (signal,publish) => {
    const response = await fetch('/__local_gallery/midnight',{
      headers:{Accept:'application/json'},signal,cache:'no-store',
    });
    if(!response.ok) return;
    const state = await response.json();
    if(Number.isFinite(state.serverTime) && state.releaseAt === midnight) publish(state);
  },onUpdate);
}
