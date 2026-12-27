import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const root = fileURLToPath(new URL('.',import.meta.url));
const localStoryPath = resolve(root,'.private/local-story.json');
const privateFolders = ['.private','photos','memories','supabase','qa','scripts'];
const privatePaths = new RegExp(`(?:^|/)(?:${privateFolders.map(folder=>folder.replaceAll('.','\\.')).join('|')}|\\.git)(?:/|$)|\\.md$`,'i');
const sensitiveNames = /^(?:\.env(?:\.|$)|\.npmrc$|\.yarnrc\.yml$)|\.(?:crt|pem|key|p12|pfx|cer|der)$/i;
const publicPath = resolve(root,'public');
for (const entry of readdirSync(publicPath,{recursive:true,withFileTypes:true})) {
  if (entry.isSymbolicLink() || privatePaths.test(entry.name) || sensitiveNames.test(entry.name)) {
    throw new Error('Keep private paths and symbolic links outside public. Vite copies public into the web build.');
  }
}

function protectPrivatePaths(server) {
  server.middlewares.use((request, response, next) => {
    try {
      const pathname = posix.normalize(decodeURIComponent(new URL(request.url,'http://localhost').pathname));
      if (!privatePaths.test(pathname) && !pathname.startsWith('/@fs/')) return next();
      response.writeHead(404).end();
    } catch {
      response.writeHead(400).end();
    }
  });
}

function localStoryModule(privateDelivery) {
  const id='universe:local-story';
  const resolvedId='\0'+id;
  return {
    name:'local-universe-story',
    resolveId(source){return source===id?resolvedId:null;},
    load(source){
      if(source!==resolvedId)return null;
      if(privateDelivery||!existsSync(localStoryPath))return 'export default null;';
      this.addWatchFile(localStoryPath);
      let story;
      try {story=JSON.parse(readFileSync(localStoryPath,'utf8'));}
      catch {throw new Error('The local private story could not be read as JSON.');}
      return `export default ${JSON.stringify(story)};`;
    },
  };
}

function pagesAdminEntry() {
  let output;
  return {
    name:'pages-admin-entry',
    apply:'build',
    configResolved(config){output=resolve(config.root,config.build.outDir);},
    transformIndexHtml(){
      return [{tag:'meta',attrs:{name:'universe-delivery',content:'authenticated'},injectTo:'head'}];
    },
    writeBundle(){
      mkdirSync(resolve(output,'admin'),{recursive:true});
      copyFileSync(resolve(output,'index.html'),resolve(output,'admin/index.html'));
    },
  };
}

export default defineConfig(({mode})=>{
  const privateDelivery=loadEnv(mode,root,'VITE_').VITE_PRIVATE_DELIVERY==='1';
  return {
    base:privateDelivery?'/our-universe/':'/',
    server: {
      fs: {deny:[
        '.env','.env.*','*.{crt,pem,key,p12,pfx,cer,der}','.npmrc','.yarnrc.yml','**/.git/**',
        ...privateFolders.map(folder=>`**/${folder}/**`),
      ]},
    },
    plugins:[
      react(),
      localStoryModule(privateDelivery),
      {name:'exclude-private-workspace-files',configureServer:protectPrivatePaths,configurePreviewServer:protectPrivatePaths},
      ...(privateDelivery?[pagesAdminEntry()]:[]),
    ],
  };
});
