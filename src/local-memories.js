import {mediaTypes} from './media-formats';

export const localArchiveEnabled = ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
export const localMediaAccept = Object.keys(mediaTypes).map(extension=>'.'+extension).join(',');

export function selectLocalMemories(selection) {
  const accepted = [];
  const pathFor = file => file.webkitRelativePath || file.name;
  const ordered = [...selection].sort((a,b)=>pathFor(a).localeCompare(pathFor(b),undefined,{numeric:true,sensitivity:'base'}));
  for (const file of ordered) {
    const extension = file.name.slice(file.name.lastIndexOf('.')+1).toLowerCase();
    const mimeType = mediaTypes[extension];
    if (!mimeType || file.size===0) continue;
    const title = file.name.slice(0,-extension.length-1).replace(/[_-]+/g,' ').trim();
    accepted.push({
      id:'local-'+accepted.length,
      title:title || 'Memory',
      mime_type:mimeType,
      localFile:file.type===mimeType ? file : file.slice(0,file.size,mimeType),
    });
  }
  return accepted;
}

export async function connectLocalArchive() {
  if (location.hostname!=='127.0.0.1') return [];
  const marker='universe-local-folder';
  const activation=/^#open-local-gallery=([a-f0-9]{64})(&intro=1)?$/.exec(location.hash);
  const key=activation?.[1];
  if (key) history.replaceState(null,'',location.pathname+location.search+(activation[2]?'':'#memories/gallery'));
  try {
    if (key) {
      const paired=await fetch('/__local_gallery/pair',{method:'POST',headers:{'X-Archive-Key':key}});
      if (!paired.ok) return [];
      localStorage.setItem(marker,'1');
    }
    if (localStorage.getItem(marker)!=='1') return [];
    const response=await fetch('/__local_gallery/index',{headers:{Accept:'application/json'}});
    if (!response.ok) return [];
    return await response.json();
  } catch {
    return [];
  }
}
