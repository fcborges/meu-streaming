'use strict';
const CACHE='meu-streaming-shell-v1';
const SHELL=['./','./index.html','./style.css','./app.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('meu-streaming-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
async function authFrom(client,id,nonce){
 return new Promise(resolve=>{
  const channel=new MessageChannel(), timer=setTimeout(()=>{channel.port1.close();resolve(null);},2500);
  channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();resolve(event.data||null);};
  try{client.postMessage({type:'media-auth',id,nonce},[channel.port2]);}catch{clearTimeout(timer);resolve(null);}
 });
}
async function media(event,id,nonce){
 try{
  const caller=event.clientId?await self.clients.get(event.clientId):null;
  const clients=caller?[caller]:await self.clients.matchAll({type:'window',includeUncontrolled:false});
  let auth=null;
  for(const client of clients){auth=await authFrom(client,id,nonce);if(auth?.token)break;}
  if(!auth?.token)return new Response('Autorização expirada',{status:401});
  const range=event.request.headers.get('Range');
  if(range&&!/^bytes=\d*-\d*$/.test(range))return new Response('Range inválido',{status:416});
  const headers=new Headers({Authorization:'Bearer '+auth.token});
  if(range)headers.set('Range',range);
  const r=await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id)+'?alt=media&supportsAllDrives=true',{headers,cache:'no-store',credentials:'omit',redirect:'follow'});
  if(!r.ok)return new Response('Erro de reprodução do Google Drive',{status:r.status});
  const out=new Headers({'Content-Type':r.headers.get('Content-Type')||auth.mime||'video/mp4','Accept-Ranges':'bytes','Cache-Control':'no-store'});
  const length=r.headers.get('Content-Length'), contentRange=r.headers.get('Content-Range');
  if(length)out.set('Content-Length',length);
  if(contentRange)out.set('Content-Range',contentRange);
  else if(r.status===206&&range&&auth.size>0){
   const m=range.match(/^bytes=(\d*)-(\d*)$/);
   const start=m[1]?Number(m[1]):Math.max(0,auth.size-Number(m[2]));
   const end=m[1]&&m[2]?Math.min(Number(m[2]),auth.size-1):auth.size-1;
   if(end>=start){out.set('Content-Range','bytes '+start+'-'+end+'/'+auth.size);out.set('Content-Length',String(end-start+1));}
  }
  return new Response(r.body,{status:r.status,headers:out});
 }catch{return new Response('Não foi possível acessar o vídeo',{status:502});}
}
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(url.origin!==self.location.origin||event.request.method!=='GET')return;
 const prefix=new URL('./__media/',self.registration.scope).pathname;
 if(url.pathname.startsWith(prefix)){
  const parts=url.pathname.slice(prefix.length).split('/');
  if(parts.length===2&&/^[A-Za-z0-9_-]+$/.test(parts[0])&&/^[0-9a-f-]{36}$/.test(parts[1]))event.respondWith(media(event,parts[0],parts[1]));
  else event.respondWith(new Response('Não encontrado',{status:404}));
  return;
 }
 if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.match('./index.html')));return;}
 if(SHELL.some(path=>new URL(path,self.registration.scope).href===url.href)){event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request))); }
});
