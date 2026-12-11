// TEAM SCIBOZ : planning des membres. Vues Mois / Fenêtre glissante / Saison, « qui y joue » (tout membre pour tout membre), ajout/modification ouverts à tous, suppression auteur ou owner, abonnement agenda.
// ?demo=1 : données fictives en mémoire, sans connexion ni écriture (?demo=1&role=owner simule l'owner).
import { exigerMembre, monterNav, monterNotifications, saison } from '/sciboz/membre.js';

const $ = (s) => document.querySelector(s);
const demo = new URLSearchParams(location.search).get('demo') === '1';
const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const TYPES = { competition: 'Compétition', entrainement: 'Entraînement', autre: 'Autre' };
const STATUTS = [['present', 'Présent', 'Présents'], ['absent', 'Absent', 'Absents'], ['peut_etre', 'À confirmer', 'À confirmer']];
const DELAI = 6000;

const h = (t, a = {}, ...k) => {
  const e = document.createElement(t);
  for (const [n, v] of Object.entries(a)) {
    if (v === false || v == null) continue;
    if (n === 'class') e.className = v; else if (n.startsWith('on')) e.addEventListener(n.slice(2), v); else e.setAttribute(n, v === true ? '' : v);
  }
  e.append(...k.flat().filter((x) => x != null && x !== false));
  return e;
};

