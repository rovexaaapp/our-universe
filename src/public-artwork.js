export function publicArtwork(path) {
  if(import.meta.env.MODE==='offline-review')return globalThis.reviewAssets['/'+path];
  return `${import.meta.env.BASE_URL}${path}`;
}
