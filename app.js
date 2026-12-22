const API_BASE = "https://genshin-impact.up.railway.app";
const STORAGE_KEY = "genshin-artefacts-wishlist-v1";
const PLAN_STORAGE_KEY = "genshin-artefacts-days-v1";
const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const EN_DAYS = { Monday:"Lundi", Tuesday:"Mardi", Wednesday:"Mercredi", Thursday:"Jeudi", Friday:"Vendredi", Saturday:"Samedi", Sunday:"Dimanche", monday:"Lundi", tuesday:"Mardi", wednesday:"Mercredi", thursday:"Jeudi", friday:"Vendredi", saturday:"Samedi", sunday:"Dimanche" };
const state = { artifacts: [], materials: [], weaponMaterials: [], bosses: [], wishlist: new Set(), farmDays: {}, view: "catalogue", category: "artifacts", selected: null };
const el = id => document.getElementById(id);
const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const normalize = (value = "") => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function loadWishlist() {
  try { state.wishlist = new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]").map(String)); } catch { state.wishlist = new Set(); }
  try {
    const saved = JSON.parse(localStorage.getItem(PLAN_STORAGE_KEY) || "{}");
    state.farmDays = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    Object.keys(state.farmDays).forEach(k => state.farmDays[k] = Array.isArray(state.farmDays[k]) ? [...new Set(state.farmDays[k].filter(d => DAYS.includes(d)))] : []);
  } catch { state.farmDays = {}; }
}
function saveWishlist() { localStorage.setItem(STORAGE_KEY, JSON.stringify([...state.wishlist])); updateCounts(); }
function saveFarmDays() { localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(state.farmDays)); }

function exportPlannerBackup() {
  const backup = { format: "genshin-artefacts-planner", version: 1, exportedAt: new Date().toISOString(), wishlist: [...state.wishlist], farmDays: state.farmDays };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "genshin-artefacts-planning-" + new Date().toISOString().slice(0, 10) + ".json";
  document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  el("backupStatus").textContent = "Sauvegarde téléchargée. Tu peux la transférer sur ton autre ordinateur."; 
}

function validatePlannerBackup(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Le fichier ne contient pas une sauvegarde valide.");
  if (data.format !== "genshin-artefacts-planner" || data.version !== 1) throw new Error("Format ou version de sauvegarde inconnus.");
  if (!Array.isArray(data.wishlist) || !data.wishlist.every(key => typeof key === "string")) throw new Error("La liste des éléments est invalide.");
  if (!data.farmDays || typeof data.farmDays !== "object" || Array.isArray(data.farmDays)) throw new Error("Les jours de farm sont invalides.");
  for (const [key, days] of Object.entries(data.farmDays)) {
    if (!key || !Array.isArray(days) || !days.every(day => typeof day === "string" && DAYS.includes(day))) throw new Error("La sauvegarde contient une sélection de jours invalide.");
  }
  return { wishlist: [...new Set(data.wishlist)], farmDays: data.farmDays };
}