// ---------- Dates (chaînes ISO AAAA-MM-JJ, calcul à midi local : insensible à l'heure d'été) ----------
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), 12);
const plus = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
const fmt = (s) => `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}`;
const lundi = (d) => plus(d, -((d.getDay() + 6) % 7));
const jours = (s, d) => Math.round((parse(s) - d) / 864e5);
const plage = (e) => (e.debut === e.fin ? fmt(e.debut) : `${fmt(e.debut)} – ${fmt(e.fin)}`);
const aujourdhui = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate(), 12); };
const chevauche = (e, a, b) => e.debut <= b && e.fin >= a;
function parseFr(t) { // JJ.MM.AAAA -> ISO ou null
  const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(t.trim());
  if (!m) return null;
  const s = `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  return iso(parse(s)) === s ? s : null;
}

// ---------- État ----------
const etat = { sb: null, moi: null, owner: false, events: [], presence: [], noms: new Map(), membres: [], vue: 'mois', mois: aujourdhui(), off: 0, sOff: 0, sup: null, dlgId: null, jeton: null };
const msg = (t, el = $('#msg')) => { el.textContent = t || ''; };

// ---------- Données ----------
function donneesDemo() {
  const t = aujourdhui(), l = lundi(t), pm = new Date(t.getFullYear(), t.getMonth() + 1, 5, 12);
  const ev = (id, titre, type, a, b, lieu, notes, par = 'm1') => ({ id, titre, type, debut: iso(a), fin: iso(b), lieu, notes: notes || '', url: '', created_by: par });
  etat.events = [
    ev('e1', 'Tournoi Exemple', 'competition', plus(l, 4), plus(l, 8), 'Ville Exemple', 'Départ en minibus à 7 h. Liste du matériel à confirmer.'),
    ev('e2', 'Entraînement Exemple', 'entrainement', plus(t, 2), plus(t, 2), 'Patinoire Exemple', '', 'm4'),
    ev('e3', 'Stage Exemple', 'autre', plus(t, 12), plus(t, 13), 'Centre Exemple', 'Hébergement sur place.'),
    ev('e4', 'Championnat Exemple', 'competition', pm, plus(pm, 2), 'Salle Exemple', ''),
    ev('e5', 'Rencontre Exemple', 'entrainement', plus(t, -40), plus(t, -40), 'Patinoire Exemple', ''),
  ];
  etat.moi = 'm4';
  ['A', 'B', 'C', 'D', 'E'].forEach((x, i) => etat.noms.set('m' + (i + 1), 'Membre ' + x));
  etat.membres = [...etat.noms.keys()];
  etat.presence = [['e1', 'm1', 'present'], ['e1', 'm2', 'present'], ['e1', 'm3', 'absent'], ['e1', 'm5', 'peut_etre'], ['e2', 'm1', 'present'], ['e2', 'm2', 'present']]
    .map(([event_id, user_id, statut]) => ({ event_id, user_id, statut }));
  etat.owner = new URLSearchParams(location.search).get('role') === 'owner';
}

async function charger() {
  const { sb } = etat;
  const [e, p, m] = await Promise.all([
    sb.from('sciboz_events').select('*').order('debut'),
    sb.from('sciboz_presence').select('event_id,user_id,statut'),
    sb.from('sciboz_members').select('user_id,prenom,nom'),
  ]);
  if (e.error || p.error) throw new Error('chargement');
  etat.events = e.data; etat.presence = p.data;
  for (const r of m.data || []) etat.noms.set(r.user_id, `${r.prenom || ''} ${r.nom || ''}`.trim());
  etat.membres = (m.data || []).map((r) => r.user_id);
}

const nom = (uid) => etat.noms.get(uid) || 'Membre';
const visibles = () => etat.events.filter((e) => e.id !== etat.sup?.ev.id).sort((a, b) => a.debut.localeCompare(b.debut) || a.fin.localeCompare(b.fin) || a.titre.localeCompare(b.titre));
const presDe = (id) => etat.presence.filter((r) => r.event_id === id);
const statutDe = (id, uid) => presDe(id).find((r) => r.user_id === uid)?.statut || null;
const monStatut = (id) => statutDe(id, etat.moi);
const peutSupprimer = (e) => etat.owner || e.created_by === etat.moi;

function pastille(e) {
  const rows = presDe(e.id);
  if (!rows.length) return 'Aucune réponse pour l\'instant';
  const n = (s) => rows.filter((r) => r.statut === s).length;
  const p = n('present'), a = n('absent'), c = n('peut_etre');
  return [p && `${p} présent${p > 1 ? 's' : ''}`, a && `${a} absent${a > 1 ? 's' : ''}`, c && `${c} à confirmer`].filter(Boolean).join(' · ');
}

// ---------- Rendu des vues ----------
const forme = () => h('span', { class: 'pl-forme', 'aria-hidden': 'true' });

function carte(e) {
  const moi = monStatut(e.id);
  return h('li', {}, h('button', { type: 'button', class: `pl-carte t-${e.type}`, 'data-id': e.id, onclick: () => ouvrirDetail(e.id) },
    h('span', { class: `pl-type t-${e.type}` }, forme(), TYPES[e.type] || 'Autre'),
    h('span', { class: 'pl-titre' }, e.titre),
    h('span', { class: 'pl-meta' }, plage(e) + (e.lieu ? ' · ' + e.lieu : '')),
    h('span', { class: 'pl-pastille' }, pastille(e) + (moi ? ` · vous : ${STATUTS.find((s) => s[0] === moi)[1].toLowerCase()}` : ''))));
}
const liste = (evs) => h('ul', { class: 'pl-liste' }, evs.map(carte));

function vueMois(evs) {
  const m = etat.mois, a = new Date(m.getFullYear(), m.getMonth(), 1, 12), z = new Date(m.getFullYear(), m.getMonth() + 1, 0, 12);
  const aj = iso(aujourdhui());
  const grille = h('div', { class: 'pl-mois', 'aria-hidden': 'true' }, h('div', { class: 'pl-dow' }, JOURS.map((j) => h('span', {}, j))));
  for (let ws = lundi(a); ws <= z; ws = plus(ws, 7)) {
    const we = plus(ws, 6), lanes = [], barres = [];
    for (const e of evs.filter((x) => chevauche(x, iso(ws), iso(we)))) {
      const c0 = Math.max(0, jours(e.debut, ws)), c1 = Math.min(6, jours(e.fin, ws));
      let L = lanes.findIndex((fin) => fin < c0);
      if (L < 0) L = lanes.length;
      lanes[L] = c1;
      barres.push(h('span', { class: `pl-barre-ev t-${e.type}${e.debut < iso(ws) ? ' suite' : ''}${e.fin > iso(we) ? ' suivi' : ''}`, style: `grid-column:${c0 + 1}/${c1 + 2};grid-row:${L + 2}`, title: e.titre, onclick: () => ouvrirDetail(e.id) }, e.titre));
    }
    const sem = h('div', { class: 'pl-sem', style: `grid-template-rows:30px repeat(${Math.max(1, lanes.length)},24px)` });
    for (let i = 0; i < 7; i++) {
      const d = plus(ws, i);
      sem.append(h('div', { class: `pl-jour${d.getMonth() !== m.getMonth() ? ' hors' : ''}${iso(d) === aj ? ' auj' : ''}`, style: `grid-column:${i + 1}` }, h('b', {}, String(d.getDate()))));
    }
    sem.append(...barres);
    grille.append(sem);
  }
  const duMois = evs.filter((e) => chevauche(e, iso(a), iso(z)));
  return [grille, h('h3', { class: 'pl-sous' }, 'Événements du mois'), duMois.length ? liste(duMois) : h('p', { class: 'pl-vide' }, 'Aucun événement ce mois-ci.')];
}

function groupes(evs, cle, titre, debutMin) {
  const g = new Map();
  for (const e of evs) { const k = cle(e.debut < debutMin ? debutMin : e.debut); if (!g.has(k)) g.set(k, []); g.get(k).push(e); }
  return [...g].map(([k, v]) => [h('h3', { class: 'pl-groupe' }, titre(k)), liste(v)]);
}
function vueFenetre(evs) {
  const d0 = plus(aujourdhui(), 7 * etat.off), a = iso(d0), z = iso(plus(d0, 55));
  const g = groupes(evs.filter((e) => chevauche(e, a, z)), (s) => iso(lundi(parse(s))), (k) => `Semaine du ${fmt(k)}`, a);
  return g.length ? g : h('p', { class: 'pl-vide' }, 'Aucun événement sur ces 8 semaines.');
}
const saisonRef = () => saison(new Date(+saison(aujourdhui()).debut.slice(0, 4) + etat.sOff, 9, 1));
function vueSaison(evs) {
  const s = saisonRef();
  const g = groupes(evs.filter((e) => chevauche(e, s.debut, s.fin)), (d) => d.slice(0, 7), (k) => `${MOIS[+k.slice(5) - 1]} ${k.slice(0, 4)}`, s.debut);
  return g.length ? g : h('p', { class: 'pl-vide' }, 'Aucun événement cette saison.');
}

function rendre() {
  const evs = visibles(), v = etat.vue;
  let titre, prec, suiv;
  if (v === 'mois') { titre = `${MOIS[etat.mois.getMonth()]} ${etat.mois.getFullYear()}`; prec = 'Mois précédent'; suiv = 'Mois suivant'; }
  else if (v === 'fenetre') { const d0 = plus(aujourdhui(), 7 * etat.off); titre = `${fmt(iso(d0))} – ${fmt(iso(plus(d0, 55)))}`; prec = 'Semaine précédente'; suiv = 'Semaine suivante'; }
  else { titre = `Saison ${saisonRef().libelle}`; prec = 'Saison précédente'; suiv = 'Saison suivante'; }
  $('#pl-titre').textContent = titre;
  $('#prec').setAttribute('aria-label', prec); $('#suiv').setAttribute('aria-label', suiv);
  document.querySelectorAll('[data-vue]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vue === v)));
  $('#vue').replaceChildren(...[].concat((v === 'mois' ? vueMois : v === 'fenetre' ? vueFenetre : vueSaison)(evs)).flat());
}

function bouger(sens) {
  if (etat.vue === 'mois') etat.mois = new Date(etat.mois.getFullYear(), etat.mois.getMonth() + sens, 1, 12);
  else if (etat.vue === 'fenetre') etat.off += sens; else etat.sOff += sens;
  rendre();
  // Sens du glissement : suivant arrive par la droite, précédent par la gauche (interruptible, coupé si mouvement réduit).
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) $('#vue').animate([{ opacity: 0, transform: `translateX(${sens * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' });
}

// ---------- Détail ----------
const dlg = $('#dlg');
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
dlg.addEventListener('close', () => {
  const id = etat.dlgId; etat.dlgId = null;
  const b = id && document.querySelector(`.pl-carte[data-id="${id}"]`);
  if (b && document.activeElement === document.body) b.focus();
});
const fermer = () => h('button', { type: 'button', class: 'btn sec', 'aria-label': 'Fermer', onclick: () => dlg.close() }, 'Fermer');
function ouvrir(contenu, id = null) {
  dlg.replaceChildren(contenu);
  etat.dlgId = id;
  if (!dlg.open) dlg.showModal();
  dlg.querySelector('[autofocus]')?.focus();
}

// Compétition en cours ou passée : page des résultats trouvée par la veille, sinon recherche web de repli.
function lienResultats(e) {
  if (e.type !== 'competition' || e.debut > iso(new Date())) return null;
  const trouve = /^https:\/\//i.test(e.url_resultats || '');
  const href = trouve ? e.url_resultats : `https://www.google.com/search?q=${encodeURIComponent(`${e.titre} ${e.debut.slice(0, 4)} curling résultats`)}`;
  return h('p', {}, h('a', { class: 'btn', href, target: '_blank', rel: 'noopener noreferrer' }, trouve ? 'Voir les résultats' : 'Rechercher les résultats'));
}

function ouvrirDetail(id) {
  const e = etat.events.find((x) => x.id === id);
  if (!e) return;
  const url = /^https?:\/\//i.test(e.url || '') ? e.url : '';
  ouvrir(h('div', { class: 'pl-dlg' },
    h('div', { class: 'pl-haut' }, h('span', { class: `pl-type t-${e.type}` }, forme(), TYPES[e.type] || 'Autre'), h('button', { type: 'button', class: 'btn sec', autofocus: true, onclick: () => dlg.close() }, 'Fermer')),
    h('h2', { id: 'dlg-titre' }, e.titre),
    h('p', { class: 'pl-meta' }, plage(e) + (e.lieu ? ' · ' + e.lieu : '')),
    e.notes && h('p', {}, e.notes),
    url && h('p', {}, h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Lien de l\'événement')),
    lienResultats(e),
    h('div', { class: 'pl-qui' }, h('h3', {}, 'Qui y joue'), h('p', { class: 'pl-resume', id: 'resume', 'aria-live': 'polite' }), h('ul', { class: 'pl-joueurs', id: 'qui' })),
    h('p', { class: 'app-msg erreur', id: 'dlg-msg', role: 'status', 'aria-live': 'polite' }),
    h('div', { class: 'app-actions' },
      h('button', { type: 'button', class: 'btn sec', onclick: () => ouvrirForm(e) }, 'Modifier'),
      peutSupprimer(e) && h('button', { type: 'button', class: 'btn sec', onclick: () => supprimer(e) }, 'Supprimer'))), id);
  majDetail();
}

// Liste de tous les membres (vous en tête) ; un seul rendu complet à chaque changement, boutons gardés en place par le focus.
function majDetail() {
  const id = etat.dlgId, qui = $('#qui');
  if (!id || !qui) return;
  const actif = document.activeElement?.dataset?.cle;
  const rows = presDe(id), n = (k) => rows.filter((r) => r.statut === k && etat.membres.includes(r.user_id)).length;
  const p = n('present'), a = n('absent'), c = n('peut_etre');
  $('#resume').textContent = `${p} présent${p > 1 ? 's' : ''} · ${a} absent${a > 1 ? 's' : ''} · ${c} à confirmer`;
  const ordre = [...etat.membres].sort((x, y) => (x === etat.moi ? -1 : y === etat.moi ? 1 : nom(x).localeCompare(nom(y), 'fr')));
  qui.replaceChildren(...ordre.map((uid) => {
    const st = statutDe(id, uid), libelle = nom(uid) + (uid === etat.moi ? ' (vous)' : '');
    return h('li', { class: 'pl-joueur' },
      h('span', { class: 'pl-jnom' }, libelle, h('small', {}, st ? '' : 'Aucune réponse')),
      h('div', { class: 'pl-pres', role: 'group', 'aria-label': `Présence de ${libelle}` },
        STATUTS.map(([k, l]) => h('button', { type: 'button', class: 'btn sec', 'data-cle': uid + '|' + k, 'aria-pressed': String(st === k), onclick: () => changerPresence(etat.events.find((x) => x.id === id), uid, k) }, l))));
  }));
  if (actif) [...qui.querySelectorAll('[data-cle]')].find((b) => b.dataset.cle === actif)?.focus();
}

async function changerPresence(e, uid, k) {
  const avant = statutDe(e.id, uid), apres = avant === k ? null : k;
  const poser = (s) => {
    etat.presence = etat.presence.filter((r) => !(r.event_id === e.id && r.user_id === uid));
    if (s) etat.presence.push({ event_id: e.id, user_id: uid, statut: s });
    rendre(); majDetail();
  };
  msg('', $('#dlg-msg')); poser(apres);
  if (demo) return;
  const t = etat.sb.from('sciboz_presence');
  const { error } = apres
    ? await t.upsert({ event_id: e.id, user_id: uid, statut: apres, updated_at: new Date().toISOString() }, { onConflict: 'event_id,user_id' })
    : await t.delete().eq('event_id', e.id).eq('user_id', uid);
  if (error) { poser(avant); msg(uid === etat.moi ? 'Votre réponse n\'a pas pu être enregistrée. Réessayez.' : `La réponse de ${nom(uid)} n'a pas pu être enregistrée. Réessayez.`, $('#dlg-msg')); }
}

// ---------- Formulaire (tout membre), suppression annulable (auteur ou owner) ----------
function ouvrirForm(e) {
  const f = h('form', { class: 'pl-dlg app-champs', novalidate: true },
    h('h2', { id: 'dlg-titre' }, e ? 'Modifier l\'événement' : 'Nouvel événement'),
    h('label', {}, 'Titre', h('input', { name: 'titre', required: true, maxlength: 120, autofocus: true, value: e?.titre || '' })),
    h('label', {}, 'Type', h('select', { name: 'type' }, Object.entries(TYPES).map(([k, l]) => h('option', { value: k, selected: (e?.type || 'competition') === k }, l)))),
    h('label', {}, 'Début (JJ.MM.AAAA)', h('input', { name: 'debut', inputmode: 'numeric', placeholder: 'JJ.MM.AAAA', value: e ? fmt(e.debut) : '' })),
    h('label', {}, 'Fin (JJ.MM.AAAA)', h('input', { name: 'fin', inputmode: 'numeric', placeholder: 'JJ.MM.AAAA', value: e ? fmt(e.fin) : '' })),
    h('label', {}, 'Lieu', h('input', { name: 'lieu', maxlength: 160, value: e?.lieu || '' })),
    h('label', {}, 'Notes', h('textarea', { name: 'notes', maxlength: 2000 }, e?.notes || '')),
    h('label', {}, 'Lien (https://…)', h('input', { name: 'url', type: 'url', maxlength: 500, value: e?.url || '' })),
    h('p', { class: 'app-msg erreur', id: 'dlg-msg', role: 'status', 'aria-live': 'polite' }),
    h('div', { class: 'app-actions' }, h('button', { type: 'submit', class: 'btn' }, 'Enregistrer'),
      h('button', { type: 'button', class: 'btn sec', onclick: () => (e ? ouvrirDetail(e.id) : dlg.close()) }, 'Annuler')));
  f.addEventListener('submit', (ev) => { ev.preventDefault(); enregistrer(e, f); });
  ouvrir(f, e?.id || null);
}

async function enregistrer(e, f) {
  const v = Object.fromEntries(new FormData(f)), err = $('#dlg-msg');
  const debut = parseFr(v.debut), fin = parseFr(v.fin);
  const url = v.url.trim();
  if (!v.titre.trim()) return msg('Indiquez un titre.', err);
  if (!debut || !fin) return msg('Saisissez les dates au format JJ.MM.AAAA.', err);
  if (fin < debut) return msg('La fin ne peut pas précéder le début.', err);
  if (url && !/^https?:\/\/\S+$/i.test(url)) return msg('Le lien doit commencer par https://.', err);
  const row = { titre: v.titre.trim(), type: v.type, debut, fin, lieu: v.lieu.trim() || null, notes: v.notes.trim() || null, url: url || null };
  let saved = { ...e, ...row };
  if (!demo) {
    const q = e ? etat.sb.from('sciboz_events').update({ ...row, updated_at: new Date().toISOString() }).eq('id', e.id) : etat.sb.from('sciboz_events').insert(row);
    const { data, error } = await q.select().single();
    if (error) return msg('L\'événement n\'a pas pu être enregistré. Réessayez.', err);
    saved = data;
  } else if (!e) { saved.id = 'd' + Date.now(); saved.created_by = etat.moi; }
  etat.events = e ? etat.events.map((x) => (x.id === e.id ? saved : x)) : [...etat.events, saved];
  rendre(); ouvrirDetail(saved.id);
}

async function purger(p) {
  if (!demo) {
    const { error } = await etat.sb.from('sciboz_events').delete().eq('id', p.ev.id);
    if (error) { msg('La suppression n\'a pas pu être enregistrée : l\'événement est conservé.'); return false; }
  }
  etat.events = etat.events.filter((x) => x.id !== p.ev.id);
  etat.presence = etat.presence.filter((r) => r.event_id !== p.ev.id);
  return true;
}
async function valider() { // exécute la suppression en attente
  const p = etat.sup; if (!p) return;
  clearTimeout(p.timer); etat.sup = null;
  $('#bandeau-sup').classList.add('app-cache');
  await purger(p); rendre();
}
function supprimer(e) {
  valider();
  dlg.close();
  const p = etat.sup = { ev: e, timer: setTimeout(valider, DELAI) };
  $('#sup-txt').textContent = `Supprimé · ${e.titre}`;
  const prog = $('#sup-prog');
  prog.classList.remove('cours'); $('#bandeau-sup').classList.remove('app-cache');
  void prog.offsetWidth; prog.classList.add('cours');
  rendre();
  return p;
}
$('#sup-annuler').addEventListener('click', () => {
  if (!etat.sup) return;
  clearTimeout(etat.sup.timer); etat.sup = null;
  $('#bandeau-sup').classList.add('app-cache'); rendre();
});
// Fermeture de la page : la suppression en attente part quand même (au mieux, sans garantie).
addEventListener('pagehide', () => { if (etat.sup && !demo) { clearTimeout(etat.sup.timer); etat.sb.from('sciboz_events').delete().eq('id', etat.sup.ev.id).then(() => {}); } });

// ---------- Abonnement ----------
async function copier(texte, el, msgEl) {
  try { await navigator.clipboard.writeText(texte); } catch { el.focus(); el.select(); if (!document.execCommand?.('copy')) return msg('Copie impossible : sélectionnez le lien et copiez-le à la main.', msgEl); }
  msg('Lien copié.', msgEl);
}
async function abonnement() {
  const cfg = window.VC_CONFIG || {}, champ = $('#abo-url'), m = $('#abo-msg');
  let jeton;
  if (demo) jeton = 'demo' + '0'.repeat(60);
  else {
    const { data, error } = await etat.sb.rpc('sciboz_flux_token');
    if (error || !data) return msg('Le lien du calendrier est indisponible pour le moment.', m);
    jeton = data;
  }
  const url = `${cfg.supabaseUrl || 'https://exemple.supabase.co'}/functions/v1/sciboz-ics?t=${encodeURIComponent(jeton)}`;
  champ.value = url;
  $('#abo-copier').disabled = false;
  $('#abo-copier').onclick = () => copier(url, champ, m);
  const w = $('#abo-webcal'); w.href = url.replace(/^https:/, 'webcal:'); w.removeAttribute('aria-disabled');
  champ.addEventListener('focus', () => champ.select());
  const moi = url + '&vue=moi', champMoi = $('#abo-url-moi');
  champMoi.value = moi; $('#abo-copier-moi').disabled = false;
  $('#abo-copier-moi').onclick = () => copier(moi, champMoi, m);
  const w2 = $('#abo-webcal-moi'); w2.href = moi.replace(/^https:/, 'webcal:'); w2.removeAttribute('aria-disabled');
  champMoi.addEventListener('focus', () => champMoi.select());
}

// ?evenement=<id> : ouvre le détail et bascule sur son mois.
function ouvrirDemande() {
  const id = new URLSearchParams(location.search).get('evenement'), e = id && etat.events.find((x) => x.id === id);
  if (!id) return;
  if (!e) return msg('Cet événement n\'existe plus.');
  etat.vue = 'mois'; etat.mois = new Date(+e.debut.slice(0, 4), +e.debut.slice(5, 7) - 1, 1, 12);
  rendre(); ouvrirDetail(id);
}

// ---------- Démarrage ----------
async function init() {
  monterNav('planning');
  $('#saison-lib').textContent = saison().libelle;
  if (demo) { $('#bandeau-demo').classList.remove('app-cache'); $('#logout').classList.add('app-cache'); donneesDemo(); monterNotifications(null, { id: etat.moi }); }
  else {
    try {
      const s = await exigerMembre();
      if (!s) { msg('Accès réservé à l\'équipe, ou service momentanément indisponible.'); $('#etat').classList.add('app-cache'); return; }
      Object.assign(etat, { sb: s.sb, moi: s.user.id, owner: s.membre.role === 'owner' });
      monterNotifications(s.sb, s.user, s.membre.langue === 'en' ? 'en' : 'fr');
      $('#logout').onclick = async () => { await etat.sb.auth.signOut(); location.replace('/sciboz/membres/'); };
      await charger();
    } catch (e) { console.error(e); $('#etat').classList.add('app-cache'); return msg('Le planning n\'a pas pu être chargé. Vérifiez votre réseau et réessayez.'); }
  }
  $('#etat').classList.add('app-cache');
  $('#vue-app').classList.remove('app-cache');
  $('#ajout').classList.remove('app-cache');
  document.querySelectorAll('[data-vue]').forEach((b) => b.addEventListener('click', () => { etat.vue = b.dataset.vue; rendre(); }));
  $('#prec').onclick = () => bouger(-1); $('#suiv').onclick = () => bouger(1);
  $('#auj').onclick = () => { etat.mois = aujourdhui(); etat.off = 0; etat.sOff = 0; rendre(); };
  $('#ajout').onclick = () => ouvrirForm(null);
  rendre();
  ouvrirDemande();
  abonnement().catch((e) => { console.error(e); msg('Le lien du calendrier est indisponible pour le moment.', $('#abo-msg')); });
}
init();
