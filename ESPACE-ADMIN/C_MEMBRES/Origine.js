(() => {
  "use strict";
  const cfg=window.SITE_CONFIG||{};
  const admin=p=>window.LCDP_urlAdmin(p);
  const publicUrl=p=>window.LCDP_urlPublic(p);
  const objet=p=>window.LCDP_urlObjet(p);
  const q=id=>document.getElementById(id);
  async function fragment(path){
    const r=await fetch(admin(path),{credentials:"same-origin",cache:"no-cache"});
    if(!r.ok)throw Error("Fragment administrateur indisponible.");
    const t=document.createElement("template");t.innerHTML=(await r.text()).trim();
    return t.content.cloneNode(true);
  }
  async function init(){
    if(!await window.LCDP_GUARD_ADMIN.verifierAccesPageAdmin({path:"/ESPACE-ADMIN/C_MEMBRES/Origine.html"}))return;
    await Promise.all([
      fragment("/ESPACE-ADMIN/A_STRUCTURE/box-bandeau-nav-admin.html").then(f=>{
        const slot=q("lcdp-bandeau-slot");slot.replaceChildren(f);
        slot.querySelectorAll("[data-site-href]").forEach(e=>e.href=e.dataset.space==="admin"?admin(e.dataset.siteHref):publicUrl(e.dataset.siteHref));
        slot.querySelectorAll("[data-site-src]").forEach(e=>e.src=objet(String(e.dataset.siteSrc||"").replace(/^\/?OBJET\/?/,"/")));
      }),
      window.LCDP_MENU_GAUCHE_ADMIN.initialiser({slotId:"lcdp-menu-gauche-admin-slot",categorieActive:"membres"})
    ]);
    q("lcdp-main-admin").hidden=false;
    const slot=q("lcdp-origine-table-slot");
    slot.replaceChildren(await fragment("/ESPACE-ADMIN/A_STRUCTURE/table-lecture-admin.html"));
    await new Promise((resolve,reject)=>{
      const s=document.createElement("script");s.src=admin("/ESPACE-ADMIN/A_STRUCTURE/table-lecture-admin.js");s.onload=resolve;s.onerror=()=>reject(Error("Tableau administrateur indisponible."));document.body.append(s);
    });
    const endpoint=String(cfg.workerAdminDataUrl||cfg.WORKER_ADMIN_DATA_URL||window.ADMIN_CONFIG?.API_ADMIN_DATA||"").replace(/\/+$/,"");
    if(!endpoint)throw Error("Worker admin-data non configuré.");
    const ok=await window.LCDP_TABLE_LECTURE_ADMIN.initialiser({slotId:slot.id,endpoint,resource:"membres-origines",initialSortKey:"dateorigine",initialSortDirection:"desc"});
    if(!ok)throw Error("Chargement des origines non confirmé.");
  }
  init().catch(e=>{q("lcdp-main-admin").hidden=false;const s=q("lcdp-membres-page-statut");s.setAttribute("role","alert");s.textContent=String(e.message||"Origine indisponible.");});
})();