#!/usr/bin/env node
/* Solera TPV · servidor local (hub)
   Se ejecuta en la tablet de cocina (Termux) o en cualquier ordenador de la red Wi-Fi local.
   - Sirve la app a los móviles: http://IP:8787
   - Reenvía los mensajes barra <-> cocina por WebSocket (sin internet, sin dependencias).
   Uso:  node hub.js [--port 8787] [--code solera-1670] [--evento nombre]        */
'use strict';
const http=require('http'),https=require('https'),net=require('net'),cp=require('child_process'),fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto');
const arg=(k,d)=>{const i=process.argv.indexOf(k);return i>0&&process.argv[i+1]?process.argv[i+1]:d};
const ROOT=path.resolve(__dirname,'..'),DATA=path.join(__dirname,(()=>{const e=String(arg('--evento',process.env.HUB_EVENTO||'')).replace(/[^\w-]/g,'');return e?'data-'+e:'data'})()),CFG=path.join(DATA,'config.json');
const PORT=+(arg('--port',process.env.PORT||8787));
const cfg0=()=>{try{return JSON.parse(fs.readFileSync(CFG,'utf8'))}catch{return{}}};
/* la carta/objetivo editados en el panel local mandan sobre lo que baja pull.js */
const cfg=()=>{const c=cfg0(),l=readJ(path.join(DATA,'local.json'),{});return Object.assign({},c,Array.isArray(l.menu)&&l.menu.length?{menu:l.menu}:{},typeof l.goal==='number'?{goal:l.goal}:{})};
const CODE=()=>String(arg('--code',process.env.HUB_CODE||cfg().code||'solera'));
const CCODE=()=>String(local.ccode||cfg().ccode||'').trim()||((t=>t.length>=3?t:'zambomba')(String(cfg().event||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,24)));
const PEERS=()=>String(arg('--peers',process.env.HUB_PEERS||[].concat(cfg().peers||[]).join(','))).split(',').map(s=>s.trim()).filter(Boolean);
const LOCAL=path.join(DATA,'local.json'),LEDGER=path.join(DATA,'ledger.json');
const readJ=(f,d)=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{return d}};
const writeJ=(f,o)=>{try{fs.mkdirSync(DATA,{recursive:true});fs.writeFileSync(f,JSON.stringify(o))}catch(e){console.log('No se pudo guardar',f,e.message)}};
let local=readJ(LOCAL,{});
if(!local.bizum)local.bizum={};
const PIN=()=>String(arg('--admin-pin',process.env.HUB_PIN||cfg().adminpin||local.pin||''));
if(!PIN()){local.pin=crypto.randomBytes(3).toString('hex');writeJ(LOCAL,local)}
const norm=s=>String(s||'').trim().toLowerCase();
const bizumOn=name=>{const n=norm(name),o=Object.keys(local.bizum).find(k=>norm(k)===n);if(o)return !!local.bizum[o];return(cfg().bizum||[]).some(x=>norm(x)===n)};
/* libro de pedidos: se rellena con los mensajes que pasan por el servidor */
let ledger=readJ(LEDGER,{}),lsave=0;
const EVF=path.join(DATA,'events.json');
let ev=readJ(EVF,{sold:[],now:[],menu:[]});if(!Array.isArray(ev.sold))ev={sold:[],now:[],menu:[]};
const saveEv=()=>writeJ(EVF,ev);