async function importPlannerBackup(file) {
  try {
    const backup = validatePlannerBackup(JSON.parse(await file.text()));
    if (!confirm("Importer cette sauvegarde remplacera ta liste et ton planning actuels sur cet ordinateur. Continuer ?")) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(backup.wishlist));
    localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(backup.farmDays));
    state.wishlist = new Set(backup.wishlist); state.farmDays = backup.farmDays;
    updateCounts(); renderCatalog(); renderPlanner();
    el("backupStatus").textContent = "Sauvegarde importée avec succès.";
  } catch (error) { el("backupStatus").textContent = "Importation impossible : " + (error.message || "fichier illisible"); }
  finally { el("importPlannerFile").value = ""; }
}
function updateCounts() {
  const count = state.wishlist.size;
  el("wishlistCount").textContent = count; el("wishlistCount2").textContent = count;
  el("plannerSummary").textContent = count ? `${count} élément${count > 1 ? "s" : ""} dans ta liste.` : "Aucun élément dans ta liste.";
}
function getName(x) { return x.name || x.Name || x.title || x.key || "Élément"; }
function getKey(x) { const raw=String(x.key || x.slug || x.id || getName(x)); return x.kind === "material" ? `material:${raw}` : x.kind === "weaponMaterial" ? `weapon-material:${raw}` : raw; }
function getRarity(x) {
  const v = x.rarity ?? x.Rarity ?? x.maxRarity ?? 5;
  if (Array.isArray(v)) return Math.max(...v.map(Number).filter(Number.isFinite), 1);
  if (typeof v === "string" && v.includes(",")) return Math.max(...v.split(",").map(Number).filter(Number.isFinite), 1);
  return Number(v) || 1;
}
function getImage(x) { return x.img || x.image || x.icon || x.Icon || x.iconUrl || x.images?.flower || x.pieces?.flower?.img || ""; }
function getDomain(x) { return x.domain || x.Domain || x.source || x.obtain || x.obtainable || "Domaine d’artéfacts"; }
function normalizeDays(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map(v => EN_DAYS[v] || EN_DAYS[String(v).toLowerCase()] || v).filter(v => DAYS.includes(v)))];
}
function getAvailability(x) { return x.kind === "material" || x.kind === "weaponMaterial" ? (x.farmingDays || []) : normalizeDays(x.farmingDays || x.farming_days || x.days || x.availability || []); }
function getPieces(item) {
  const p = item.pieces || item.Pieces || {};
  return [["flower","Fleur"],["plume","Plume"],["sands","Sablier"],["goblet","Coupe"],["circlet","Couronne"]].map(([k,label]) => {
    const piece = p[k] || p[label.toLowerCase()] || {};
    return { label, name: piece.name || piece.Name || "", img: piece.img || piece.image || "", description: piece.description || piece.Description || "" };
  }).filter(p => p.name || p.img || p.description);
}

