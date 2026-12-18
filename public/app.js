'use strict';
const $ = id => document.getElementById(id);
const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const API = 'https://www.googleapis.com/drive/v3';
const FOLDER = 'application/vnd.google-apps.folder';
const configKey = 'meu-streaming-config-v1', progressKey = 'meu-streaming-progress-v1';
function read(key, fallback) {try {return JSON.parse(localStorage.getItem(key)) || fallback;} catch {return fallback;}}
function write(key, value) {try {localStorage.setItem(key, JSON.stringify(value));} catch {}}
let config = read(configKey, {clientId:'',folderId:'',folderName:''});
let progress = read(progressKey, {}), token = '', expires = 0, movies = [], busy = false, session = 0;
let active = null, mediaNonce = '', restoreAt = 0, lastSave = 0, folderStack = [], folderGeneration = 0, installPrompt = null;
const video = $('video');
function status(message, error=false) { $('status').textContent = message; $('status').classList.toggle('error', error); }
function connected(){return !!token && Date.now() < expires - 10000;}
function saveConfig(){write(configKey, config);}
function folderId(value){
 const trimmed = value.trim(); if(!trimmed) return '';
 const match = trimmed.match(/^https:\/\/drive\.google\.com\/[^?#]*folders\/([A-Za-z0-9_-]+)(?:[/?#].*)?$/);
 const id = match ? match[1] : trimmed;
 if(!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('Cole um link de pasta do Google Drive ou seu ID.');
 return id;
}
function openSettings(){ $('client-id').value=config.clientId||''; $('folder-input').value=config.folderId||''; $('origin').textContent=location.origin; if(!$('settings-dialog').open)$('settings-dialog').showModal(); }
$('settings-form').addEventListener('submit', event=>{
 event.preventDefault();
 if(busy){alert('Aguarde a atualização do catálogo.');return;}
 try {
  const clientId=$('client-id').value.trim();
  if(!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId))throw new Error('Informe um ID de cliente OAuth Web válido.');
  const id=folderId($('folder-input').value);
  if(clientId!==config.clientId){session++;token='';expires=0;movies=[];}
  if(id!==config.folderId){config.folderName='';movies=[];}
  config={clientId,folderId:id,folderName:config.folderName||''};saveConfig();
  $('settings-dialog').close(); render();
  status('Ajustes salvos. '+(connected()?'Atualize o catálogo ou escolha outra pasta.':'Toque em Conectar Google Drive.'));
 }catch(e){alert(e.message);}
});
function requestAuth(after, force=false){
 if(busy){status('Aguarde a atualização do catálogo.');return;}
 if(!config.clientId){openSettings();return;}
 if(connected()&&!force){after();return;}
 if(force){token='';expires=0;movies=[];session++;render();}
 if(!window.google?.accounts?.oauth2){status('O serviço de autenticação Google não carregou. Verifique sua conexão e tente novamente.',true);return;}
 status('Aguardando autorização do Google…');
 try {
  const client=google.accounts.oauth2.initTokenClient({
   client_id:config.clientId, scope:SCOPE,
   callback:response=>{
    if(response.error || !response.access_token){status('Autorização não concluída: '+(response.error||'token ausente')+'. Verifique o cliente OAuth e a origem autorizada.',true);return;}
    if(!google.accounts.oauth2.hasGrantedAllScopes(response,SCOPE)){status('Autorize a leitura dos vídeos do Drive para continuar.',true);return;}
    session++;token=response.access_token;expires=Date.now()+Number(response.expires_in||3600)*1000;render();status('Google Drive conectado.');after();
   },
   error_callback:error=>status('Não foi possível concluir o acesso: '+(error.type||'erro de login')+'. Abra no Chrome e permita a janela de autorização se necessário.',true)
  });
  client.requestAccessToken({prompt:force?'select_account':''});
 }catch(e){status('Falha na conexão: '+e.message,true);}
}
async function api(path, params={}){
 if(!connected()) throw new Error('Sessão expirada. Conecte o Google Drive novamente.');
 const url=new URL(API+path); for(const [key,value] of Object.entries(params)) if(value!==undefined&&value!=='') url.searchParams.set(key,value);
 const response=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store',credentials:'omit'});
 if(!response.ok){
  if(response.status===401){token='';expires=0;render();throw new Error('Sessão expirada. Conecte novamente.');}
  const body=await response.json().catch(()=>null);
  const details=body?.error?.message||'';
  throw new Error('Drive HTTP '+response.status+(details?': '+details:''));
 }
 return response.json();
}
function quote(id){if(!/^[A-Za-z0-9_-]+$/.test(id))throw new Error('ID inválido.');return "'"+id+"'";}
async function list(q, fields) {
 const found=[]; let page='';
 do {
  const r=await api('/files',{q,fields:'nextPageToken,files('+fields+')',pageSize:100,pageToken:page,orderBy:'name',supportsAllDrives:'true',includeItemsFromAllDrives:'true'});
  found.push(...(r.files||[]));page=r.nextPageToken||'';
 }while(page);
 return found;
}
async function refresh(){
 if(busy)return;
 if(!config.folderId){chooseFolder();return;}
 busy=true;render();status('Buscando vídeos e subpastas…');
 const chosen=config.folderId, generation=session;
 try{
  const root=await api('/files/'+encodeURIComponent(chosen),{fields:'id,name,mimeType',supportsAllDrives:'true'});
  if(root.mimeType!==FOLDER)throw new Error('O link não corresponde a uma pasta.');
  let next=[{id:chosen,category:'Filmes'}], result=[], visited=new Set(), count=0;
  while(next.length){
   const item=next.shift(); if(visited.has(item.id))continue;
   visited.add(item.id); if(++count>250)throw new Error('A pasta contém mais de 250 subpastas. Escolha uma pasta menor.');
   const children=await list(quote(item.id)+" in parents and trashed = false and (mimeType = '"+FOLDER+"' or mimeType contains 'video/')",'id,name,mimeType,size,thumbnailLink,capabilities(canDownload),videoMediaMetadata(durationMillis)');
   for(const file of children){
    if(file.mimeType===FOLDER)next.push({id:file.id,category:item.id===chosen?file.name:item.category+' / '+file.name});
    else if(file.mimeType?.startsWith('video/'))result.push({...file,category:item.category});
   }
  }
  if(config.folderId!==chosen||session!==generation||!token)return;
  movies=result;config.folderName=root.name;saveConfig();
  status(result.length?result.length+' vídeo(s) na pasta '+root.name+'.':'Nenhum vídeo encontrado. Coloque arquivos de vídeo nessa pasta pelo Google Drive.');
 }catch(e){status(e.message,true);}
 finally{busy=false;render();}
}
async function chooseFolder(){
 if(!$('folder-dialog').open)$('folder-dialog').showModal();
 folderStack=[{id:'root',name:'Meu Drive'}];await showFolders();
}
async function showFolders(){
 const generation=++folderGeneration, current=folderStack.at(-1);
 $('folder-path').textContent=folderStack.map(f=>f.name).join(' / ');
 $('folder-up').disabled=folderStack.length===1;$('folder-select').disabled=true;$('folder-list').replaceChildren();$('folder-status').textContent='Buscando pastas…';
 try{
  const folders=await list(quote(current.id)+" in parents and trashed = false and mimeType = '"+FOLDER+"'",'id,name');
  if(generation!==folderGeneration||!$('folder-dialog').open)return;
  $('folder-select').disabled=folderStack.length===1;
  if(!folders.length)$('folder-status').textContent='Nenhuma subpasta.';
  else $('folder-status').textContent='';
  for(const f of folders){const b=document.createElement('button');b.className='folder-item';b.textContent='▱  '+f.name;b.onclick=()=>{folderStack.push(f);showFolders();};$('folder-list').append(b);}
 }catch(e){if(generation===folderGeneration)$('folder-status').textContent=e.message;}
}
$('folder-up').onclick=()=>{if(folderStack.length>1){folderStack.pop();showFolders();}};
$('folder-select').onclick=()=>{
 if(busy){alert('Aguarde a atualização do catálogo.');return;}
 const f=folderStack.at(-1);if(!f||f.id==='root')return;
 config.folderId=f.id;config.folderName=f.name;saveConfig();movies=[];$('folder-dialog').close();refresh();
};
function duration(ms){let seconds=Math.floor(Number(ms)/1000);if(!seconds)return '';let minutes=Math.floor(seconds/60);return minutes+' min';}
function displayName(name){return (name||'Vídeo').replace(/\.(mp4|mkv|mov|avi|webm|m4v|mpeg)$/i,'');}
function card(movie,resuming=false){
 const b=document.createElement('button');b.className='movie';b.title=movie.name;
 const poster=document.createElement('div');poster.className='poster';
 const fallback=document.createElement('span');fallback.className='fallback';fallback.textContent='▷';poster.append(fallback);
 if(movie.thumbnailLink){
  try{const thumb=new URL(movie.thumbnailLink);if(thumb.protocol==='https:' && (thumb.hostname==='googleusercontent.com'||thumb.hostname.endsWith('.googleusercontent.com'))){const img=document.createElement('img');img.src=thumb.href;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove();poster.append(img);}}catch{}
 }
 const play=document.createElement('span');play.className='play';play.textContent='▶';poster.append(play);
 const p=progress[movie.id];if(p?.duration>0&&p.time>0){const track=document.createElement('span');track.className='progress-track';const fill=document.createElement('span');fill.className='progress-fill';fill.style.width=Math.min(100,100*p.time/p.duration)+'%';track.append(fill);poster.append(track);}
 const name=document.createElement('span');name.className='movie-name';name.textContent=displayName(movie.name);
 const info=document.createElement('span');info.className='movie-meta';info.textContent=[movie.category,duration(movie.videoMediaMetadata?.durationMillis)].filter(Boolean).join(' · ');
 b.append(poster,name,info);b.onclick=()=>requestAuth(()=>playMovie(movie),false);return b;
}
function render(){
 $('connect').textContent=connected()?'Trocar conta Google':'Conectar Google Drive';
 $('choose').hidden=!connected();$('refresh').disabled=!connected()||busy;
 $('folder-label').textContent=config.folderName|| (config.folderId?'Pasta configurada':'Nenhuma pasta selecionada');
 const filter=$('category'), old=filter.value, categories=[...new Set(movies.map(m=>m.category))].sort();
 filter.replaceChildren(new Option('Todas as categorias',''));for(const c of categories)filter.append(new Option(c,c));if(categories.includes(old))filter.value=old;
 const search=$('search').value.toLocaleLowerCase('pt-BR').trim();
 const visible=movies.filter(m=>(!search||m.name.toLocaleLowerCase('pt-BR').includes(search))&&(!filter.value||m.category===filter.value));
 $('catalog').replaceChildren(...visible.map(m=>card(m)));
 const resumed=movies.filter(m=>progress[m.id]?.time>5 && progress[m.id].time<(progress[m.id].duration||Infinity)-8).sort((a,b)=>progress[b.id].updated-progress[a.id].updated).slice(0,6);
 $('resume-section').hidden=!resumed.length;$('resume-grid').replaceChildren(...resumed.map(m=>card(m,true)));
 $('empty').hidden=visible.length>0;$('empty').querySelector('h3').textContent=movies.length?'Nenhum resultado':busy?'Carregando biblioteca…':'Sua biblioteca começa aqui';
 $('empty').querySelector('p').textContent=movies.length?'Tente outro título ou categoria.':busy?'Aguarde a consulta ao Drive.':'Os vídeos da pasta escolhida aparecerão nesta tela.';
 $('empty-connect').hidden=busy||movies.length>0;$('empty-connect').textContent=connected()?'Escolher pasta':'Configurar acesso';
}
async function ensureWorker(){
 if(!('serviceWorker' in navigator))throw new Error('Este navegador não suporta o player privado. Abra no Chrome.');
 await navigator.serviceWorker.register('./sw.js');
 await navigator.serviceWorker.ready;
 if(navigator.serviceWorker.controller)return;
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{navigator.serviceWorker.removeEventListener('controllerchange',change);reject(new Error('Recarregue a página para ativar o player.'));},6000);function change(){clearTimeout(timer);navigator.serviceWorker.removeEventListener('controllerchange',change);resolve();}navigator.serviceWorker.addEventListener('controllerchange',change);if(navigator.serviceWorker.controller)change();});
}
async function playMovie(movie, seek){
 if(movie.capabilities?.canDownload===false){alert('O proprietário deste arquivo não permite reprodução por download.');return;}
 stopPlayer();active=movie;mediaNonce=crypto.randomUUID();restoreAt=seek??progress[movie.id]?.time??0;lastSave=0;
 $('player-title').textContent=displayName(movie.name);$('drive-open').href='https://drive.google.com/file/d/'+encodeURIComponent(movie.id)+'/view';$('player-status').textContent='Preparando reprodução privada…';if(!$('player-dialog').open)$('player-dialog').showModal();
 const nonce=mediaNonce;
 try{
  await ensureWorker();if(mediaNonce!==nonce||!active)return;
  video.src=new URL('./__media/'+encodeURIComponent(movie.id)+'/'+nonce,location.href).href;video.load();
 }catch(e){$('player-status').textContent=e.message+' Você também pode abrir o arquivo no Drive.';}
}
function savePosition(){
 if(!active||!isFinite(video.currentTime)||video.readyState===0)return;
 const duration=isFinite(video.duration)?video.duration:0;
 progress[active.id]={time:video.currentTime,duration,updated:Date.now()};
 const keys=Object.keys(progress).sort((a,b)=>progress[b].updated-progress[a].updated); for(const key of keys.slice(200))delete progress[key];write(progressKey,progress);
}
function stopPlayer(){savePosition();active=null;mediaNonce='';video.pause();video.removeAttribute('src');video.load();}
video.addEventListener('loadedmetadata',()=>{if(restoreAt>0&&restoreAt<video.duration-3){try{video.currentTime=restoreAt;}catch{}}$('player-status').textContent='Reprodução direta do Drive. Toque em reproduzir.';});
video.addEventListener('timeupdate',()=>{if(Date.now()-lastSave>5000){lastSave=Date.now();savePosition();}});
video.addEventListener('pause',savePosition);video.addEventListener('ended',()=>{savePosition();});
video.addEventListener('error',()=>{if(active&&video.getAttribute('src'))$('player-status').textContent='Não foi possível reproduzir este vídeo. Renove o acesso ou abra no Drive. MP4 com vídeo H.264 e áudio AAC costuma ser compatível.';});
$('restart').onclick=()=>{video.currentTime=0;savePosition();};
$('reconnect').onclick=()=>{if(!active)return;const m=active, t=video.currentTime||restoreAt;token='';expires=0;requestAuth(()=>playMovie(m,t));};
$('player-dialog').addEventListener('close',()=>{stopPlayer();render();});
window.addEventListener('pagehide',savePosition);
if('serviceWorker' in navigator){
 navigator.serviceWorker.addEventListener('message',event=>{
  const data=event.data;if(data?.type!=='media-auth'||!event.ports?.[0])return;
  const valid=active&&data.id===active.id&&data.nonce===mediaNonce&&connected();
  event.ports[0].postMessage(valid?{token,size:Number(active.size)||0,mime:active.mimeType}:null);
 });
 ensureWorker().catch(()=>{});
}
$('connect').onclick=()=>requestAuth(()=>{movies=[];if(config.folderId)refresh();else chooseFolder();},connected());
$('refresh').onclick=()=>requestAuth(refresh);
$('choose').onclick=$('folder-nav').onclick=()=>requestAuth(chooseFolder);
$('empty-connect').onclick=()=>requestAuth(()=>config.folderId?refresh():chooseFolder());
$('search').addEventListener('input',render);$('category').addEventListener('change',render);
$('settings').onclick=$('settings-nav').onclick=openSettings;
$('home-nav').onclick=()=>window.scrollTo({top:0,behavior:'smooth'});
$('library-nav').onclick=()=>$('library').scrollIntoView({behavior:'smooth'});
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
$('disconnect').onclick=()=>{
 const old=token;session++;token='';expires=0;movies=[];stopPlayer();if(old&&window.google?.accounts?.oauth2)google.accounts.oauth2.revoke(old,()=>{});
 $('settings-dialog').close();status('Conta desconectada.');render();
};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false;});
$('install').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('install').hidden=true;}};
window.addEventListener('appinstalled',()=>{$('install').hidden=true;});
if(config.clientId)status('Conecte o Google Drive para acessar sua pasta privada.');render();
