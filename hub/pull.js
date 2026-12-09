#!/usr/bin/env node
/* Descarga la carta, el objetivo y el código del evento desde la nube (hace falta internet y la cuenta admin).
   Uso:  node pull.js admin@voldenstudio.com CONTRASEÑA
   Después arranca el servidor: node hub.js                                                           */
'use strict';
const fs=require('fs'),path=require('path');
const URL_=process.env.SUPABASE_URL||'https://trvpotojljatuoyegbbu.supabase.co',KEY='sb_publishable_fQ20fycMsWe3PHCXSNV1kQ_BCdh9P9W';
const [email,password]=process.argv.slice(2);
const _ev=(()=>{const i=process.argv.indexOf('--evento');return i>0&&process.argv[i+1]?String(process.argv[i+1]).replace(/[^\w-]/g,''):''})(),DATAD=_ev?'data-'+_ev:'data';
if(!email||!password){console.log('Uso: node pull.js correo contraseña');process.exit(1)}
const H=t=>({apikey:KEY,'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})});
(async()=>{
  const r=await fetch(URL_+'/auth/v1/token?grant_type=password',{method:'POST',headers:H(),body:JSON.stringify({email,password})});
  const j=await r.json();if(!r.ok){console.log('No se pudo entrar:',j.error_description||j.msg||r.status);process.exit(1)}
  const get=async p=>{const x=await fetch(URL_+p,{headers:H(j.access_token)});if(!x.ok)throw new Error(p+' '+x.status);return x.json()};
  const rows=await get('/rest/v1/menu_items?select=category,name,price,sort,station&active=eq.true&order=sort.asc');
  const st=await get('/rest/v1/settings?select=key,value');const S=Object.fromEntries(st.map(x=>[x.key,x.value]));
  let bizum=[];try{bizum=(await get('/rest/v1/profiles?select=name&bizum=eq.true&active=eq.true')).map(x=>x.name)}catch{}
  const menu=[],idx=new Map();
  rows.forEach(x=>{let c=idx.get(x.category);if(!c){c={name:x.category,items:[]};idx.set(x.category,c);menu.push(c)}c.items.push({n:x.name,p:Number(x.price),k:x.station==='barra'?'b':'c'})});
  fs.mkdirSync(path.join(__dirname,DATAD),{recursive:true});
  fs.writeFileSync(path.join(__dirname,DATAD,'config.json'),JSON.stringify({menu,goal:Number(S.goal)||0,event:S.event_name||'',code:S.access_code||'',bizum},null,2));
  /* copia pública de la carta para el enlace de camareros de prueba (?camarero); súbela con git */
  try{fs.writeFileSync(path.join(__dirname,'..','menu.json'),JSON.stringify({menu,goal:Number(S.goal)||0,event:S.event_name||''},null,1))}catch{}
  /* la carta de la nube sustituye a la editada en el panel local (usa --conservar para mantenerla) */
  let borrada=false;
  if(!process.argv.includes('--conservar')){try{const f=path.join(__dirname,DATAD,'local.json'),l=JSON.parse(fs.readFileSync(f,'utf8'));if(l.menu||l.goal!=null){delete l.menu;delete l.goal;fs.writeFileSync(f,JSON.stringify(l,null,2));borrada=true}}catch{}}
  console.log(`✔ Guardado: ${rows.length} productos · objetivo ${S.goal||0} € · código ${S.access_code||'(sin código)'} · Bizum: ${bizum.length?bizum.join(', '):'nadie'}`);
  if(borrada)console.log('✔ La carta editada en el panel local se ha sustituido por la de la nube. Si el servidor está encendido, los móviles la recibirán en ~30 s.');
})().catch(e=>{console.log('Error:',e.message);process.exit(1)});