/* Localisation des domaines d'artéfacts */
const DOMAIN_INFO = [
  {names:["Midsummer Courtyard"],region:"Mondstadt",area:"Falaises Starsnatch",image:"",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Peak of Vindagnyr"],region:"Mondstadt",area:"Dosdragon",image:"",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Ridge Watch"],region:"Liyue",area:"Porte de Pierre",image:"https://img.gamewith.net/img/b3698d197329c2e55c1aa535b0c4beae.jpg",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Valley of Remembrance"],region:"Mondstadt",area:"Vignoble de l'Aube",image:"https://img.gamewith.net/img/5a64fca546783317536a96e0b73592b4.jpg",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Clear Pool and Mountain Cavern"],region:"Liyue",area:"Mont Aocang",image:"https://img.gamewith.net/img/b29ea616d9f890c1f028f08f74e4cd23.jpg",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Domain of Guyun"],region:"Liyue",area:"Forêt de pierres de Guyun",image:"https://img.gamewith.net/img/3666c676326833c032671321faf8a752.jpg",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Hidden Palace of Zhou Formula"],region:"Liyue",area:"Colline Wuwang",image:"https://img.gamewith.net/img/59bf860f7b9a4c5dfa6d819a4ba129be.jpg",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["The Lost Valley"],region:"Liyue",area:"Gouffre",image:"https://img.gamewith.net/img/7540f04434c4450b68356f25fc608648.jpg",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Momiji-Dyed Court"],region:"Inazuma",area:"Île Yashiori",image:"https://img.gamewith.net/img/27e857661fe27f7bbdf1f88bea05d6b4.jpg",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Slumbering Court"],region:"Inazuma",area:"Île Seirai",image:"https://img.gamewith.net/img/d2748b8bce3ac6da0fddf96d04cd4e47.jpg",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["City of Gold"],region:"Sumeru",area:"Désert de Sumeru",image:"https://img.gamewith.net/img/c5f8e060022fdc30050ec109b9c2acfd.jpg",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Molten Iron Fortress"],region:"Sumeru",area:"Gavireh Lajavard",image:"https://img.gamewith.net/img/f8b13e7c4a871a2bbbb6ab70ce6bb24f.jpg",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Spire of Solitary Enlightenment"],region:"Sumeru",area:"Colline Gandha",image:"https://img.gamewith.net/img/2c79ddbb90b6a2ae9fc1d7628f8fde03.jpg",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Denouement of Sin"],region:"Fontaine",area:"Région de Beryl",image:"https://img.gamewith.net/img/e10fac31e2bae644fb6fbc6d3de3ed83.jpg",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Faded Theater"],region:"Fontaine",area:"Pétrichor",image:"https://img.gamewith.net/img/7b7d843308aca574e54baea8081be1c9.png",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Waterfall Wen"],region:"Fontaine",area:"Versant Est du Mont Automnéqui",image:"https://img.gamewith.net/img/316ba51c4733ec3cf757e46fac396896.png",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Sanctum of Rainbow Spirits"],region:"Natlan",area:"Eaux d'Ameyalco",image:"https://img.gamewith.net/img/962b95b50cd3ccf215240dd5201336da.png",map:"https://gamewith.net/genshin-impact/article/show/22392"},
  {names:["Moonchild's Treasures"],region:"Nod-Krai",area:"Pic Ashveil",image:"",map:"https://gamewith.net/genshin-impact/article/show/22392"}
];
const SET_DOMAIN = {
 "thundering fury":"Midsummer Courtyard","thundersoother":"Midsummer Courtyard","blizzard strayer":"Peak of Vindagnyr","heart of depth":"Peak of Vindagnyr",
 "tenacity of the millelith":"Ridge Watch","pale flame":"Ridge Watch","viridescent venerer":"Valley of Remembrance","maiden beloved":"Valley of Remembrance",
 "bloodstained chivalry":"Clear Pool and Mountain Cavern","noblesse oblige":"Clear Pool and Mountain Cavern","archaic petra":"Domain of Guyun","retracing bolide":"Domain of Guyun",
 "lavawalker":"Hidden Palace of Zhou Formula","crimson witch of flames":"Hidden Palace of Zhou Formula","vermillion hereafter":"The Lost Valley","echoes of an offering":"The Lost Valley",
 "shimenawa's reminiscence":"Momiji-Dyed Court","emblem of severed fate":"Momiji-Dyed Court","ocean-hued clam":"Slumbering Court","husk of opulent dreams":"Slumbering Court",
 "desert pavilion chronicle":"City of Gold","flower of paradise lost":"City of Gold","vourukasha's glow":"Molten Iron Fortress","nymph's dream":"Molten Iron Fortress",
 "deepwood memories":"Spire of Solitary Enlightenment","gilded dreams":"Spire of Solitary Enlightenment","golden troupe":"Denouement of Sin","marechaussee hunter":"Denouement of Sin",
 "fragment of harmonic whimsy":"Faded Theater","unfinished reverie":"Faded Theater","nighttime whispers in the echoing woods":"Waterfall Wen","song of days past":"Waterfall Wen",
 "obsidian codex":"Sanctum of Rainbow Spirits","scroll of the hero of cinder city":"Sanctum of Rainbow Spirits"
};
function getDomainInfo(item) {
 const raw=normalize(getDomain(item)); let found=DOMAIN_INFO.find(d=>d.names.some(n=>raw.includes(normalize(n))));
 if(!found){const n=normalize(getName(item));const domain=Object.entries(SET_DOMAIN).find(([set])=>n.includes(set))?.[1];found=DOMAIN_INFO.find(d=>domain&&d.names.includes(domain));}
 return found||null;
}
function renderDomainLocation(item) {
 const info=getDomainInfo(item);
 if(!info) return `<section class="domain-location"><h3>Où farmer ce set ?</h3><p>Le domaine et sa région ne sont pas encore renseignés pour cet artéfact.</p><p class="domain-source">Source : ${escapeHtml(getDomain(item))}</p></section>`;
 const image=info.image?`<img class="domain-map-image" src="${escapeHtml(info.image)}" alt="Carte de localisation du domaine ${escapeHtml(info.names[0])}" loading="lazy" onerror="this.remove()">`:`<div class="domain-map-placeholder">Image de carte à compléter</div>`;
 return `<section class="domain-location"><h3>Où farmer ce set ?</h3><div class="domain-location-meta"><span><small>DOMAINE</small><strong>${escapeHtml(info.names[0])}</strong></span><span><small>RÉGION</small><strong>${escapeHtml(info.region)}</strong></span><span><small>SECTEUR</small><strong>${escapeHtml(info.area)}</strong></span></div><div class="domain-map-frame">${image}</div><a class="domain-map-link" href="${escapeHtml(info.map)}" target="_blank" rel="noopener noreferrer">Ouvrir la carte de localisation</a></section>`;
}

