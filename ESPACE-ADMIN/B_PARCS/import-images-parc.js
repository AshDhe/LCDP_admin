(() => {
  "use strict";
  let ouvert=false;
  const slots=["card1.webp","01.jpg","02.jpg","03.jpg"];
  const position=n=>n==="autre"?"Autre — stockage uniquement":n==="card1.webp"?"0 — Photo principale (card1.webp)":slots.includes(n)?slots.indexOf(n)+" — "+n:n;
  const element=(tag,texte,classe)=>{const e=document.createElement(tag);if(texte)e.textContent=texte;if(classe)e.className=classe;return e;};
  async function chargerDialogue() {
    const url=window.LCDP_urlObjet;
    if(!window.LCDP_CSS_PROPRIETAIRES) await new Promise((ok,ko)=>{
      const script=document.createElement("script");script.src=url("/JSBASE/chargement-css-proprietaires.js");
      script.onload=ok;script.onerror=()=>{script.remove();ko(Error("Chargeur LCDP indisponible."));};document.head.append(script);
    });
    await window.LCDP_CSS_PROPRIETAIRES.chargerCssDialogueUneFois(url("/CSSBASE/lcdp-boite-dialogue.css"));
    const r=await fetch(url("/HTMLBASE/04-dialogue-champ.html"),{cache:"no-cache",signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error("Dialogue LCDP indisponible.");
    const t=document.createElement("template");t.innerHTML=await r.text();
    const d=t.content.querySelector("[data-lcdp-box-dialogue-champ]");
    if(!d)throw Error("Dialogue LCDP incomplet.");
    return d;
  }
  async function convertir(fichier,nom) {
    if(!fichier||fichier.size>25*1024*1024)throw Error("Image absente ou supérieure à 25 Mo.");
    const source=URL.createObjectURL(fichier);
    try {
      const image=new Image();image.src=source;await image.decode();
      const w=image.naturalWidth,h=image.naturalHeight;
      if(!w||!h||w*h>80000000)throw Error("Dimensions de l’image non prises en charge.");
      const canvas=document.createElement("canvas");canvas.width=1600;canvas.height=900;
      const ctx=canvas.getContext("2d");if(!ctx)throw Error("Conversion indisponible.");
      const facteur=Math.max(1600/w,900/h);
      ctx.fillStyle="#fff";ctx.fillRect(0,0,1600,900);
      ctx.drawImage(image,(1600-w*facteur)/2,(900-h*facteur)/2,w*facteur,h*facteur);
      const type=nom==="card1.webp"?"image/webp":"image/jpeg";
      const blob=await new Promise(ok=>canvas.toBlob(ok,type,0.88));
      if(!blob||blob.type!==type||blob.size>5*1024*1024)throw Error("Conversion au format de la fiche parc impossible.");
      return blob;
    }finally{URL.revokeObjectURL(source);}
  }
  async function ouvrir({parc,endpoint,actualiser,mode="ajouter"}) {
    if(ouvert)return;ouvert=true;
    const precedent=document.activeElement, key="lcdp_import_photo_"+parc.idparc;
    let dialogue,restauration=[],previewUrl="",ferme=false,busy=false,inventaireEnCours=false,inventaireConfirme=false,demarrage=false,numero=0,fichier=null,blob=null,pending="",images=[],dossier="",confirmation="";
    const gestion=mode==="modifier";
    const lireMemo=()=>{try{return sessionStorage.getItem(key)||"";}catch{return "";}};
    const memo=v=>{pending=v;try{if(v)sessionStorage.setItem(key,v);else sessionStorage.removeItem(key);}catch{}};
    const api=async(action,options={})=>{
      const u=new URL(endpoint+"/edition-parc/images");u.searchParams.set("idparc",parc.idparc);
      if(action){u.searchParams.set("action",action);u.searchParams.set("operation",pending);}
      for(const k of ["nom","sha","destination","destinationSha"])if(options[k])u.searchParams.set(k,options[k]);
      const r=await fetch(u,{method:action==="image"||!action?"GET":"POST",credentials:"include",cache:"no-store",headers:options.blob?{"Content-Type":options.blob.type}:undefined,body:options.blob||options.form,signal:AbortSignal.timeout(90000)});
      if(action==="image"&&r.ok)return r.blob();
      const d=await r.json().catch(()=>null);
      if(!r.ok||d?.success!==true){const e=Error(d?.message||"Service d’import indisponible (HTTP "+r.status+"). Vérifiez le worker parc admin.");e.status=r.status;throw e;}
      return d;
    };
    try {
      dialogue=await chargerDialogue();
      const q=sel=>dialogue.querySelector(sel);
      const form=q("[data-lcdp-dialogue-champ-form]"),contenu=q("[data-lcdp-dialogue-champ-content]"),titre=q("[data-lcdp-dialogue-champ-title]"),valider=q("[data-lcdp-dialogue-champ-submit]"),annuler=q("[data-lcdp-dialogue-champ-cancel]"),note=q("[data-lcdp-dialogue-champ-error]");
      titre.textContent=(gestion?"Modifier les images":"Ajouter une image")+" — "+parc.nom;
      const aide=element("p",gestion?"Choisissez une image, puis sa nouvelle position ou supprimez-la. Les légendes éditoriales restent associées à leur emplacement.":"Choisissez un fichier ou collez une capture d’écran (Ctrl+V / Cmd+V). Le cadrage 16:9 apparaît avant l’enregistrement.");
      const label=element("label","Emplacement dans la fiche parc");label.htmlFor="lcdp-import-parc-slot";
      const select=element("select",null,"lcdp-box-champ-formulaire__input");select.id=label.htmlFor;
      const input=element("input",null,"lcdp-box-champ-formulaire__input");input.type="file";input.accept="image/*";input.setAttribute("aria-label","Choisir une image");
      const preview=element("img",null,"lcdp-box-galerie__image");preview.alt="Aperçu de l’image convertie";preview.hidden=true;
      const aperçu=element("div");
      const statut=element("p",null,"lcdp-box-formulaire__note");statut.setAttribute("role","status");
      const choixImage=element("select",null,"lcdp-box-champ-formulaire__input");choixImage.id="lcdp-import-parc-image";
      const imageLabel=element("label","Image à modifier");imageLabel.htmlFor=choixImage.id;
      const supprimer=element("button","Supprimer cette image","lcdp-button--compact lcdp-button--neutre");supprimer.type="button";
      const statutInventaire=element("p",null,"lcdp-box-formulaire__note");statutInventaire.setAttribute("role","status");
      const reessayer=element("button","Réessayer la connexion GitHub","lcdp-button--compact lcdp-button--neutre");reessayer.type="button";reessayer.hidden=true;
      if(gestion)contenu.append(aide,imageLabel,choixImage,aperçu,label,select,supprimer,statutInventaire,reessayer,statut);else contenu.append(aide,label,select,input,aperçu,statutInventaire,reessayer,statut);
      valider.textContent="Enregistrer";annuler.textContent="Fermer";valider.disabled=true;select.disabled=true;input.disabled=true;
      const message=(t,erreur=false)=>{note.hidden=!erreur;note.textContent=erreur?t:"";statut.textContent=erreur?"":t;};
      const remplirPositions=(disponibles,initial=false)=>{
        const precedent=select.value;
        const options=disponibles.map(n=>{const o=element("option",position(n));o.value=n;return o;});
        const invitation=element("option","Choisir un emplacement");invitation.value="";
        select.replaceChildren(invitation,...options);
        if(precedent&&disponibles.includes(precedent))select.value=precedent;
        else if(initial)select.value=disponibles[0]||"";
        else select.value="";
        if(precedent&&select.value!==precedent){
          numero++;blob=null;
          message("Cet emplacement n’est plus disponible. Choisissez une autre position.",true);
        }
      };
      if(!gestion)remplirPositions([...slots,"autre"],true);
      const imageCourante=()=>images.find(i=>i.nom===choixImage.value);
      const destinationCourante=()=>images.find(i=>i.nom.toLowerCase()===select.value.toLowerCase());
      const controls=()=>{
        select.disabled=busy||!!pending||(gestion&&(!inventaireConfirme||!select.options.length));
        input.disabled=gestion||busy||!!pending;
        choixImage.disabled=busy||!!pending||!inventaireConfirme||!images.length;
        supprimer.disabled=busy||!!pending||!inventaireConfirme||!imageCourante();
        reessayer.hidden=inventaireConfirme||inventaireEnCours||!!pending;
        reessayer.disabled=busy||inventaireEnCours||!!pending;
        valider.disabled=busy||(!pending&&(!inventaireConfirme||(gestion?(!imageCourante()||!select.value):(!blob||!select.value))));
        valider.textContent=pending?"Reprendre":gestion?(destinationCourante()?"Échanger les positions":"Déplacer l’image"):"Enregistrer";
      };
      const revoquer=()=>{if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl="";preview.removeAttribute("src");preview.hidden=true;preview.remove();};
      const resetConfirmation=()=>{confirmation="";supprimer.textContent="Supprimer cette image";};
      const afficherSelection=()=>{
        resetConfirmation();revoquer();
        const i=imageCourante();
        if(!i){select.replaceChildren();controls();return;}
        const n=++numero;
        // La prévisualisation admin ne dépend pas du cache du site.
        void api("image",{nom:i.nom,sha:i.sha}).then(b=>{
          if(ferme||n!==numero||imageCourante()?.sha!==i.sha)return;
          if(!b.type.startsWith("image/")||!b.size)throw Error("Image non lisible.");
          previewUrl=URL.createObjectURL(b);preview.src=previewUrl;preview.alt="Aperçu de "+i.nom;preview.hidden=false;aperçu.append(preview);
        }).catch(e=>{if(!ferme&&n===numero)message(e.message,true);});
        const destinations=slots.filter(n=>n.toLowerCase()!==i.nom.toLowerCase());
        if(slots.includes(i.nom))destinations.push("autre");
        select.replaceChildren(...destinations.map(n=>{const occ=images.find(x=>x.nom.toLowerCase()===n);const o=element("option",position(n)+(occ?" — occupé (échange)":""));o.value=n;if(occ&&occ.nom!==n)o.disabled=true;return o;}));
        select.selectedIndex=-1;message("Choisissez une destination ou supprimez l’image.");controls();
      };
      const charger=async()=>{
        if(inventaireEnCours||ferme)return;
        inventaireEnCours=true;inventaireConfirme=false;controls();statutInventaire.textContent="Vérification des emplacements disponibles…";
        try{
          const d=await api(null);if(ferme)return;
          if(!Array.isArray(d.slots)||d.slots.some(n=>!slots.includes(n)))throw Error("Inventaire éditorial non reconnu.");
          if(!Array.isArray(d.images)||typeof d.dossier!=="string"||!d.dossier.startsWith("OBJET/IMAG/PARC/"))throw Error("Inventaire photographique non reconnu.");
          images=d.images;dossier=d.dossier;inventaireConfirme=true;
          if(gestion){
            images.sort((a,b)=>(slots.includes(a.nom)?slots.indexOf(a.nom):4)-(slots.includes(b.nom)?slots.indexOf(b.nom):4)||a.nom.localeCompare(b.nom,"fr",{numeric:true}));
            choixImage.replaceChildren(...images.map(i=>{const o=element("option",slots.includes(i.nom)?position(i.nom):"Autre — "+i.nom);o.value=i.nom;return o;}));
            afficherSelection();if(!images.length)message("Aucune image à modifier.");
          }else{
            remplirPositions([...d.slots,"autre"]);
          }
          statutInventaire.textContent=d.slots.length?"Dossier : "+d.dossier:"Les quatre positions sont occupées. Vous pouvez stocker une autre image.";
        }catch(e){if(!ferme)statutInventaire.textContent=e.message+" — L’enregistrement reste indisponible tant que l’inventaire n’est pas confirmé.";}
        finally{inventaireEnCours=false;if(!ferme)controls();}
      };
      const preparer=async(f)=>{
        if(busy||pending)return;
        fichier=f;blob=null;revoquer();const n=++numero;controls();message("Conversion de l’image…");
        try{
          const destination=select.value||"autre";
          const b=await convertir(f,destination);
          if(ferme||n!==numero)return;blob=b;previewUrl=URL.createObjectURL(b);preview.src=previewUrl;preview.hidden=false;aperçu.append(preview);
          message((select.value?position(select.value):"Choisissez un emplacement")+" — 1600 × 900 pixels");
        }catch(e){if(!ferme&&n===numero)message(e.message,true);}
        finally{if(!ferme&&n===numero)controls();}
      };
      // Comparer les fichiers réellement servis aux SHA Git des modifications fusionnées.
      // Aucun changement d’URL : une absence, un ancien fichier ou un problème CORS
      // ne remet jamais en cause la confirmation de la fusion dans GitHub.
      const verifierSite=async(d)=>{
        if(!Array.isArray(d.changements)||!d.changements.length||
           typeof d.dossier!=="string"||!d.dossier.startsWith("OBJET/IMAG/PARC/"))return "Disponibilité sur le site non vérifiée.";
        const resultats=await Promise.all(d.changements.map(async c=>{
          try{
            const chemin="/"+d.dossier.slice("OBJET/".length).split("/").map(encodeURIComponent).join("/")+"/"+encodeURIComponent(c.nom);
            const r=await fetch(window.LCDP_urlObjet(chemin),{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
            if(!c.apres)return r.status===404||r.status===410?null:c.nom+" : suppression non visible (HTTP "+r.status+")";
            if(!r.ok)return c.nom+" : HTTP "+r.status;
            const octets=new Uint8Array(await r.arrayBuffer());
            const prefixe=new TextEncoder().encode("blob "+octets.length+"\x00");
            const git=new Uint8Array(prefixe.length+octets.length);git.set(prefixe);git.set(octets,prefixe.length);
            const sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1",git)),b=>b.toString(16).padStart(2,"0")).join("");
            return sha===c.apres?null:c.nom+" : contenu différent de GitHub";
          }catch{return c.nom+" : accès au site non vérifiable";}
        }));
        const erreurs=resultats.filter(Boolean);
        return erreurs.length?"Disponibilité sur le site non confirmée — "+erreurs.join("; ")+". Ne rechargez pas l’image.":"Disponibilité sur le site vérifiée.";
      };
      const suivre=async()=>{
        const fin=Date.now()+180000;let echecs=0,dernierMessage="";
        while(!ferme&&Date.now()<fin) {
          let d;
          try{d=await api("suivre");echecs=0;}
          catch(e){
            if(ferme)return;
            if((e.status&&e.status<500)||++echecs>3)throw e;
            message("Connexion interrompue ; reprise automatique de la vérification ("+echecs+"/3)…");
            await new Promise(ok=>setTimeout(ok,3500));continue;
          }
          if(ferme)return;
          if(d.etat==="publiee"){
            memo("");blob=null;fichier=null;input.value="";revoquer();
            // La fiche reçoit immédiatement l’inventaire vérifié de main,
            // quelle que soit la disponibilité du fichier sur le site.
            if(!ferme&&actualiser)actualiser(d);
            await charger();if(ferme)return;
            message("Modification enregistrée et vérifiée dans GitHub. Vérification du site…");
            const site=await verifierSite(d);
            if(!ferme)message("Modification enregistrée et vérifiée dans GitHub. "+site);
            return;
          }
          if(d.etat==="refusee"||d.etat==="absente"){
            memo("");blob=null;fichier=null;revoquer();await charger();
            message(d.message||"Opération absente ; sélectionnez de nouveau l’image.",true);return;
          }
          if(d.etat!=="attente")throw Error("État de publication non reconnu.");
          dernierMessage=d.message||"Contrôles GitHub et fusion en cours.";
          if(d.blocage){message(dernierMessage,true);return;}
          message(dernierMessage);
          await new Promise(ok=>setTimeout(ok,3500));
        }
        if(!ferme)message((dernierMessage||"Publication non encore confirmée.")+" Cliquez sur Reprendre pour poursuivre le contrôle sans renvoyer l’image.");
      };
      reessayer.addEventListener("click",()=>void charger());
      input.addEventListener("change",()=>{const f=input.files?.[0];if(f)void preparer(f);});
      choixImage.addEventListener("change",afficherSelection);
      select.addEventListener("change",()=>{if(gestion){resetConfirmation();const cible=destinationCourante();message(cible?(slots.includes(imageCourante()?.nom)?"Les deux images échangent leurs positions.":"L’image actuellement en position sélectionnée passe dans Autre."):"La photographie change de position.");controls();}else if(fichier)void preparer(fichier);});
      dialogue.addEventListener("paste",e=>{
        if(input.disabled)return;
        const f=[...(e.clipboardData?.items||[])].find(i=>i.kind==="file"&&i.type.startsWith("image/"))?.getAsFile();
        if(f){e.preventDefault();input.value="";void preparer(f);}
      });
      const enregistrer=async(action)=>{
        if(busy||(!pending&&(!inventaireConfirme||(gestion?(!imageCourante()||action!=="supprimer"&&!select.value):(!blob||!select.value)))))return;
        busy=true;controls();message("Enregistrement dans GitHub…");
        try{
          if(!pending){
            let options={nom:select.value,blob};
            demarrage=true;annuler.disabled=true;
            try{
              if(gestion){
                const i=imageCourante();options={nom:i.nom,sha:i.sha};
                if(action==="deplacer"){
                  const cible=destinationCourante(),destination=select.value;
                  const source=await api("image",{nom:i.nom,sha:i.sha});
                  const form=new FormData();form.append("image",await convertir(source,destination),"image");
                  if(cible){const autre=await api("image",{nom:cible.nom,sha:cible.sha});form.append("deplacee",await convertir(autre,slots.includes(i.nom)?i.nom:"autre"),"deplacee");}
                  options={...options,destination,destinationSha:cible?.sha,form};
                }
              }
              memo(crypto.randomUUID());await api(action,options);
            }finally{demarrage=false;annuler.disabled=false;}
          }
          await suivre();
        }catch(err){if(!ferme)message(err.message+(pending?" — utilisez Reprendre pour vérifier l’opération.":""),true);}
        finally{busy=false;resetConfirmation();controls();}
      };
      supprimer.addEventListener("click",()=>{
        const i=imageCourante();if(!i||busy||pending)return;
        if(confirmation!==i.nom){confirmation=i.nom;supprimer.textContent="Confirmer la suppression";message("Confirmez la suppression de "+i.nom+". Cette image disparaît du répertoire courant.");return;}
        void enregistrer("supprimer");
      });
      form.addEventListener("submit",e=>{e.preventDefault();void enregistrer(gestion?"deplacer":"ajouter");});
      const attendreFermeture=new Promise(resolve=>{
        const close=()=>{if(demarrage)return;ferme=true;numero++;resolve();};
        annuler.addEventListener("click",close);
        dialogue.addEventListener("keydown",e=>{
          if(e.key==="Escape"){e.preventDefault();close();return;}
          if(e.key!=="Tab")return;
          const c=[...dialogue.querySelectorAll("button:not([disabled]):not([hidden]),input:not([disabled]),select:not([disabled])")];
          if(e.shiftKey&&document.activeElement===c[0]){e.preventDefault();c.at(-1)?.focus();}
          else if(!e.shiftKey&&document.activeElement===c.at(-1)){e.preventDefault();c[0]?.focus();}
        });
      });
      restauration=[...document.body.children].filter(e=>!["SCRIPT","STYLE","LINK"].includes(e.tagName)).map(e=>[e,e.inert]);
      restauration.forEach(([e])=>e.inert=true);
      document.body.append(dialogue);
      memo(lireMemo());
      if(pending){message("Reprise de la publication existante, sans renvoyer l’image…");controls();void enregistrer(gestion?"deplacer":"ajouter");}
      else void charger();
      (gestion||pending?annuler:input).focus();
      await attendreFermeture;
    }catch(e){console.error("Import parc :",e);await window.LCDP_DIALOGUES_ADMIN?.informer(e.message,{type:"erreur"});}
    finally{
      ferme=true;if(previewUrl)URL.revokeObjectURL(previewUrl);
      dialogue?.remove();restauration.forEach(([e,v])=>e.inert=v);
      if(precedent?.isConnected)precedent.focus({preventScroll:true});ouvert=false;
    }
  }
  window.LCDP_IMPORT_IMAGES_PARC=Object.freeze({ouvrir});
})();