/* ---- varias zambombas desde el mismo programa: cada una es un servidor hijo (su puerto, código y datos) ---- */
const {spawn}=require('child_process');
const IS_CHILD=process.argv.includes('--child'),ZF=path.join(__dirname,'zambombas.json');
let zs=IS_CHILD?[]:readJ(ZF,[]);const procs={};
const saveZ=()=>{try{fs.writeFileSync(ZF,JSON.stringify(zs,null,1))}catch(e){console.log('No se pudo guardar zambombas.json',e.message)}};
function zStart(z){if(procs[z.slug])return;const c=spawn(process.execPath,[__filename,'--child','--evento',z.slug,'--port',String(z.port),'--code',z.code,'--admin-pin',PIN()],{stdio:['ignore','ignore','ignore','ipc']});procs[z.slug]=c;c.on('exit',()=>{if(procs[z.slug]===c)delete procs[z.slug]});console.log('  Zambomba "'+z.name+'" → puerto '+z.port+' · código '+z.code)}
const zStop=z=>{const c=procs[z.slug];if(c){delete procs[z.slug];try{c.kill()}catch{}}};
process.on('exit',()=>Object.values(procs).forEach(c=>{try{c.kill()}catch{}}));
['SIGINT','SIGTERM'].forEach(sg=>process.on(sg,()=>process.exit(0)));
const slugify=t=>String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,24)||'zambomba';
function zCreate(name,code){
  name=String(name||'').trim().slice(0,40);code=String(code||'').trim().replace(/\s+/g,'-').slice(0,30);
  if(name.length<2)return{error:'Pon un nombre para la zambomba'};if(code.length<3)return{error:'El código tiene que tener al menos 3 letras'};
  if([CODE(),...zs.map(z=>z.code)].some(c=>c.toLowerCase()===code.toLowerCase()))return{error:'Ese código ya lo usa otra zambomba'};
  let slug=slugify(name);while(zs.some(z=>z.slug===slug))slug+='-2';
  const port=Math.max(PORT,...zs.map(z=>z.port))+1,dir=path.join(__dirname,'data-'+slug);
  try{fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify({menu:cfg().menu||[],goal:0,event:name,code}))}catch(e){return{error:'No se pudo crear: '+e.message}}
  const z={slug,name,code,port,on:true};zs.push(z);saveZ();zStart(z);return{ok:true,z}
}
const SYNC=path.join(DATA,'sync.json');
let sync=readJ(SYNC,{n:0,nums:{},log:{}}),ssv=0;if(!sync.nums)sync={n:0,nums:{},log:{}};
const saveSync=()=>{clearTimeout(ssv);ssv=setTimeout(()=>writeJ(SYNC,sync),1500)};
/* Sincronía entre varias cocinas y cajas: el servidor numera los pedidos y guarda el último mensaje de cada tipo por pedido,
   para reenviarlo a quien se conecte o reconecte tarde. */
function remember(raw,src){
  let m;try{m=JSON.parse(raw)}catch{return raw}
  if(!m||typeof m!=='object')return raw;
  let id=m.id,out=raw;
  if(m.t==='order'&&m.o&&m.o.id){
    id=m.o.id;let n=sync.nums[id];
    if(n==null){n=m.o.num!=null?m.o.num:sync.n+1;sync.nums[id]=n}
    if(n>sync.n)sync.n=n;
    if(m.o.num!==n){m.o.num=n;out=JSON.stringify(m)}
  }
  if(id&&['order','status','cash','name','cvoid','cancel','rush'].includes(m.t)&&!(m.t==='status'&&!m.u)){
    (sync.log[id]=sync.log[id]||{})[m.t]=out;saveSync();
  }
  return out;
}
const REPLAY={cocina:['order','status','name','cancel','rush'],caja:['order','cash','name','cvoid']};
function replayTo(c){
  const kinds=REPLAY[c.role];if(!kinds)return;
  Object.values(sync.log).forEach(e=>kinds.forEach(k=>{if(e[k]){try{const m=JSON.parse(e[k]);m.rp=1;wsSend(c,JSON.stringify(m))}catch{}}}));
}
function backfill(){ // recupera hora de "marchando" y de terminado de pedidos antiguos a partir del registro de sincronización
  let ch=0;Object.keys(sync.log||{}).forEach(id=>{const o=ledger[id],l=sync.log[id];if(!o||!l||!l.status)return;let m;try{m=JSON.parse(l.status)}catch{return}
    if(m.go&&!o.goAt){o.goAt=+m.go;ch++}if(m.st==='done'&&m.u&&!o.doneAt){o.doneAt=+m.u;ch++}});
  if(ch){saveLedger();log('Recuperados '+ch+' tiempos de cocina de pedidos anteriores')}
}
const saveLedger=()=>{clearTimeout(lsave);lsave=setTimeout(()=>writeJ(LEDGER,ledger),1500)};
function track(raw,src){
  let m;try{m=JSON.parse(raw)}catch{return}if(!m||typeof m!=='object')return;
  const get=id=>ledger[id];
  if(m.t==='sold'&&Array.isArray(m.list)){
    const nw=m.list.map(String),now=Date.now();
    nw.filter(n=>!ev.now.includes(n)).forEach(n=>ev.sold.push({n,s:'agotado',ts:now}));
    ev.now.filter(n=>!nw.includes(n)).forEach(n=>ev.sold.push({n,s:'disponible',ts:now}));
    ev.now=nw;saveEv();pushSoon();return;
  }
  if(src==='barra'&&m.t==='order'&&m.o&&m.o.id){
    const x=m.o,o=ledger[x.id]||{id:x.id,void:false,num:null,paidAt:0};
    Object.assign(o,{w:x.w||m.w||'',items:x.items||[],total:+x.total||0,don:+x.d||0,tb:x.tb||'',ts:x.ts||Date.now(),pay:x.pay||'',gv:+x.gv||0,tk:+x.tk||0,rm:x.rm||'',cf:x.cf?1:0,dev:m.dev||o.dev||''});
    if(x.p&&!o.paid){o.paid=true;o.paidAt=o.paidAt||Date.now()}else if(!x.p&&(x.pay==='efectivo'||x.pay==='ticket'||x.pay==='mixto')&&o.paid===undefined)o.paid=false;
    if(o.paid===undefined)o.paid=!!x.p;
    ledger[x.id]=o;saveLedger();
  }else if(src==='barra'&&m.t==='name'&&m.id){const o=get(m.id);if(o){o.tb=String(m.tb||'').slice(0,20);saveLedger()}}
  else if(src==='cocina'){
    const tup=m.t==='pong'?(m.st||[]).map(a=>({id:a[0],num:a[1],st:a[2]})):(m.id?[{id:m.id,num:m.num,st:m.st}]:[]);
    tup.forEach(a=>{const o=get(a.id);if(!o)return;if(a.num!=null)o.num=a.num;if(a.st==='void')o.void=true;
      if(m.t!=='pong'){if(m.go&&!o.goAt)o.goAt=+m.go||Date.now();if(a.st==='done'&&!o.doneAt)o.doneAt=Date.now();if(a.st==='new'&&o.doneAt)delete o.doneAt}
      ledger[a.id]=o});if(tup.length)saveLedger();
  }else if(src==='caja'&&m.t==='cash'&&m.id){const o=get(m.id);if(o){o.paid=!!m.paid;o.paidAt=m.paid?(m.pt||Date.now()):0;o.by=m.paid?(m.by||''):'';saveLedger()}}
  else if(m.t==='given'&&m.id){const o=get(m.id);if(o){if(+m.dt>0)o.dlAt=+m.dt;else delete o.dlAt;saveLedger()}}
  else if(m.t==='cvoid'&&m.id){const o=get(m.id);if(o){o.void=true;saveLedger()}}
}
const same=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&crypto.timingSafeEqual(x,y)};
const MIME={'.html':'text/html; charset=utf-8','.json':'application/json','.js':'text/javascript','.png':'image/png'};
const ips=()=>Object.values(os.networkInterfaces()).flat().filter(i=>i&&i.family==='IPv4'&&!i.internal).map(i=>i.address);
const log=(...a)=>console.log(new Date().toLocaleTimeString('es-ES'),...a);