async function fetchJson(url) { const r=await fetch(url,{headers:{Accept:"application/json"}}); if(!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }
function unwrapList(payload, keys=[]) { if(Array.isArray(payload)) return payload; for(const k of keys) if(Array.isArray(payload?.[k])) return payload[k]; return []; }
async function loadArtifacts() {
 try {
  const payload=await fetchJson(`${API_BASE}/artifacts?details=true&sort=name`);
  const list=unwrapList(payload,["artifacts","data","results"]);
  if(!list.length) throw new Error("Catalogue vide");
  state.artifacts=list.map((x,i)=>({...x,kind:"artifact",key:String(x.key||x.slug||x.id||x.name||`artifact-${i}`),name:getName(x)}));
  el("artifactStatus").textContent=`${state.artifacts.length} artéfacts chargés.`;
 } catch(e) { state.artifacts=[]; el("artifactStatus").textContent="Impossible de charger les artéfacts depuis l'API. Vérifie ta connexion ou réessaie plus tard."; }
 renderCatalog(); renderPlanner();
}
/* Matériaux d'aptitude : chargés depuis materiaux.json */
async function loadMaterials() {
  try {
    const response = await fetch("./materiaux.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("Le JSON doit contenir une liste de matériaux.");
    state.materials = data.map(item => ({
      ...item,
      kind: "material",
      key: item.id,
      img: item.image ? `./${item.image}` : "",
      farmingDays: Array.isArray(item.days) ? item.days : []
    }));
    el("materialStatus").textContent = `${state.materials.length} matériaux d'aptitude chargés depuis materiaux.json.`;
  } catch (error) {
    state.materials = [];
    el("materialStatus").textContent = "Impossible de charger materiaux.json. Vérifie que le fichier est dans le même dossier que index.html et app.js.";
    console.error("Erreur de chargement de materiaux.json :", error);
  }
  if (state.category === "materials") renderCatalog();
  renderPlanner();
}
async function loadWeaponMaterials() {
  try {
    const response = await fetch("./materiaux_ascension_armes.json", { cache: "no-cache" });
    if (!response.ok) throw new Error("JSON introuvable");
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("Format JSON invalide");
    state.weaponMaterials = data.map(item => ({ ...item, kind: "weaponMaterial", key: item.id, img: item.image ? "./" + item.image : "", farmingDays: normalizeDays(item.days || []) }));
    el("weaponMaterialStatus").textContent = state.weaponMaterials.length + " matériaux d’élévation chargés.";
  } catch (error) {
    state.weaponMaterials = [];
    el("weaponMaterialStatus").textContent = "Impossible de charger materiaux_ascension_armes.json.";
    console.error(error);
  }
  if (state.category === "weaponMaterials") renderCatalog();
  renderPlanner();
}
function currentItems() { return state.category==="artifacts"?state.artifacts:state.category==="materials"?state.materials:state.category==="weaponMaterials"?state.weaponMaterials:state.bosses; }
async function loadBosses() {
  try {
    const data = await fetchJson("./boss_hebdomadaires.json");
    if (!Array.isArray(data)) throw new Error("Le JSON doit contenir une liste de boss.");
    state.bosses = data;
    el("bossStatus").textContent = `${data.length} boss hebdomadaires chargés.`;
  } catch (error) {
    state.bosses = [];
    el("bossStatus").textContent = "Impossible de charger boss_hebdomadaires.json.";
    console.error("Erreur de chargement des boss :", error);
  }
  if (state.category === "bosses") renderCatalog();
  renderPlanner();
}
function getDropKey(drop) { return `boss-drop:${drop.id}`; }
function findDrop(key) {
  for (const boss of state.bosses) {
    const drop = (boss.drops || []).find(item => getDropKey(item) === key);
    if (drop) return { boss, drop };
  }
  return null;
}
function filteredItems() {
 const q=normalize(el("searchInput").value.trim()), rarity=el("rarityFilter").value;
 return currentItems().filter(x => state.category === "bosses"
   ? (!q || normalize(`${x.name} ${x.location} ${(x.drops||[]).map(d=>d.name).join(" ")}`).includes(q))
   : (!q||normalize(`${x.name} ${getDomain(x)} ${x.region||""}`).includes(q))&&(rarity==="all"||getRarity(x)===Number(rarity)));
}
function imageMarkup(src,name,cls="") { return src?`<img class="${cls}" src="${escapeHtml(src)}" alt="${escapeHtml(name)}" loading="lazy" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span class="fallback" hidden>✦</span>`:`<div class="fallback ${cls}" aria-label="${escapeHtml(name)}">✦</div>`; }
function renderCatalog() {
 const items=filteredItems();
 el("setCount").textContent = currentItems().length || "—";
 const statLabel = document.querySelector(".stat-card small");
 if (statLabel) statLabel.textContent = state.category === "artifacts" ? "artéfacts chargés" : state.category === "materials" ? "livres chargés" : state.category === "weaponMaterials" ? "matériaux chargés" : "boss chargés";
 if (state.category === "bosses") {
   el("artifactGrid").innerHTML = items.map(boss => `<button class="artifact-card boss-card" data-open-boss="${escapeHtml(boss.id)}" aria-label="Afficher ${escapeHtml(boss.name)}"><div class="artifact-art">${imageMarkup(boss.image,boss.name)}</div><div class="card-copy"><h3>${escapeHtml(boss.name)}</h3><p class="card-domain">${escapeHtml(boss.location)}</p><p class="boss-reward-count">${(boss.drops||[]).length} récompenses possibles</p></div></button>`).join("");
   el("emptyState").classList.toggle("hidden",items.length>0);
   return;
 }
 el("artifactGrid").innerHTML=items.map(item=>{const key=getKey(item),wished=state.wishlist.has(key),rarity=getRarity(item),availability=getAvailability(item);
 return `<button class="artifact-card" data-open="${escapeHtml(key)}" aria-label="Afficher ${escapeHtml(item.name)}"><span class="wish-mark">${wished?"♥":"♡"}</span><div class="artifact-art">${imageMarkup(getImage(item),item.name)}</div><div class="card-copy"><h3>${escapeHtml(item.name)}</h3><div class="rarity">${"★".repeat(Math.min(5,rarity))}</div><p class="card-domain">${state.category==="artifacts"?escapeHtml(getDomain(item)):availability.length?`Disponible : ${availability.join(" · ")}`:state.category==="materials"?"Philosophies d’aptitude":"Jours de farm à renseigner"}</p></div></button>`;
 }).join("");
 el("emptyState").classList.toggle("hidden",items.length>0);
}
function getBossDayKey(boss) { return `boss-day:${boss.id}`; }
function getWishedBossGroups(wishedDrops) {
 const groups = new Map();
 wishedDrops.forEach(({boss,drop}) => {
   if (!groups.has(boss.id)) groups.set(boss.id, { boss, drops: [] });
   groups.get(boss.id).drops.push(drop);
 });
 return [...groups.values()];
}
function renderPlanner() {
 const wished = [...state.wishlist].map(key => [...state.artifacts,...state.materials,...state.weaponMaterials].find(x=>getKey(x)===key)).filter(Boolean);
 const wishedDrops = [...state.wishlist].map(key => findDrop(key)).filter(Boolean);
 const bossGroups = getWishedBossGroups(wishedDrops);
 const total = wished.length + wishedDrops.length;
 el("plannerEmpty").classList.toggle("hidden", total>0);
 el("planner").classList.toggle("hidden", !total);
 if (!total) { el("planner").innerHTML=""; updateCounts(); return; }
 const choices = wished.length ? `<section class="planner-choices"><h2>Choisis tes jours de farm</h2><p>Tu peux sélectionner plusieurs jours pour chaque artéfact ou matériau. Les jours disponibles pour les livres d'aptitude sont rappelés sous leur nom.</p><div class="planner-choice-list">${wished.map(item=>{const key=getKey(item),selected=state.farmDays[key]||[],avail=getAvailability(item);return `<article class="planner-choice"><div class="planner-choice-info">${imageMarkup(getImage(item),item.name)}<div><strong>${escapeHtml(item.name)}</strong><p class="card-domain">${(item.kind==="material"||item.kind==="weaponMaterial")?(avail.length?`Disponible : ${avail.join(", ")}`:"Disponibilité à renseigner dans le JSON") : "Artéfact · domaine accessible tous les jours"}</p></div></div><div class="day-selector">${DAYS.map(day=>{const on=selected.includes(day);const allowed=(item.kind!=="material" && item.kind!=="weaponMaterial") || avail.includes(day);return `<button type="button" class="day-toggle ${on?"selected":""}" data-day-toggle="${escapeHtml(key)}" data-day="${day}" aria-pressed="${on}" ${allowed?"":"disabled"} title="${allowed?`Disponible le ${day}`:`Jour non disponible ou non renseigné : ${day}`}">${day}</button>`;}).join("")}</div></article>`;}).join("")}</div></section>` : "";
 const bossChoices = bossGroups.length ? `<section class="planner-choices boss-planner-choices"><h2>Planifier mes boss hebdomadaires</h2><p>Choisis un seul jour par boss. Toutes les récompenses de ce boss seront regroupées ce jour-là.</p><div class="planner-choice-list">${bossGroups.map(({boss,drops})=>{const key=getBossDayKey(boss),selected=(state.farmDays[key]||[])[0]||"";return `<article class="planner-choice"><div class="planner-choice-info">${imageMarkup(boss.image,boss.name)}<div><strong>${escapeHtml(boss.name)}</strong><p class="card-domain">${drops.length} récompense${drops.length>1?"s":""} dans ta liste · ${escapeHtml(boss.location)}</p></div></div><div class="boss-day-selector">${DAYS.map(day=>`<button type="button" class="day-toggle ${selected===day?"selected":""}" data-boss-day="${escapeHtml(key)}" data-day="${day}" aria-pressed="${selected===day}">${day}</button>`).join("")}</div></article>`;}).join("")}</div></section>` : "";
 const week = (wished.length || bossGroups.length) ? `<section class="planner-week"><h2>Mon planning de farm</h2><div class="planner-week-grid">${DAYS.map(day=>{const dayItems=wished.filter(x=>(state.farmDays[getKey(x)]||[]).includes(day));const dayBosses=bossGroups.filter(({boss})=>(state.farmDays[getBossDayKey(boss)]||[]).includes(day));return `<section class="day-column"><h3>${day}</h3><div class="day-items">${dayItems.map(item=>`<article class="planner-item"><button class="remove-item" data-remove="${escapeHtml(getKey(item))}" aria-label="Retirer ${escapeHtml(item.name)}">×</button>${imageMarkup(getImage(item),item.name)}<strong>${escapeHtml(item.name)}</strong></article>`).join("")}${dayBosses.map(({boss,drops})=>`<article class="planner-item planner-boss-item"><strong class="planner-boss-name">${escapeHtml(boss.name)}</strong><div class="planner-boss-rewards">${drops.map(drop=>`<div class="planner-boss-reward">${imageMarkup(drop.image,drop.name)}<span>${escapeHtml(drop.name)}</span><button class="remove-item" data-remove="${escapeHtml(getDropKey(drop))}" aria-label="Retirer ${escapeHtml(drop.name)}">×</button></div>`).join("")}</div></article>`).join("")}${!dayItems.length&&!dayBosses.length?`<p class="no-farm">Rien de prévu</p>`:""}</div></section>`;}).join("")}</div></section>` : "";
 el("planner").innerHTML=choices+bossChoices+week; updateCounts();
}
function openBossDetails(id) {
 const boss=state.bosses.find(x=>x.id===id); if(!boss)return;
 const drops=(boss.drops||[]).map(drop=>{const key=getDropKey(drop),wished=state.wishlist.has(key);return `<article class="boss-drop-detail">${imageMarkup(drop.image,drop.name)}<div class="boss-drop-copy"><strong>${escapeHtml(drop.name)}</strong><p>${escapeHtml(drop.probability||"Récompense possible")}</p></div><button class="button ${wished?"button-quiet":""}" data-toggle-drop="${escapeHtml(key)}">${wished?"♥ Dans ma liste":"♡ Ajouter"}</button></article>`;}).join("");
 el("detailContent").innerHTML=`<div class="detail-head">${imageMarkup(boss.image,boss.name,"detail-image")}<div><p class="eyebrow">BOSS HEBDOMADAIRE</p><h2 id="detailTitle">${escapeHtml(boss.name)}</h2><p class="detail-domain">${escapeHtml(boss.location)}</p></div></div><section class="bonus-block"><h3>Récompenses possibles</h3><p>Ajoute ou retire chaque récompense indépendamment.</p><div class="boss-drop-details">${drops}</div></section>`;
 el("detailDialog").showModal();
}
function openDetails(key) {
 if (key.startsWith("boss:")) { openBossDetails(key.slice(5)); return; }
 const item=[...state.artifacts,...state.materials,...state.weaponMaterials].find(x=>getKey(x)===key);if(!item)return;
 const wished=state.wishlist.has(key), rarity=getRarity(item), material=item.kind==="material", weaponMaterial=item.kind==="weaponMaterial", avail=getAvailability(item);
 const bonus2=item.bonus?.["2pc"]||item["2pc"]||"",bonus4=item.bonus?.["4pc"]||item["4pc"]||"";
 let extra="";
 if(material || weaponMaterial) extra=`<div class="bonus-block"><h3>Disponibilité</h3><p>${avail.length?`Ce matériau se récupère le : <strong>${avail.join(", ")}</strong>.`:"Les jours de disponibilité sont à renseigner dans le fichier JSON."}</p></div><div class="bonus-block"><h3>Rareté</h3><p>${"★".repeat(Math.min(5,rarity))} · ${rarity}★ (rareté maximale des livres d’aptitude)</p></div>`;
 else extra=`<div class="bonus-block"><h3>Bonus 2 pièces</h3><p>${escapeHtml(bonus2||"Bonus non disponible dans la source de données.")}</p></div><div class="bonus-block"><h3>Bonus 4 pièces</h3><p>${escapeHtml(bonus4||"Bonus non disponible dans la source de données.")}</p></div>${renderDomainLocation(item)}${getPieces(item).length?`<div class="bonus-block"><h3>Pièces du set</h3><div class="piece-grid">${getPieces(item).map(p=>`<div class="piece">${p.img?`<img src="${escapeHtml(p.img)}" alt="" loading="lazy">`:""}<strong>${escapeHtml(p.name||p.label)}</strong><p>${escapeHtml(p.description)}</p></div>`).join("")}</div></div>`:""}`;
 el("detailContent").innerHTML=`<div class="detail-head">${imageMarkup(getImage(item),item.name,"detail-image")}<div><p class="eyebrow">${material?"MATÉRIAU D’APTITUDE":weaponMaterial?"MATÉRIAU D’ÉLÉVATION":"SET D’ARTÉFACTS"} · ${rarity}★</p><h2 id="detailTitle">${escapeHtml(item.name)}</h2><p class="detail-domain">${material?"Philosophie d’aptitude · palier maximal":weaponMaterial?"Matériau d’élévation d’arme":escapeHtml(getDomain(item))}</p></div></div>${extra}<button class="button detail-action" id="toggleWishlist">${wished?"♥ Retirer de ma liste":"♡ Ajouter à ma liste de farm"}</button>`;
 el("detailDialog").showModal();el("toggleWishlist").addEventListener("click",()=>{if(state.wishlist.has(key)){state.wishlist.delete(key);delete state.farmDays[key];}else{state.wishlist.add(key);if((material||weaponMaterial)&&avail.length)state.farmDays[key]=[...avail];}saveWishlist();saveFarmDays();renderCatalog();renderPlanner();el("detailDialog").close();});
}
function setView(view){state.view=view;el("catalogueView").classList.toggle("hidden",view!=="catalogue");el("planifView").classList.toggle("hidden",view!=="planif");document.querySelectorAll(".tab").forEach(t=>{const active=t.dataset.view===view;t.classList.toggle("active",active);if(active)t.setAttribute("aria-current","page");else t.removeAttribute("aria-current");});if(view==="planif")renderPlanner();}
function setCategory(category){
 state.category=category;
 document.querySelectorAll(".category-tab").forEach(t=>t.classList.toggle("active",t.dataset.category===category));
 el("rarityFilter").value="all";el("searchInput").value="";
 el("catalogueHeading").textContent=category==="artifacts"?"Trouve ton prochain set":category==="materials"?"Trouve tes livres d’aptitude":category==="weaponMaterials"?"Trouve tes matériaux d’élévation d’armes":"Boss hebdomadaires";
 el("catalogueDescription").textContent=category==="artifacts"?"Recherche un artéfact, consulte ses bonus et ajoute-le à ta liste de farm.":category==="materials"?"Retrouve uniquement les Philosophies, le palier maximal des livres d’aptitude.":category==="weaponMaterials"?"Ajoute les matériaux d’élévation d’armes à ta liste et organise leurs jours de farm.":"Consulte les boss, leurs lieux et ajoute chaque récompense séparément à ta liste.";
 el("rarityFilter").classList.toggle("hidden",category==="bosses");
 el("rarityFilter").innerHTML=category==="artifacts"?'<option value="all">Toutes</option><option value="2">2★</option><option value="3">3★</option><option value="4">4★</option><option value="5">5★</option>':category==="weaponMaterials"?'<option value="5">5★ uniquement</option>':'<option value="all">Toutes</option><option value="4">4★ · palier maximal</option>';
  if(category==="weaponMaterials") el("rarityFilter").value="5";
 renderCatalog();
}

document.querySelectorAll(".tab").forEach(t=>t.addEventListener("click",()=>setView(t.dataset.view)));
document.querySelectorAll(".category-tab").forEach(t=>t.addEventListener("click",()=>setCategory(t.dataset.category)));
el("searchInput").addEventListener("input",renderCatalog);el("rarityFilter").addEventListener("change",renderCatalog);
el("showWishlist").addEventListener("click",()=>setView("planif"));el("backToCatalog").addEventListener("click",()=>setView("catalogue"));
el("artifactGrid").addEventListener("click",e=>{
 const boss=e.target.closest("[data-open-boss]"); if(boss){openBossDetails(boss.dataset.openBoss);return;}
 const card=e.target.closest("[data-open]");if(card)openDetails(card.dataset.open);
});
el("detailContent").addEventListener("click",e=>{
 const btn=e.target.closest("[data-toggle-drop]"); if(!btn)return;
 const key=btn.dataset.toggleDrop;
 const boss=state.bosses.find(b=>(b.drops||[]).some(d=>getDropKey(d)===key));
 if(state.wishlist.has(key)) {
   state.wishlist.delete(key);
   const remaining=[...state.wishlist].map(k=>findDrop(k)).filter(x=>x&&x.boss.id===boss?.id);
   if(!remaining.length&&boss) delete state.farmDays[getBossDayKey(boss)];
 } else {
   state.wishlist.add(key);
   if(boss&&!(state.farmDays[getBossDayKey(boss)]||[]).length) state.farmDays[getBossDayKey(boss)]=["Lundi"];
 }
 saveWishlist(); saveFarmDays(); renderCatalog(); renderPlanner();
 if(boss) openBossDetails(boss.id);
});
el("planner").addEventListener("click",e=>{
 const bossDay=e.target.closest("[data-boss-day]");
 if(bossDay){const key=bossDay.dataset.bossDay,day=bossDay.dataset.day;state.farmDays[key]=[day];saveFarmDays();renderPlanner();return;}
 const day=e.target.closest("[data-day-toggle]");
 if(day){if(day.disabled)return;const k=day.dataset.dayToggle,d=day.dataset.day;state.farmDays[k] ||= [];state.farmDays[k]=state.farmDays[k].includes(d)?state.farmDays[k].filter(x=>x!==d):[...state.farmDays[k],d];saveFarmDays();renderPlanner();return;}
 const remove=e.target.closest("[data-remove]");
 if(remove){const key=remove.dataset.remove,drop=findDrop(key);state.wishlist.delete(key);delete state.farmDays[key];if(drop){const remaining=[...state.wishlist].map(k=>findDrop(k)).filter(x=>x&&x.boss.id===drop.boss.id);if(!remaining.length)delete state.farmDays[getBossDayKey(drop.boss)];}saveWishlist();saveFarmDays();renderCatalog();renderPlanner();}
});
el("exportPlanner").addEventListener("click", exportPlannerBackup);
el("importPlanner").addEventListener("click", () => el("importPlannerFile").click());
el("importPlannerFile").addEventListener("change", event => { const file = event.target.files?.[0]; if (file) importPlannerBackup(file); });
el("clearWishlist").addEventListener("click",()=>{if(state.wishlist.size&&confirm("Supprimer tous les éléments de ta liste ?")){state.wishlist.clear();state.farmDays={};saveWishlist();saveFarmDays();renderCatalog();renderPlanner();}});
el("closeDialog").addEventListener("click",()=>el("detailDialog").close());el("detailDialog").addEventListener("click",e=>{if(e.target===el("detailDialog"))el("detailDialog").close();});
loadWishlist();updateCounts();loadArtifacts();loadMaterials();loadWeaponMaterials();loadBosses();