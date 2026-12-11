(() => {
  'use strict';
  const cfg=window.SITE_CONFIG||{};
  const base=String(cfg.workerAdminDataUrl||cfg.WORKER_ADMIN_DATA_URL||window.ADMIN_CONFIG?.API_ADMIN_DATA||'').replace(/\/+$/,'');
  const byId=id=>document.getElementById(id);
  const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;};
  const btn=(txt,fn,cls='lcdp-button')=>{const b=el('button',cls,txt);b.type='button';b.addEventListener('click',fn);return b;};
  let rows=[],tab='GACC',busy=false,ready=false;
  const status=byId('lcdp-regles-status'),form=byId('lcdp-regles-form'),dialog=byId('lcdp-regles-dialog'),formStatus=byId('lcdp-regles-form-status');
  const control=n=>form.elements.namedItem(n);
  const msg=(t,err=false)=>{status.textContent=t;status.dataset.error=String(err);};
  async function api(body){
    if(!base)throw Error('Service Admin non configuré.');
    const r=await fetch(base+'/admin/regles',{method:body?'POST':'GET',credentials:'include',cache:'no-store',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
    const v=await r.json().catch(()=>null);
    if(!r.ok||v?.success!==true||!Array.isArray(v.rows))throw Error(v?.message||'Service Règles Admin indisponible.');
    return v.rows;
  }
  const activeId=nom=>rows.find(r=>r.nomregle===nom&&r.active)?.idregle||null;
  function render(){
    const nav=byId('lcdp-regles-tabs');nav.replaceChildren();
    for(const cat of [...new Set(['GACC',...rows.map(r=>r.categorie)])].sort()){
      const b=btn(cat,()=>{tab=cat;render();},'lcdp-button');b.setAttribute('aria-pressed',String(cat===tab));b.disabled=busy;nav.append(b);
    }
    byId('lcdp-regles-description').textContent=tab==='GACC'?'GACC — Garantie d’accès':tab==='HMAX'?'HMAX — Horizon maximum de souscription':tab;
    const table=el('table','lcdp-regles-table'),head=table.createTHead().insertRow();
    for(const t of ['ID règle','Nom de la règle','Active','Valeur','Description','Création','']){const th=el('th','',t);th.scope='col';head.append(th);}
    const tbody=table.createTBody();
    for(const r of rows.filter(r=>r.categorie===tab)){
      const tr=tbody.insertRow();tr.dataset.active=String(r.active);
      const cell=(txt,cls='')=>{const c=tr.insertCell();c.textContent=txt;c.className=cls;return c;};
      cell(r.idregle,'lcdp-regles-id');cell(r.nomregle);
      const ck=el('input');ck.type='checkbox';ck.checked=r.active;ck.disabled=r.active||busy;ck.setAttribute('aria-label','Activer '+r.nomregle+' '+r.idregle);
      ck.addEventListener('change',async()=>{if(!await window.LCDP_DIALOGUES_ADMIN.confirmer('Activer '+r.nomregle+' = '+r.valeur+' ? La version active précédente est désactivée.')){ck.checked=false;return;}await mutate({action:'activer',nomregle:r.nomregle,idregle:r.idregle,attendu:activeId(r.nomregle)});});
      tr.insertCell().append(ck);cell(String(r.valeur));cell(r.description);cell(new Date(r.datecreation).toLocaleString('fr-FR',{timeZone:'Europe/Paris'}));
      const b=btn('Nouvelle version',()=>open(r));b.disabled=busy;tr.insertCell().append(b);
    }
    const slot=byId('lcdp-regles-table-slot');slot.replaceChildren(table);
    byId('lcdp-regles-ajouter').disabled=busy||!ready;
  }
  function open(r){
    if(busy||!ready)return;form.reset();formStatus.textContent='';
    control('categorie').value=r?.categorie||tab;control('nomregle').value=r?.nomregle||'';control('valeur').value=r?.valeur??'';control('description').value=r?.description||'';
    control('categorie').readOnly=!!r;control('nomregle').readOnly=!!r;
    dialog.showModal();
  }
  async function mutate(body,creation=false){
    if(busy)return;busy=true;render();form.querySelector('button[type=submit]').disabled=true;
    try{rows=await api(body);if(creation){tab=body.categorie;dialog.close();}msg('Enregistrement confirmé.');}
    catch(e){msg(e.message,true);if(creation)formStatus.textContent=e.message;try{rows=await api();}catch{}}
    finally{busy=false;form.querySelector('button[type=submit]').disabled=false;render();}
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(!form.reportValidity()||busy)return;
    const nomregle=control('nomregle').value.trim(),categorie=control('categorie').value.trim(),valeur=control('valeur').valueAsNumber,active=control('active').checked,description=control('description').value.trim();
    if(active&&!await window.LCDP_DIALOGUES_ADMIN.confirmer('Activer '+nomregle+' = '+valeur+' ?'))return;
    await mutate({action:'creer',nomregle,categorie,valeur,active,description,attendu:activeId(nomregle)},true);
  });
  byId('lcdp-regles-annuler').addEventListener('click',()=>{if(!busy)dialog.close();});
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  byId('lcdp-regles-ajouter').addEventListener('click',()=>open(null));
  async function init(){
    if(!await window.LCDP_GUARD_ADMIN.verifierAccesPageAdmin())return;
    const b=await fetch(window.LCDP_urlAdmin('/ESPACE-ADMIN/A_STRUCTURE/box-bandeau-nav-admin.html'),{cache:'no-cache'});if(!b.ok)throw Error('Bandeau indisponible.');
    const slot=byId('lcdp-bandeau-slot'),tpl=document.createElement('template');tpl.innerHTML=(await b.text()).trim();slot.append(tpl.content);
    slot.querySelectorAll('[data-site-href]').forEach(e=>e.href=e.dataset.space==='admin'?window.LCDP_urlAdmin(e.dataset.siteHref):window.LCDP_urlPublic(e.dataset.siteHref));
    slot.querySelectorAll('[data-site-src]').forEach(e=>e.src=window.LCDP_urlObjet(String(e.dataset.siteSrc).replace(/^\/?OBJET\/?/, '/')));
    await window.LCDP_MENU_GAUCHE_ADMIN.initialiser({slotId:'lcdp-menu-gauche-admin-slot',categorieActive:'admin'});
    byId('lcdp-main-admin').hidden=false;byId('lcdp-regles-ajouter').disabled=true;
    rows=await api();ready=true;render();
  }
  init().catch(e=>{byId('lcdp-main-admin').hidden=false;byId('lcdp-regles-ajouter').disabled=true;msg(e.message,true);});
})();