/* aspecto de la carta de clientes + sesión con la nube (para publicar carta, aspecto y agotados) */
const hx=(v,d)=>/^#[0-9a-f]{6}$/i.test(String(v||''))?String(v).toLowerCase():d;
const THEME=()=>{const t=local.theme;return t&&typeof t==='object'?t:null};
const cleanTheme=t=>({bg:hx(t.bg,'#121110'),ac:hx(t.ac,'#c9a36a'),title:String(t.title||'').trim().slice(0,30),msg:String(t.msg||'').trim().slice(0,160),layout:t.layout==='cards'?'cards':'list',size:['s','m','l'].includes(t.size)?t.size:'m'});
const SBU=process.env.SUPABASE_URL||'https://trvpotojljatuoyegbbu.supabase.co',SBK='sb_publishable_fQ20fycMsWe3PHCXSNV1kQ_BCdh9P9W',SBH=t=>({apikey:SBK,'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})});
let cloud=null,pushT=0;
async function cloudLogin(email,password){
  const r=await fetch(SBU+'/auth/v1/token?grant_type=password',{method:'POST',headers:SBH(),body:JSON.stringify({email,password})});
  const a=await r.json();if(!r.ok)throw new Error('No se pudo entrar: '+(a.error_description||a.msg||r.status));
  cloud={tok:a.access_token,ref:a.refresh_token,exp:Date.now()+(a.expires_in||3600)*1000};
}
async function pushCloud(){
  if(!cloud)throw new Error('sin sesión');
  if(Date.now()>cloud.exp-60000){
    const r=await fetch(SBU+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:SBH(),body:JSON.stringify({refresh_token:cloud.ref})});
    const a=await r.json();if(!r.ok){cloud=null;throw new Error('La sesión de la nube ha caducado, vuelve a publicar')}
    cloud={tok:a.access_token,ref:a.refresh_token,exp:Date.now()+(a.expires_in||3600)*1000};
  }
  const up=await fetch(SBU+'/rest/v1/event_menus?on_conflict=code',{method:'POST',headers:Object.assign(SBH(cloud.tok),{Prefer:'resolution=merge-duplicates,return=minimal'}),body:JSON.stringify({code:CCODE().toLowerCase(),name:cfg().event||'',menu:cfg().menu||[],theme:THEME(),sold:ev.now||[],updated_at:new Date().toISOString()})});
  if(!up.ok)throw new Error('No se pudo publicar ('+up.status+'). ¿Es una cuenta de administrador?');
}
const pushSoon=()=>{if(!cloud)return;clearTimeout(pushT);pushT=setTimeout(()=>pushCloud().catch(e=>log('Nube:',e.message)),1500)};

/* HTTPS en el mismo puerto: el navegador solo deja usar la cámara en directo en páginas https (o localhost).
   El servidor se hace un certificado propio con openssl (viene en el Mac) y atiende http y https por el mismo puerto. */
function ensureCert(){
  try{
    const dir=path.join(__dirname,'cert'),P=f=>path.join(dir,f),ex=f=>fs.existsSync(P(f));
    fs.mkdirSync(dir,{recursive:true});
    const run=a=>cp.execFileSync('openssl',a,{stdio:'ignore'});
    /* 1) una entidad certificadora propia, que se crea una sola vez: es la que el móvil instala (y en la que confía) */
    if(!ex('ca.pem')||!ex('ca.key')){
      fs.writeFileSync(P('ca.cnf'),'[req]\ndistinguished_name=dn\nprompt=no\nx509_extensions=v3\n[dn]\nCN=Solera TPV Local CA\n[v3]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n');
      run(['req','-x509','-newkey','rsa:2048','-nodes','-keyout',P('ca.key'),'-out',P('ca.pem'),'-days','3650','-config',P('ca.cnf')]);
      ['key.pem','cert.pem','ips.txt'].forEach(f=>{try{fs.unlinkSync(P(f))}catch{}});
    }
    /* 2) el certificado del servidor, firmado por esa entidad; se rehace si cambia la IP, sin que el móvil tenga que volver a instalar nada */
    const cur=ips().concat(['127.0.0.1']),old=(()=>{try{return fs.readFileSync(P('ips.txt'),'utf8').split(',').filter(Boolean)}catch{return[]}})();
    if(!(ex('key.pem')&&ex('cert.pem')&&cur.every(i=>old.includes(i)))){
      const all=[...new Set(cur.concat(old))];
      fs.writeFileSync(P('srv.ext'),'subjectAltName=DNS:localhost,'+all.map(a=>'IP:'+a).join(',')+'\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n');
      run(['req','-new','-newkey','rsa:2048','-nodes','-keyout',P('key.pem'),'-out',P('srv.csr'),'-subj','/CN=Solera TPV']);
      run(['x509','-req','-in',P('srv.csr'),'-CA',P('ca.pem'),'-CAkey',P('ca.key'),'-CAcreateserial','-out',P('cert.pem'),'-days','800','-extfile',P('srv.ext')]);
      fs.writeFileSync(P('ips.txt'),all.join(','));
    }
    return {key:fs.readFileSync(P('key.pem')),cert:fs.readFileSync(P('cert.pem'))};
  }catch(e){return null}
}
const CAFILE=path.join(__dirname,'cert','ca.pem');
const send=(res,code,body,type='application/json')=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'x-pin,content-type'});res.end(body)};
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x'),p=u.pathname;
  if(p==='/api/join'){return same(u.searchParams.get('code')||'',CODE())?send(res,200,JSON.stringify({ok:true,event:cfg().event||'',bizum:bizumOn(u.searchParams.get('name'))})):send(res,401,'{"error":"código incorrecto"}')}
  if(p==='/api/config'){const c=cfg();return send(res,200,JSON.stringify({menu:c.menu||null,goal:c.goal||0,event:c.event||'',ccode:CCODE(),theme:THEME()}))}
  if(p==='/api/info')return send(res,200,JSON.stringify({ips:ips(),port:PORT,tls:!!tlsServer,ca:fs.existsSync(CAFILE),clients:[...clients].filter(c=>c.role!=='hub').map(c=>({role:c.role,dev:c.dev})),peers:PEERS(),self:ips().map(i=>i+':'+PORT)}));
  if(p==='/api/sold')return send(res,200,JSON.stringify({list:ev.now||[]}));
  if(p==='/api/used'){const id=String(u.searchParams.get('id')||'');return send(res,200,JSON.stringify({used:!!(id&&ledger[id]&&!ledger[id].void)}))}
  if(p==='/ca.crt'){return fs.readFile(CAFILE,(e,b)=>{if(e){res.writeHead(404);return res.end('no')}res.writeHead(200,{'Content-Type':'application/x-x509-ca-cert','Content-Disposition':'attachment; filename="solera-tpv-ca.crt"','Cache-Control':'no-store'});res.end(b)})}
  if(p==='/api/ping')return send(res,200,'{"ok":true}');
  if(p==='/admin'||p==='/admin/'||p==='/admin.html'){return fs.readFile(path.join(__dirname,'admin-local.html'),(e,b)=>e?send(res,404,'no'):send(res,200,b,'text/html; charset=utf-8'))}
  if(p.startsWith('/api/admin/')){
    if(!same(req.headers['x-pin']||u.searchParams.get('pin')||'',PIN()))return send(res,401,'{"error":"PIN incorrecto"}');
    if(p==='/api/admin/state'){
      backfill();
      const cl={barra:0,cocina:0,caja:0};clients.forEach(c=>{if(cl[c.role]!=null)cl[c.role]++});
      const names=new Map();const add=n=>{if(n&&!names.has(norm(n)))names.set(norm(n),n)};
      Object.values(ledger).forEach(o=>add(o.w));(cfg().bizum||[]).forEach(add);Object.keys(local.bizum).forEach(add);
      return send(res,200,JSON.stringify({ccode:CCODE(),tls:!!tlsServer,ca:fs.existsSync(CAFILE),theme:THEME(),cloudOn:!!cloud,child:IS_CHILD,port:PORT,zambombas:zs.map(z=>Object.assign({},z,{running:!!procs[z.slug]})),event:cfg().event||'',code:CODE(),goal:cfg().goal||0,clients:cl,peers:PEERS(),self:ips().map(i=>i+':'+PORT),
        menu:cfg().menu||[],menuLocal:Array.isArray(local.menu)&&local.menu.length>0,orders:Object.values(ledger),events:ev,kdiag:{sync:Object.values(sync.log||{}).filter(l=>l.status).length,ver:3},bizum:[...names.values()].sort((a,b)=>a.localeCompare(b)).map(n=>({name:n,on:bizumOn(n)}))}));
    }
    if(req.method==='POST'){
      let body='';req.on('data',d=>{body+=d;if(body.length>1e5)req.destroy()});
      return req.on('end',()=>{let j={};try{j=JSON.parse(body||'{}')}catch{}
        if(p==='/api/admin/bizum'&&j.name){const o=Object.keys(local.bizum).find(k=>norm(k)===norm(j.name))||String(j.name).trim();local.bizum[o]=!!j.on;writeJ(LOCAL,local);log('Bizum',o,j.on?'activado':'desactivado');return send(res,200,'{"ok":true}')}
        if(p==='/api/admin/menu'){
          if(j.restore===true){delete local.menu;delete local.goal;writeJ(LOCAL,local);log('Carta restaurada a la de la nube');return send(res,200,'{"ok":true}')}
          const m=Array.isArray(j.menu)?j.menu.map(c=>({name:String(c.name||'').trim().slice(0,40),items:(Array.isArray(c.items)?c.items:[]).map(i=>({n:String(i.n||'').trim().slice(0,60),p:Math.round((+i.p||0)*100)/100,k:i.k==='b'?'b':'c'})).filter(i=>i.n&&i.p>=0)})).filter(c=>c.name&&c.items.length):[];
          if(!m.length)return send(res,400,'{"error":"la carta está vacía"}');
          {const nm=new Set(m.flatMap(c=>c.items.map(i=>i.n))),om=new Set((cfg().menu||[]).flatMap(c=>c.items.map(i=>i.n))),now=Date.now();
            [...om].filter(n=>!nm.has(n)).forEach(n=>ev.menu.push({n,s:'retirado',ts:now}));[...nm].filter(n=>!om.has(n)).forEach(n=>ev.menu.push({n,s:'añadido',ts:now}));saveEv()}
          local.menu=m;if(j.goal!=null)local.goal=Math.max(0,+j.goal||0);writeJ(LOCAL,local);pushSoon();log('Carta actualizada desde el panel ('+m.reduce((a,c)=>a+c.items.length,0)+' productos)');return send(res,200,'{"ok":true}')}
        if(p==='/api/admin/zambombas'&&!IS_CHILD){
          if(j.name!=null){const r=zCreate(j.name,j.code);return send(res,r.error?400:200,JSON.stringify(r))}
          const z=zs.find(x=>x.slug===j.slug);if(!z)return send(res,404,'{"error":"no existe"}');
          if(j.action==='start'){z.on=true;saveZ();zStart(z)}else if(j.action==='stop'){z.on=false;saveZ();zStop(z)}
          else if(j.action==='delete'){zStop(z);zs=zs.filter(x=>x!==z);saveZ()}
          return send(res,200,'{"ok":true}')}
        if(p==='/api/admin/ccode'){
          const c=String(j.ccode||'').toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/^-|-$/g,'').slice(0,30);
          if(c.length<3)return send(res,400,'{"error":"El código de clientes tiene que tener al menos 3 letras"}');
          local.ccode=c;writeJ(LOCAL,local);return send(res,200,JSON.stringify({ok:true,ccode:c}))}
        if(p==='/api/admin/publishmenu'){
          return (async()=>{try{
            if(j.email||!cloud)await cloudLogin(String(j.email||''),String(j.password||''));
            await pushCloud();log('Carta, aspecto y agotados publicados para clientes con el código '+CCODE());send(res,200,JSON.stringify({ok:true,ccode:CCODE()}))
          }catch(e){send(res,400,JSON.stringify({error:e.message.startsWith('No se')||e.message.startsWith('La ses')?e.message:'Sin internet o sin acceso a la nube: '+e.message}))}})()}
        if(p==='/api/admin/sold'){
          let list=Array.isArray(j.list)?j.list.map(String):(ev.now||[]).slice();
          if(j.n){const n=String(j.n);const has=list.includes(n);if(j.sold===true&&!has)list.push(n);else if(j.sold===false)list=list.filter(x=>x!==n)}
          list=list.slice(0,300);
          const raw=JSON.stringify({t:'sold',list,src:'caja'});track(raw,'caja');deliverLocal(raw,'caja',null);toPeers(raw);
          log('Agotados cambiados desde el panel: '+(list.join(', ')||'ninguno'));return send(res,200,JSON.stringify({ok:true,list}))}
        if(p==='/api/admin/theme'){
          if(j.reset===true)delete local.theme;else local.theme=cleanTheme(j.theme||{});
          writeJ(LOCAL,local);pushSoon();return send(res,200,JSON.stringify({ok:true,theme:THEME()}))}
        if(p==='/api/admin/soldtime'){
          const n=String(j.n||'').slice(0,60);if(!n)return send(res,400,'{"error":"falta el producto"}');
          if(j.del===true){ev.sold=ev.sold.filter(e=>e.n!==n);saveEv();return send(res,200,'{"ok":true}')}
          const mm=String(j.hm||'').match(/^(\d{1,2}):(\d{2})$/);if(!mm)return send(res,400,'{"error":"hora no válida"}');
          const t0=Object.values(ledger).map(o=>o.ts).filter(Boolean).sort((a,b)=>a-b)[0]||Date.now(),d=new Date(t0);
          const base=new Date(t0);base.setHours(+mm[1],+mm[2],0,0);let ts=base.getTime();if(ts<t0-30*60000)ts+=864e5;
          ev.sold=ev.sold.filter(e=>!(e.n===n&&e.m));ev.sold.push({n,s:'agotado',ts,m:1});ev.sold.sort((a,b)=>a.ts-b.ts);saveEv();log('Hora de agotado apuntada a mano: '+n+' '+mm[1]+':'+mm[2]);return send(res,200,'{"ok":true}')}
        if(p==='/api/admin/reset'&&j.confirm===true){ledger={};writeJ(LEDGER,ledger);sync={n:0,nums:{},log:{}};writeJ(SYNC,sync);ev={sold:[],now:[],menu:[]};saveEv();log('Datos de la noche borrados');return send(res,200,'{"ok":true}')}
        send(res,400,'{"error":"petición no válida"}')});
    }
    return send(res,404,'no');
  }
  /* los móviles que entren por http a la app se pasan solos a https (así tienen cámara y avisos); localhost y la página de clientes siguen en http */
  if(tlsServer&&!req.socket.encrypted&&(p==='/'||p==='/index.html')){const h=String(req.headers.host||'').split(':')[0];if(h&&!['localhost','127.0.0.1','[::1]'].includes(h)){res.writeHead(302,{Location:'https://'+req.headers.host+req.url,'Cache-Control':'no-store'});return res.end()}}
  const m=p.match(/^\/(index\.html|pedir(?:\.html)?|manifest\.json|sw\.js|[\w-]+\.png)?$/);
  if(!m)return send(res,404,'no');
  const f=/^pedir/.test(m[1]||'')?'pedir.html':(m[1]||'index.html'),file=path.join(ROOT,f);
  fs.readFile(file,(e,buf)=>{
    if(e)return send(res,404,'no');
    if(f==='index.html')buf=Buffer.from(buf.toString().replace('<head>','<head><script>window.HUB=1</script>'));
    res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(buf);
  });
});

