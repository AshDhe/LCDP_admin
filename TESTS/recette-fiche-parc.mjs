import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const root=process.cwd(),pub=path.join(root,'reference-public'),out='/tmp/lcdp-recette';
await fs.mkdir(out,{recursive:true});
const mainJS=await fs.readFile(path.join(pub,'ESPACE-PUBLIC/fiche-parc.js'));
const oldJS=await fs.readFile(path.join(process.env.RUNNER_TEMP,'fiche-parc-deployee.js'));
const hash=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const adminJS=await fs.readFile('ESPACE-ADMIN/B_PARCS/FicheParc.js');
const ressources=[
 ['public-production','https://lacleduparc.fr/ESPACE-PUBLIC/fiche-parc.js',mainJS],
 ['admin-production','https://admin.lacleduparc.fr/ESPACE-ADMIN/B_PARCS/FicheParc.js',adminJS],
 ['public-qa','https://ashdhe.github.io/LCDP_public/ESPACE-PUBLIC/fiche-parc.js',mainJS],
 ['admin-qa','https://ashdhe.github.io/LCDP_admin/ESPACE-ADMIN/B_PARCS/FicheParc.js',adminJS]
];
const scriptsServis={};
await Promise.all(ressources.map(async([label,url,local])=>{
 try{
  const r=await fetch(url,{headers:{'Cache-Control':'no-cache','Accept':'application/javascript,text/javascript,*/*'},signal:AbortSignal.timeout(20000),redirect:'manual'});
  const b=Buffer.from(await r.arrayBuffer()),debut=b.toString('utf8',0,200);
  const type=r.headers.get('content-type')||'';
  const js=r.ok&&/javascript|ecmascript/.test(type)&&!/^\s*</.test(debut);
  const resultat={label,url,status:r.status,type,server:r.headers.get('server'),cache:r.headers.get('cf-cache-status'),age:r.headers.get('age'),etag:r.headers.get('etag'),location:r.headers.get('location'),challenge:r.headers.get('cf-mitigated'),length:b.length,hash:hash(b),local:hash(local),identique:b.equals(local),ancienPublic:b.equals(oldJS),js,montageCommun:js&&b.includes('monterPageDansConteneur'),controleurCommun:js&&b.includes('monterDansConteneur'),compatibiliteAdmin:js&&b.includes('await module.monterDansConteneur(hote,parc,'),debut:debut.replace(/\s+/g,' ').slice(0,120)};
  console.log('RESSOURCE_SERVIE',JSON.stringify(resultat));
  if(js)scriptsServis[label]=b;
 }catch(e){console.log('RESSOURCE_INACCESSIBLE',label,e.message);}
}));
const id='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const fixtures=[
 {idparc:id,nom:'AVARAY',dptmt:'41',statut:'enligne',prez:'Texte de recette uniquement.',exterieur:'Extérieur de recette.',photoseditorial:{},accesfiche:{entree:'Entrée de recette.'},validcarte:false},
 {idparc:id,nom:'RECETTE_SANS_MEDIA',dptmt:'49',statut:'3-encours',prez:null,exterieur:null,photoseditorial:{},accesfiche:{},validcarte:false}
];
const browser=await chromium.launch({headless:true});
const failed=[];
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.geojson':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.woff2':'font/woff2'};
async function run(label,space,fixture,source='main',production=false){
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const errors=[],bad=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),p=u.pathname;
  const cors={'access-control-allow-origin':route.request().headers().origin||'*','access-control-allow-credentials':'true','access-control-allow-headers':'*'};
  const json=(data,status=200)=>route.fulfill({status,headers:cors,contentType:'application/json',body:JSON.stringify(data)});
  if(u.hostname.endsWith('-api.lacleduparc.fr')){
   if(p==='/authorize')return json({success:true,admin:{type:'root'},route:{},permission:true,sessionId:'fixture'});
   if(p==='/menu')return json({success:true,slots:Array.from({length:192},()=>({disponible:false}))});
   if(p==='/edition-parc')return json({success:true,parc:fixture});
   if(p==='/accesdetail')return json({success:true,parc:{idparc:id,accesdetail:{entree:{texte:fixture.accesfiche.entree||''}}}});
   if(p==='/fiche-parc')return json({success:true,parc:fixture,parcs:[],localites:[]});
   if(p==='/photoeditorial-public')return json({success:true,photoseditorial:{},accesfiche:fixture.accesfiche});
   return json({success:false},401);
  }
  if(production)return route.continue();
  const base=u.hostname==='admin.lacleduparc.fr'?root:u.hostname==='lacleduparc.fr'?pub:null;
  if(!base)return route.abort();
  const file=path.resolve(base,'.'+decodeURIComponent(p));
  if(!file.startsWith(base+path.sep))return route.abort();
  try{
   const body=source==='production-scripts'&&p==='/ESPACE-PUBLIC/fiche-parc.js'&&scriptsServis['public-production']?scriptsServis['public-production']:source==='production-scripts'&&p==='/ESPACE-ADMIN/B_PARCS/FicheParc.js'&&scriptsServis['admin-production']?scriptsServis['admin-production']:p==='/ESPACE-PUBLIC/fiche-parc.js'&&source==='old'?oldJS:await fs.readFile(file);
   return route.fulfill({status:200,body,headers:cors,contentType:mime[path.extname(file)]||'application/octet-stream'});
  }catch{bad.push(p);return route.fulfill({status:404,headers:cors,body:''});}
 });
 const url=(space==='admin'?'https://admin.lacleduparc.fr/ESPACE-ADMIN/B_PARCS/FicheParc.html':'https://lacleduparc.fr/ESPACE-PUBLIC/fiche-parc.html')+'?idparc='+id;
 try {
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000});
  await page.locator('[data-lcdp-box-fiche-parc]').first().waitFor({state:'visible',timeout:45000});
  await page.evaluate(()=>document.fonts.ready);
  const result=await page.evaluate(()=>{
   const el=document.querySelector('[data-lcdp-box-fiche-parc]');
   const box=el.getBoundingClientRect();
   const title=el.querySelector('[data-lcdp-fiche-parc-title]');
   const rect=title?.getBoundingClientRect();
   return {title:title?.textContent?.trim(),width:Math.round(box.width),height:Math.round(box.height),titleWidth:Math.round(rect?.width||0),classes:el.className,text:el.innerText,images:[...el.querySelectorAll('img')].filter(n=>n.getClientRects().length).map(n=>({src:n.getAttribute('src'),ok:n.complete&&n.naturalWidth>0})),api:typeof window.LCDP_FicheParc?.monterPageDansConteneur,body:document.body.className};
  });
  console.log('RENDU',label,JSON.stringify(result));
  assert.ok(result.title&&result.width>100&&result.height>0,'fiche visible');
  if(space==='admin'){
   assert.ok(!result.images.some(n=>n.src?.includes('cardlogo.webp')),'aucune substitution');
   if(!fixture.prez)assert.ok(!result.text.includes('Présentation non renseignée'),'pas de présentation inventée');
   else assert.ok(result.text.includes(fixture.prez),'présentation réelle de la fixture');
  }
 }catch(e){failed.push(label);console.log('ECHEC',label,e.message,await page.locator('body').innerText().catch(()=>''));}
 finally{
  console.log('DIAGNOSTIC',label,JSON.stringify({errors:errors.slice(0,20),bad:bad.slice(0,30)}));
  await page.screenshot({path:out+'/'+label+'.png',fullPage:true}).catch(()=>{});
  await page.close();
 }
}
try{
 await run('public-reference','public',fixtures[0]);
 await run('admin-main-photo','admin',fixtures[0]);
 await run('admin-main-vide','admin',fixtures[1]);
 await run('admin-public-precedent','admin',fixtures[1],'old');
 if(scriptsServis['public-production']&&scriptsServis['admin-production'])await run('admin-scripts-production','admin',fixtures[1],'production-scripts');
 else console.log('RECETTE_PRODUCTION_BLOQUEE','Les deux réponses JavaScript authentiques ne sont pas disponibles.');

}finally{await browser.close();}
console.log('BILAN',JSON.stringify({failed}));
if(failed.length)process.exitCode=1;
