const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
class Element {
 constructor(){this.children=[];this.value='';this.hidden=false;this.disabled=false;this.open=false;this.classList={toggle(){}};this.style={};this.listeners={}}
 append(...children){this.children.push(...children)}replaceChildren(...children){this.children=children}querySelector(){return new Element()}addEventListener(k,f){this.listeners[k]=f}showModal(){this.open=true}close(){this.open=false}removeAttribute(){}pause(){}load(){}
}
const els=new Map();const get=id=>{if(!els.has(id))els.set(id,new Element());return els.get(id)};
const local=new Map(), events=[], requests=[];
const auth={accounts:{oauth2:{initTokenClient:({callback})=>({requestAccessToken:()=>callback({access_token:'mock-token',expires_in:3600})}),hasGrantedAllScopes:()=>true,revoke(){}}}};
async function fetchMock(url,opts){requests.push({url:String(url),opts});const u=new URL(url),q=u.searchParams.get('q')||'';let body={files:[]};if(u.pathname.endsWith('/files/folder123'))body={id:'folder123',name:'Filmes',mimeType:'application/vnd.google-apps.folder'};else if(q.includes("'folder123' in parents"))body={files:[{id:'v1',name:'Aventura.mp4',mimeType:'video/mp4',size:'300000'},{id:'f2',name:'Infantil',mimeType:'application/vnd.google-apps.folder'}]};else if(q.includes("'f2' in parents"))body={files:[{id:'v2',name:'Animação.mp4',mimeType:'video/mp4'}]};else if(q.includes("'root' in parents"))body={files:[{id:'folder123',name:'Filmes'}]};return new Response(JSON.stringify(body),{status:200})}
const context=vm.createContext({console,URL,Response,Date,Math,Number,JSON,Set,Map,Promise,crypto:global.crypto,fetch:fetchMock,alert:m=>{throw Error(m)},location:{origin:'https://example.test',href:'https://example.test/'},document:{getElementById:get,createElement:()=>new Element(),querySelectorAll:()=>[]},localStorage:{getItem:k=>local.get(k),setItem:(k,v)=>local.set(k,v)},window:{google:auth,addEventListener(){},scrollTo(){}},google:auth,navigator:{},Option:function(text,value){this.text=text;this.value=value},setTimeout,clearTimeout});
vm.runInContext(fs.readFileSync('public/app.js','utf8'),context);
(async()=>{
 assert.equal(vm.runInContext("folderId('https://drive.google.com/drive/u/0/folders/abc_123?usp=sharing')",context),'abc_123');
 assert.throws(()=>vm.runInContext("folderId('https://other.test/abc')",context));
 vm.runInContext("config.clientId='demo.apps.googleusercontent.com';requestAuth(chooseFolder)",context);await new Promise(r=>setTimeout(r,20));
 assert.equal(get('folder-list').children.length,1);
 get('folder-list').children[0].onclick();await new Promise(r=>setTimeout(r,20));assert.equal(get('folder-select').disabled,false);
 get('folder-select').onclick();await new Promise(r=>setTimeout(r,40));
 assert.equal(vm.runInContext('movies.length',context),2);assert.equal(get('catalog').children.length,2);
 assert.equal(JSON.parse(local.get('meu-streaming-config-v1')).folderId,'folder123');
 get('search').value='Aventura';vm.runInContext('render()',context);assert.equal(get('catalog').children.length,1);
 get('search').value='';get('category').value='Infantil';vm.runInContext('render()',context);assert.equal(get('catalog').children.length,1);
 assert.ok(requests.every(r=>r.opts.headers.Authorization==='Bearer mock-token'&&r.opts.cache==='no-store'));
 console.log('PASS: IDs de pasta, OAuth simulado, navegação, catálogo recursivo, persistência, busca e categorias.');
 // Service worker: simulate authenticated partial request and verify forwarded headers.
 let forwarded;
 const mockClient={postMessage(data,ports){ports[0].postMessage({token:'temporary-token',size:1000,mime:'video/mp4'})}};
 const sw=vm.createContext({URL,Headers,Response,MessageChannel,setTimeout,clearTimeout,fetch:async(url,opts)=>{forwarded={url,opts};return new Response(new Uint8Array(100),{status:206,headers:{'Content-Type':'video/mp4','Content-Length':'100','Content-Range':'bytes 100-199/1000'}})},self:{addEventListener(){},clients:{get:async()=>mockClient,matchAll:async()=>[mockClient]}}});
 vm.runInContext(fs.readFileSync('public/sw.js','utf8'),sw);
 const response=await vm.runInContext("media({clientId:'client',request:{headers:new Headers({Range:'bytes=100-199'})}},'v1','nonce')",sw);
 assert.equal(response.status,206);assert.equal(response.headers.get('Content-Range'),'bytes 100-199/1000');assert.equal(forwarded.opts.headers.get('Authorization'),'Bearer temporary-token');assert.equal(forwarded.opts.headers.get('Range'),'bytes=100-199');assert.ok(!forwarded.url.includes('temporary-token'));assert.equal(response.headers.get('Cache-Control'),'no-store');
 console.log('PASS: encaminhamento autenticado de intervalo de bytes e resposta sem cache.');
})().catch(e=>{console.error(e);process.exit(1)});
