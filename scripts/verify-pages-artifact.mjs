import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {publicVisuals} from './pages-visuals.mjs';

const base='/our-universe/';
const output=resolve(process.env.UNIVERSE_PAGES_DIST||'dist');
const project='rovexaaapp/our-universe';
const documentPaths=new Set(['index.html','admin/index.html']);
const bundles=/^assets\/[\w.-]+-[\w-]{6,}\.(?:css|js|woff2?)$/;

function listFiles(folder,prefix='') {
  return readdirSync(folder,{withFileTypes:true}).flatMap(entry=>{
    const path=prefix+entry.name;
    assert.ok(entry.isDirectory()||entry.isFile(),`Unsupported Pages artifact entry: ${path}`);
    if(entry.isDirectory())return listFiles(join(folder,entry.name),path+'/');
    return [path];
  });
}

function isPrivilegedJwt(match){
  try {
    const claims=JSON.parse(Buffer.from(match.split('.')[1],'base64url').toString());
    return claims.role==='service_role' || claims.role==='supabase_admin';
  } catch {return false;}
}

const files=listFiles(output);
for(const path of files){
  if(path==='revision.json'){
    const revision=JSON.parse(readFileSync(join(output,path),'utf8'));
    assert.deepEqual(Object.keys(revision).sort(),['commit','repository']);
    assert.equal(revision.repository,project);
    assert.match(revision.commit,/^[a-f0-9]{40}$/);
    continue;
  }
  assert.ok(publicVisuals.includes(path)||documentPaths.has(path)||bundles.test(path),`Unexpected Pages artifact file: ${path}`);
  if(!/\.(?:html|css|js|svg)$/.test(path))continue;
  const source=readFileSync(join(output,path),'utf8');
  const secretToken=/(?:sb_secret_|gh[pousr]_|github_pat_)[A-Za-z0-9_-]{12,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
  assert.ok(!secretToken.test(source),`Privileged credential marker in ${path}`);
  assert.ok(![...source.matchAll(/eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{8,}/g)]
    .some(([match])=>isPrivilegedJwt(match)),`Privileged JWT in ${path}`);
  assert.ok(!/\b2025-\d{2}-\d{2}\b|\.private\/|midnight-letter\.txt|(?:with love,|from)\s+Pop\b/i.test(source),
    `Private story or legacy draft marker in ${path}`);
}

for(const path of [...documentPaths,...publicVisuals]){
  assert.ok(files.includes(path),`Missing Pages artifact file: ${path}`);
}
for(const path of documentPaths){
  const html=readFileSync(join(output,path),'utf8');
  assert.ok(html.includes('<meta name="universe-delivery" content="authenticated">'),`Private delivery build marker missing: ${path}`);
  assert.ok(html.includes('<meta name="referrer" content="no-referrer"'),`Referrer protection missing: ${path}`);
  assert.ok(html.includes('<title>Our Universe</title>'),`Unexpected public page title: ${path}`);
  const entry=html.match(/<script\b[^>]*\bsrc="([^"]+)"/)?.[1];
  assert.ok(entry?.startsWith(base)&&files.includes(entry.slice(base.length)),`Broken Pages entry URL: ${path}`);
}

if(process.argv.includes('--record-revision')){
  const commit=process.env.GITHUB_SHA;
  assert.equal(process.env.GITHUB_REPOSITORY,project);
  assert.match(commit,/^[a-f0-9]{40}$/);
  writeFileSync(join(output,'revision.json'),JSON.stringify({repository:project,commit})+'\n');
}
console.log(`Verified the authenticated Pages artifact (${files.length} files).`);