/* ---- WebSocket mínimo (RFC 6455), sin dependencias ---- */
const clients=new Set();let recent=[];            // recent: avisos de cocina para quien se reconecte
const frame=(op,payload)=>{
  const b=Buffer.isBuffer(payload)?payload:Buffer.from(payload),n=b.length;let h;
  if(n<126)h=Buffer.from([0x80|op,n]);else if(n<65536){h=Buffer.alloc(4);h[0]=0x80|op;h[1]=126;h.writeUInt16BE(n,2)}else{h=Buffer.alloc(10);h[0]=0x80|op;h[1]=127;h.writeBigUInt64BE(BigInt(n),2)}
  return Buffer.concat([h,b]);
};
const wsSend=(c,s)=>{try{c.socket.write(frame(1,s))}catch{}};
/* ---- enlace entre servidores: reenvían los mensajes entre sí (con deduplicado) ---- */
const HID=crypto.randomBytes(4).toString('hex');let SEQ=0;const seen=new Set(),peers=new Set();
const mark=id=>{seen.add(id);if(seen.size>6000){const it=seen.values();for(let i=0;i<2000;i++)seen.delete(it.next().value)}};
const toPeers=raw=>{const id=HID+(++SEQ);mark(id);const w=JSON.stringify({h:id,m:raw});peers.forEach(p=>p.send(w))};
const deliverLocal=(raw,src,except)=>clients.forEach(o=>{if(o!==except&&o.role!=='hub'&&(src==='caja'||src==='cocina'||o.role!==src))wsSend(o,raw)});
const noteRecent=(raw,src)=>{if(src==='cocina'){try{const m=JSON.parse(raw);if(m.t==='msg'){recent.push({t:Date.now(),raw});recent=recent.slice(-20)}}catch{}}};
function fromPeer(w,p){
  let o;try{o=JSON.parse(w)}catch{return}
  if(!o||!o.h||seen.has(o.h))return;mark(o.h);
  let src='barra';try{src=JSON.parse(o.m).src||'barra'}catch{}
  o.m=remember(o.m,src);w=JSON.stringify(o);
  noteRecent(o.m,src);track(o.m,src);deliverLocal(o.m,src,null);
  peers.forEach(q=>{if(q!==p)q.send(w)});
}
function link(addr){
  if(typeof WebSocket==='undefined'){log('⚠ Este Node no admite enlazar servidores (hace falta Node 22 o superior)');return}
  const go=()=>{
    let ws;try{ws=new WebSocket(`ws://${addr}/ws?role=hub&dev=${HID}&code=${encodeURIComponent(CODE())}`)}catch{setTimeout(go,3000);return}
    const p={send:s=>{try{if(ws.readyState===1)ws.send(s)}catch{}}};
    ws.onopen=()=>{peers.add(p);log('⇄ enlazado con el servidor',addr)};
    ws.onmessage=e=>fromPeer(String(e.data),p);
    ws.onclose=()=>{if(peers.delete(p))log('⇄ enlace perdido con',addr);setTimeout(go,3000)};
    ws.onerror=()=>{try{ws.close()}catch{}};
  };go();
}
server.on('upgrade',(req,socket)=>{
  const u=new URL(req.url,'http://x');
  const key=req.headers['sec-websocket-key'];
  if(u.pathname!=='/ws'||!key){socket.destroy();return}
  if(!same(u.searchParams.get('code')||'',CODE())){socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');return}
  const rq=u.searchParams.get('role'),role=['cocina','caja','hub'].includes(rq)?rq:'barra',dev=(u.searchParams.get('dev')||'?').slice(0,12);
  const accept=crypto.createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
  socket.setNoDelay(true);socket.setKeepAlive(true,15000);
  const c={socket,role,dev,buf:Buffer.alloc(0),frag:[],alive:Date.now()};
  clients.add(c);log('＋',role,dev,'· conectados:',clients.size);
  if(role==='barra'){const now=Date.now();recent=recent.filter(x=>now-x.t<120000);recent.forEach(x=>wsSend(c,x.raw))}
  replayTo(c);
  const pobj={send:s=>wsSend(c,s)};if(role==='hub')peers.add(pobj);
  const relay=raw=>{
    if(role==='hub'){fromPeer(raw,pobj);return}
    raw=remember(raw,role);
    if(role==='barra'){try{const m=JSON.parse(raw);if(m.t==='order'&&m.o&&m.o.id)log('🧾 pedido #'+String(m.o.num).padStart(3,'0'),'·',m.w||m.o.w||'?','·',(m.o.items||[]).map(i=>i.q+'× '+i.n).join(', '),'· total',m.o.total)}catch{}}
    noteRecent(raw,role);track(raw,role);deliverLocal(raw,role,c);toPeers(raw);
  };
  const onData=d=>{
    c.buf=Buffer.concat([c.buf,d]);
    for(;;){
      const b=c.buf;if(b.length<2)return;
      const fin=!!(b[0]&0x80),op=b[0]&15,masked=!!(b[1]&0x80);let len=b[1]&0x7f,o=2;
      if(len===126){if(b.length<4)return;len=b.readUInt16BE(2);o=4}else if(len===127){if(b.length<10)return;len=Number(b.readBigUInt64BE(2));o=10}
      if(len>1<<20){socket.destroy();return}
      const mk=masked?4:0;if(b.length<o+mk+len)return;
      let pl=Buffer.from(b.subarray(o+mk,o+mk+len));
      if(masked){const m=b.subarray(o,o+4);for(let i=0;i<pl.length;i++)pl[i]^=m[i&3]}
      c.buf=b.subarray(o+mk+len);c.alive=Date.now();
      if(op===8){try{socket.end(frame(8,Buffer.alloc(0)))}catch{}return}
      if(op===9){try{socket.write(frame(10,pl))}catch{}continue}
      if(op===10)continue;
      if(op===1||op===2||op===0){
        if(op!==0)c.frag=[];c.frag.push(pl);
        if(fin){const raw=Buffer.concat(c.frag).toString();c.frag=[];if(raw)relay(raw)}
      }
    }
  };
  const bye=()=>{peers.delete(pobj);if(clients.delete(c))log('－',role,dev,'· conectados:',clients.size)};
  socket.on('data',onData);socket.on('close',bye);socket.on('error',()=>{bye();socket.destroy()});
});
setInterval(()=>{const now=Date.now();clients.forEach(c=>{if(now-c.alive>60000){c.socket.destroy();return}try{c.socket.write(frame(9,'k'))}catch{}})},20000);

if(IS_CHILD)process.on('disconnect',()=>process.exit(0));
const TLS=ensureCert();let tlsServer=null;
if(TLS){tlsServer=https.createServer(TLS);tlsServer.on('request',(q,r)=>server.emit('request',q,r));tlsServer.on('upgrade',(q,so,h)=>server.emit('upgrade',q,so,h));tlsServer.on('tlsClientError',()=>{})}
const front=net.createServer(sock=>{
  sock.on('error',()=>{});
  sock.once('data',b=>{sock.pause();sock.unshift(b);(b[0]===0x16&&tlsServer?tlsServer:server).emit('connection',sock);process.nextTick(()=>sock.resume())});
});
front.on('error',e=>{if(e.code==='EADDRINUSE'){console.log('\n  El puerto '+PORT+' ya está en uso: casi seguro que el servidor sigue abierto en otra ventana de Terminal.\n  Ciérralo con Ctrl+C en esa ventana, o para todos con:  pkill -f "node hub.js"\n  (y vuelve a arrancar este).\n');process.exit(1)}throw e});
front.listen(PORT,'0.0.0.0',()=>{
  console.log('\n  SOLERA TPV · servidor local\n');
  console.log('  Evento:',cfg().event||'(sin nombre)','· datos en hub/'+path.basename(DATA));
  console.log('  Código del evento:',CODE());
  if(TLS)console.log('  Móviles (camareros) →',ips().map(i=>`https://${i}:${PORT}`).join('   ')||'(sin red Wi-Fi todavía)','\n    (Si el móvil avisa de que no es una conexión privada, instala una vez el certificado: panel de administrador → «Instalar el certificado en los móviles». Si entran por http se pasan solos a https)');
  else console.log('  Móviles (camareros) →',ips().map(i=>`http://${i}:${PORT}`).join('   ')||'(sin red Wi-Fi todavía)','\n    (no se encontró openssl: sin https la cámara en directo y los avisos del sistema no funcionarán en los móviles)');
  console.log('  Esta tablet (cocina) → http://localhost:'+PORT);
  console.log('  Panel de administrador → http://localhost:'+PORT+'/admin   (PIN: '+PIN()+')\n');
  PEERS().forEach(a=>{console.log('  Enlazando con el servidor',a);link(a)});
  if(!IS_CHILD)zs.filter(z=>z.on!==false).forEach(zStart);
});
