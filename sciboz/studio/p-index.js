// TEAM SCIBOZ : studio (générateur de posts), page membres. Client et session : creerClient() de /sciboz/membre.js (storageKey « sciboz-auth »).
// ?demo=1 : aperçu hors ligne avec données fictives, sans connexion ni écriture.
import resultat, { classique as resultatClassique } from './gabarits/resultat.js';
import portrait from './gabarits/portrait.js';
import programme from './gabarits/programme.js';
import partenaire from './gabarits/partenaire.js';
import { manquants, contientAcompleter } from './gabarits/_commun.js';
import { monterDictee } from '/sciboz/dictee.js';
import { exigerMembre, monterNav, monterNotifications, creerClient, RACINE } from '/sciboz/membre.js';

const GABARITS = [resultat, resultatClassique, portrait, programme, partenaire];
const MOTIFS = ['maison', 'roue', 'roue+maison'];
const A = '/sciboz/assets/';
const ASSETS = {
  'logo-complet-bleu': A + 'logo-complet-bleu.png', 'logo-simple-bleu': A + 'logo-simple-bleu-transparent.png', 'logo-simple-blanc': A + 'logo-simple-blanc-transparent.png',
  'roue-acier': A + 'roue-acier.png', 'roue-bleu': A + 'roue-bleu.png', 'roue-blanc': A + 'roue-blanc.png',
};

const $ = (s) => document.querySelector(s);
const demo = new URLSearchParams(location.search).get('demo') === '1';
let sb = demo ? null : creerClient();
const etat = { gabarit: GABARITS[0], donnees: {}, node: null, session: null, rendu: 0 };
const cache = new Map();

const montrer = (id) => ['vue-refus', 'vue-base', 'vue-app'].forEach((v) => $('#' + v).classList.toggle('app-cache', v !== id));
const setMsg = (el, t, kind) => { el.textContent = t || ''; el.classList.toggle('erreur', kind === 'erreur'); };
const msg = (t, k) => setMsg($('#msg'), t, k);
const baseAbsente = (e) => e && (e.code === 'PGRST205' || e.code === '42P01' || /Could not find the table|does not exist|schema cache/i.test(e.message || ''));

// ---- Assets privés : URL signée -> data: URL (évite tout canevas « contaminé » à l'export).
function blobEnData(b) { return new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ko; r.readAsDataURL(b); }); }
async function signer(chemin) {
  if (/^(data|blob):/.test(chemin)) return chemin;
  if (!cache.has(chemin)) {
    cache.set(chemin, (async () => {
      // Logos de partenaires du repo (marques publiques) : chemin relatif « assets/… », lu sur place.
      if (/^assets\//.test(chemin)) { const r = await fetch('/sciboz/' + chemin); if (!r.ok) throw new Error('lecture ' + r.status); return blobEnData(await r.blob()); }
      if (!sb || demo) throw new Error('Stockage indisponible en démonstration');
      const { data, error } = await sb.storage.from('sciboz').createSignedUrl(chemin, 3600);
      if (error) throw error;
      const r = await fetch(data.signedUrl);
      if (!r.ok) throw new Error('lecture ' + r.status);
      return blobEnData(await r.blob());
    })());
    cache.get(chemin).catch(() => cache.delete(chemin));
  }
  return cache.get(chemin);
}

// ---- Formulaire généré depuis les champs du gabarit
function construireForm() {
  const g = etat.gabarit, f = $('#formulaire');
  f.replaceChildren();
  const d = etat.donnees[g.id] || (etat.donnees[g.id] = {});
  for (const c of g.champs) {
    if (d[c.cle] == null && c.defaut != null) d[c.cle] = c.defaut;
    const lab = document.createElement('label');
    lab.append(c.libelle + (c.requis ? ' *' : ''));
    let el;
    if (c.type === 'choix') {
      el = document.createElement('select');
      for (const [v, t] of c.options) el.append(new Option(t, v));
    } else if (c.type === 'liste' || c.type === 'partenaires') {
      el = document.createElement('textarea');
    } else if (c.type === 'photo') {
      el = document.createElement('input'); el.type = 'file'; el.accept = 'image/png,image/jpeg,image/webp,image/svg+xml';
    } else {
      el = document.createElement('input'); el.type = c.type === 'date' ? 'date' : 'text';
    }
    el.name = c.cle;
    if (c.type !== 'photo') el.value = d[c.cle] || '';
    el.addEventListener(c.type === 'photo' ? 'change' : 'input', async () => {
      if (c.type === 'photo') {
        const fichier = el.files[0];
        const cur = etat.donnees[g.id]; // l'objet peut avoir été remplacé par un jeu d'exemple
        if (!fichier) { cur[c.cle] = ''; return planifier(); }
        try { cur[c.cle] = await televerser(fichier, c.cle === 'logo' ? 'partenaires' : 'photos'); } catch (e) { console.error(e); msg('Envoi de l\'image impossible.', 'erreur'); }
      } else etat.donnees[g.id][c.cle] = el.value;
      planifier();
    });
    lab.append(el);
    if (c.aide) lab.append(Object.assign(document.createElement('span'), { className: 'aide', textContent: c.aide }));
    f.append(lab);
  }
  const ex = $('#exemple');
  $('#bloc-exemple').classList.toggle('app-cache', !demo);
  ex.replaceChildren(new Option('—', ''));
  for (const k of Object.keys(g.exemples || {})) ex.append(new Option(k, k));
  if (demo && g.exemples) { ex.value = Object.keys(g.exemples)[0]; appliquerExemple(); }
}
function appliquerExemple() {
  const g = etat.gabarit, ex = g.exemples && g.exemples[$('#exemple').value];
  if (!ex) return;
  etat.donnees[g.id] = { ...ex };
  for (const el of $('#formulaire').elements) if (el.type !== 'file') el.value = ex[el.name] != null ? ex[el.name] : '';
  planifier();
}
// Photo / logo : en démonstration, lecture locale (data: URL) ; sinon envoi dans le bucket privé « sciboz ».
async function televerser(fichier, dossier) {
  if (fichier.size > 5 * 1024 * 1024) throw new Error('5 Mo maximum');
  if (demo) return blobEnData(fichier);
  const ext = (fichier.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
  const chemin = `${dossier}/${crypto.randomUUID()}.${ext}`;
  const { error } = await sb.storage.from('sciboz').upload(chemin, fichier, { contentType: fichier.type });
  if (error) throw error;
  return chemin;
}

// ---- Rendu et aperçu
let minuteur;
const planifier = () => { clearTimeout(minuteur); minuteur = setTimeout(rendre, 120); };
async function rendre() {
  const n = ++etat.rendu, g = etat.gabarit;
  const ctx = { format: 'post', motif: $('#motif').value, assets: ASSETS, signer };
  let node;
  try { node = g.rendre(etat.donnees[g.id] || {}, ctx); } catch (e) { console.error(e); return msg('Rendu impossible : ' + e.message, 'erreur'); }
  $('#echelle').replaceChildren(node);
  etat.node = node;
  mettreAEchelle();
  await node.pret;
  if (n !== etat.rendu) return;
  const m = manquants(node.textContent);
  const manque = $('#manque');
  manque.classList.toggle('app-cache', !m.length);
  manque.replaceChildren();
  if (m.length) {
    manque.append('Export bloqué : champs à compléter.');
    const ul = document.createElement('ul');
    for (const x of m) ul.append(Object.assign(document.createElement('li'), { textContent: x }));
    manque.append(ul);
  }
  $('#btn-export').disabled = contientAcompleter(node.textContent);
  $('#btn-partage').disabled = $('#btn-photos').disabled = $('#btn-export').disabled;
  etat.pretPartage = null;
}
function mettreAEchelle() {
  const cadre = $('#cadre'), s = cadre.clientWidth / 1080;
  $('#echelle').style.transform = `scale(${s})`;
  cadre.style.height = 1350 * s + 'px';
}
window.addEventListener('resize', mettreAEchelle);

// ---- Export PNG (html-to-image, polices prêtes avant rendu)
async function rendrePng() {
  const node = etat.node;
  if (!node || contientAcompleter(node.textContent)) { msg('Export bloqué : il reste des champs à compléter.', 'erreur'); return null; }
  if (!window.htmlToImage) { msg('Bibliothèque d\'export introuvable.', 'erreur'); return null; }
  await document.fonts.ready;
  await node.pret;
  const opts = { width: 1080, height: 1350, pixelRatio: 1, canvasWidth: 1080, canvasHeight: 1350 };
  if (/^((?!chrome|android).)*safari/i.test(navigator.userAgent)) await window.htmlToImage.toPng(node, opts); // Safari : 1er rendu à blanc
  return window.htmlToImage.toPng(node, opts);
}
const nomPng = () => `teamsciboz-${etat.gabarit.id}-${new Date().toISOString().slice(0, 10)}.png`;
async function exporter() {
  msg('Génération du PNG…');
  try {
    const url = await rendrePng();
    if (!url) return;
    const a = Object.assign(document.createElement('a'), { href: url, download: nomPng() });
    document.body.append(a); a.click(); a.remove();
    msg('PNG exporté.');
    suggestionPubliee();
    return url;
  } catch (e) {
    console.error(e);
    msg('Export impossible : le rendu ou le chargement des polices a échoué. Réessayez, ou signalez-le.', 'erreur');
  }
}

// ---- Partage mobile : feuille de partage (Instagram) avec l'image ; Instagram ignore le texte, la légende est donc copiée avant
// etat.pretPartage = image déjà rendue, pour un 2e toucher (Safari exige un geste utilisateur frais) ; remise à zéro à chaque rendu
async function partager(pourPhotos = false) {
  const copiee = pourPhotos ? true : await copierLegende(); // 1er appel synchrone : reste dans le geste de l'utilisateur
  try {
    let fichier = etat.pretPartage || null;
    if (!fichier) {
      msg('Génération de l\'image…');
      const url = await rendrePng();
      if (!url) return;
      fichier = new File([Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0))], nomPng(), { type: 'image/png' }); // fetch(data:) est bloqué par la CSP (connect-src)
      etat.pretPartage = fichier;
    }
    if (!navigator.canShare || !navigator.canShare({ files: [fichier] })) {
      if (pourPhotos) return exporter(); // ordinateur : téléchargement du PNG
      return msg('Le partage n\'est pas disponible sur cet appareil : utilisez « Exporter en PNG ».', 'erreur');
    }
    await navigator.share({ files: [fichier] });
    msg(pourPhotos ? 'Si vous avez choisi « Enregistrer l\'image », elle est dans Photos.' : copiee ? 'Image envoyée. La légende est dans le presse-papiers : collez-la dans Instagram.' : 'Image envoyée. La copie de la légende a échoué : utilisez « Copier la légende » puis collez-la dans Instagram.');
    suggestionPubliee();
  } catch (e) {
    if (e && e.name === 'AbortError') return msg('Partage annulé.');
    if (e && e.name === 'NotAllowedError') return msg('Image prête : touchez le même bouton une 2e fois.');
    console.error(e);
    msg('Partage impossible : utilisez « Exporter en PNG ».', 'erreur');
  }
}

// ---- Légende, copie, enregistrement
async function legende() {
  const g = etat.gabarit, saisi = Object.fromEntries(Object.entries(etat.donnees[g.id] || {}).filter(([, v]) => v !== '' && v != null && !/^(data|blob):/.test(v)));
  msg('Génération de la légende…');
  $('#btn-legende').disabled = true;
  try {
    const { data, error } = await sb.functions.invoke('sciboz-caption', { body: { gabarit: g.id, donnees: saisi, moteur: $('#moteur').value } });
    if (error) {
      const st = error.context && error.context.status;
      return msg(st === 401 ? 'Session expirée. Reconnectez-vous.' : st === 403 ? 'Accès réservé à l\'équipe.' : st === 429 ? 'Limite quotidienne atteinte.' : st === 404 || !st ? 'Le service de légende n\'est pas encore déployé.' : 'Le modèle n\'a pas répondu. Réessayez.', 'erreur');
    }
    $('#legende').value = data.legende || '';
    msg('Légende prête, modifiable ci-dessus.');
  } catch (e) { console.error(e); msg('Le service de légende n\'est pas disponible.', 'erreur'); } finally { $('#btn-legende').disabled = false; }
}
monterDictee($('#demande'));
monterDictee($('#legende'));

// Demande en texte libre : le service choisit le gabarit, remplit les champs et rédige la légende.
// Étape 1 (rapide, sans web) : le post s'affiche aussitôt. Étape 2 (1 à 2 minutes) : recherche du résultat en ligne si c'est un résultat sans score ;
// une coupure du réseau pendant l'étape 2 garde le post de l'étape 1.
const erreurHttp = (error) => { const st = error.context && error.context.status; return st === 401 ? 'Session expirée. Reconnectez-vous.' : st === 403 ? 'Accès réservé à l\'équipe.' : st === 429 ? 'Limite quotidienne atteinte.' : st === 502 ? 'Le post n\'a pas pu être généré. Reformulez ou réessayez.' : 'Le service n\'est pas disponible.'; };
async function appliquer(data) {
  const g = GABARITS.find((x) => x.id === data.gabarit);
  if (!g) { msg('Gabarit inconnu. Réessayez.', 'erreur'); return null; }
  const d = { ...data.donnees };
  const f = $('#fichier-demande').files[0], cle = g.id === 'portrait' ? 'photo' : g.id === 'partenaire' ? 'logo' : null;
  if (f && cle) { try { d[cle] = await televerser(f, cle === 'logo' ? 'partenaires' : 'photos'); } catch (e) { console.error(e); msg('Envoi de l\'image impossible.', 'erreur'); } }
  etat.gabarit = g;
  etat.donnees[g.id] = d;
  $('#gabarit').value = g.id;
  construireForm();
  $('#legende').value = data.legende || '';
  await rendre();
  entree();
  if (innerWidth < 900) $('#cadre').scrollIntoView({ behavior: reduit.matches ? 'auto' : 'smooth', block: 'start' }); // mobile : l'aperçu est sous le formulaire
  return g;
}
async function generer() {
  const texte = $('#demande').value.trim();
  if (!texte) return msg('Décrivez le post à publier.', 'erreur');
  const t0 = Date.now();
  let etape = 'Génération du post', minuteurAttente = null;
  const tic = () => msg(`${etape} en cours, ${Math.round((Date.now() - t0) / 1000)} s…`);
  tic(); minuteurAttente = setInterval(tic, 1000);
  $('#btn-generer').disabled = true;
  try {
    const r1 = await sb.functions.invoke('sciboz-caption', { body: { mode: 'brief', texte, moteur: $('#moteur').value } });
    if (r1.error) return msg(erreurHttp(r1.error), 'erreur');
    const g = await appliquer(r1.data);
    if (!g) return;
    const sansScore = g.id.startsWith('resultat') && !(r1.data.donnees && r1.data.donnees.score);
    if (!sansScore) return msg('Post prêt : vérifiez l\'aperçu et la légende.');
    msg('Post prêt, à compléter avec le score. Recherche du résultat en ligne en cours (1 à 2 minutes), vous pouvez déjà relire le post…');
    etape = 'Recherche du résultat en ligne';
    try {
      const r2 = await sb.functions.invoke('sciboz-caption', { body: { mode: 'brief', texte, moteur: $('#moteur').value, web: true } });
      if (r2.error || !r2.data) return msg('La recherche du résultat en ligne n\'a pas abouti (réseau ou service) : complétez le score à la main.', 'erreur');
      if (!r2.data.web || !r2.data.web.trouve) return msg('Aucun résultat confirmé en ligne : complétez le score à la main.');
      if (await appliquer(r2.data)) msg(`Résultat trouvé en ligne : ${r2.data.web.sources[0]}. Vérifiez le score dans l'aperçu avant de publier.`);
    } catch (e) { console.error(e); msg('La recherche du résultat en ligne n\'a pas abouti (réseau ou service) : complétez le score à la main.', 'erreur'); }
  } catch (e) { console.error(e); msg('Le service n\'est pas disponible.', 'erreur'); } finally { clearInterval(minuteurAttente); $('#btn-generer').disabled = false; }
}
// ---- Suggestions : résultats trouvés par la veille (table sciboz_resultats, statut « suggere »)
const fmtJour = (d) => (d ? d.split('-').reverse().join('.') : '');
async function suggestions() {
  if (demo) return;
  const { data, error } = await sb.from('sciboz_resultats').select('id,competition,issue,score,adversaire,lieu,date,legende,sources').eq('statut', 'suggere').order('created_at', { ascending: false }).limit(10);
  const ul = $('#liste-sugg');
  ul.replaceChildren();
  if (error || !data || !data.length) { $('#suggestions').classList.add('app-cache'); return; }   // table absente ou rien à proposer : bloc masqué
  for (const r of data) {
    const li = document.createElement('li');
    const t = document.createElement('p');
    const b = document.createElement('b');
    b.textContent = `${r.competition || 'Compétition'} : ${r.score}${r.adversaire ? ' contre ' + r.adversaire : ''}`;
    t.append(b, document.createTextNode(` (${r.issue === 'defaite' ? 'défaite' : r.issue === 'victoire' ? 'victoire' : 'nul'}${r.date ? ', ' + fmtJour(r.date) : ''})`));
    const src = r.sources && /^https:\/\//.test(r.sources[0] || '') ? Object.assign(document.createElement('a'), { href: r.sources[0], target: '_blank', rel: 'noopener noreferrer', textContent: 'Source' }) : null;
    const act = document.createElement('div'); act.className = 'app-actions';
    const bu = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Utiliser' });
    const bi = Object.assign(document.createElement('button'), { type: 'button', className: 'btn sec', textContent: 'Ignorer' });
    bu.onclick = () => utiliser(r);
    bi.onclick = async () => { const { error: e } = await sb.rpc('sciboz_resultat_statut', { p_id: r.id, p_statut: 'ignore' }); if (e) return msg('Action impossible. Réessayez.', 'erreur'); await suggestions(); };
    act.append(bu, bi);
    li.append(t, ...(src ? [src] : []), act);
    ul.append(li);
  }
  $('#suggestions').classList.remove('app-cache');
}
async function utiliser(r) {
  const g = GABARITS.find((x) => x.id === 'resultat');
  etat.gabarit = g; etat.suggestion = r.id;
  etat.donnees.resultat = { competition: r.competition || '', issue: r.issue || 'victoire', score: r.score, adversaire: r.adversaire || '', lieu: r.lieu || '', date: r.date || '' };
  $('#gabarit').value = g.id;
  construireForm();
  $('#legende').value = r.legende || '';
  await rendre(); entree();
  $('#cadre').scrollIntoView({ behavior: reduit.matches ? 'auto' : 'smooth', block: 'start' });
  msg('Suggestion chargée : vérifiez le score dans l\'aperçu avant de publier.');
}
// Une suggestion utilisée est marquée « publié » à l'export ou à l'enregistrement.
async function suggestionPubliee() {
  if (!etat.suggestion || demo) return;
  const id = etat.suggestion; etat.suggestion = null;
  await sb.rpc('sciboz_resultat_statut', { p_id: id, p_statut: 'publie' }); await suggestions();
}
// Copie fiable sur iPhone : sélection du textarea + execCommand (synchrone, dans le geste), puis clipboard.writeText en secours.
function copierLegende() {
  const ta = $('#legende');
  if (!ta.value) return Promise.resolve(false);
  let ok = false;
  const ro = ta.readOnly;
  try { ta.readOnly = true; ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length); ok = document.execCommand('copy'); } catch { /* secours ci-dessous */ }
  ta.readOnly = ro; ta.blur();
  if (ok || !navigator.clipboard) return Promise.resolve(ok);
  return navigator.clipboard.writeText(ta.value).then(() => true, () => false);
}
async function copier() {
  if (await copierLegende()) msg('Légende copiée.');
  else msg('Copie impossible : touchez la légende, « Tout sélectionner », puis « Copier ».', 'erreur');
}
async function enregistrer() {
  const g = etat.gabarit;
  const donnees = Object.fromEntries(Object.entries(etat.donnees[g.id] || {}).filter(([, v]) => !/^(data|blob):/.test(v)));
  const { error } = await sb.from('sciboz_posts').insert({ gabarit: g.id, format: 'post', donnees, legende: $('#legende').value || null, motif: $('#motif').value });
  if (error) return msg(baseAbsente(error) ? 'Base non initialisée.' : /row-level security|42501/i.test(error.message) ? 'Accès réservé à l\'équipe.' : 'Enregistrement impossible. Réessayez.', 'erreur');
  msg('Enregistré dans l\'historique.');
  await suggestionPubliee();
}

// ---- Mouvement
const reduit = matchMedia('(prefers-reduced-motion: reduce)');
// Aperçu : entrée douce ; relancer la classe repart de zéro (interruptible).
function entree() { if (reduit.matches) return; const c = $('#cadre'); c.classList.remove('ts-entree'); void c.offsetWidth; c.classList.add('ts-entree'); }
// Repli des champs : la hauteur part de sa valeur courante, un clic en cours d'animation inverse aussitôt le mouvement.
function replierAnime() {
  const det = $('#ajuster'), sum = det.querySelector('summary');
  let ouvert = det.open, anim = null;
  sum.addEventListener('click', (e) => {
    e.preventDefault();
    ouvert = !ouvert;
    if (reduit.matches) { det.open = ouvert; return; }
    const de = det.offsetHeight;
    if (anim) anim.cancel();
    if (ouvert) det.open = true;
    const vers = ouvert ? det.offsetHeight : sum.offsetHeight;
    det.style.overflow = 'hidden';
    anim = det.animate([{ height: de + 'px' }, { height: vers + 'px' }], { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    anim.onfinish = () => { if (!ouvert) det.open = false; det.style.overflow = ''; anim = null; };
  });
}

// ---- Démarrage
async function demarrer() {
  replierAnime();
  const sel = $('#gabarit');
  for (const g of GABARITS) sel.append(new Option(g.nom, g.id));
  sel.addEventListener('change', () => { etat.gabarit = GABARITS.find((g) => g.id === sel.value); construireForm(); $('#legende').value = ''; planifier(); });
  $('#exemple').addEventListener('change', appliquerExemple);
  $('#motif').addEventListener('change', planifier);
  $('#btn-export').addEventListener('click', exporter);
  if (navigator.canShare && navigator.share) { $('#btn-partage').classList.remove('app-cache'); $('#btn-partage').addEventListener('click', () => partager(false)); }
  $('#btn-photos').addEventListener('click', () => (navigator.canShare && navigator.share ? partager(true) : exporter()));
  $('#moteur').value = localStorage.getItem('sciboz-moteur') === 'claude' ? 'claude' : 'gemini';
  $('#moteur').addEventListener('change', () => localStorage.setItem('sciboz-moteur', $('#moteur').value));
  $('#btn-legende').addEventListener('click', legende);
  $('#btn-generer').addEventListener('click', generer);
  $('#btn-copier').addEventListener('click', copier);
  $('#btn-save').addEventListener('click', enregistrer);
  if (demo) for (const id of ['btn-generer', 'btn-legende', 'btn-save']) $('#' + id).disabled = true;
  // Motif par défaut : différent du dernier post.
  let dernier = null;
  if (!demo) {
    const { data } = await sb.from('sciboz_posts').select('motif').order('created_at', { ascending: false }).limit(1);
    dernier = data && data[0] && data[0].motif;
  }
  $('#motif').value = MOTIFS[(MOTIFS.indexOf(dernier) + 1) % MOTIFS.length];
  $('#etat').classList.add('app-cache');
  montrer('vue-app');
  suggestions().catch((e) => console.error(e));
  construireForm();
  await rendre();
  document.fonts.ready.then(planifier);
}

async function init() {
  monterNav('studio');
  if (demo) { $('#bandeau-demo').classList.remove('app-cache'); monterNotifications(null, { id: 'demo' }); return demarrer(); }
  if (!sb) { setMsg($('#etat'), 'Le service n\'est pas disponible pour le moment.', 'erreur'); return; }
  try {
    // Sans session : exigerMembre redirige vers la connexion (avec retour) et renvoie null.
    const m = await exigerMembre();
    $('#etat').classList.add('app-cache');
    if (!m) { if ((await sb.auth.getSession()).data.session) { $('#logout').classList.remove('app-cache'); montrer('vue-refus'); } return; }
    sb = m.sb;
    monterNotifications(sb, m.user, m.membre.langue === 'en' ? 'en' : 'fr');
    $('#logout').classList.remove('app-cache');
    await demarrer();
  } catch (e) { console.error(e); setMsg($('#etat'), 'Connexion impossible. Vérifiez votre réseau et réessayez.', 'erreur'); }
}

$('#logout').addEventListener('click', async () => { if (sb) await sb.auth.signOut(); location.replace(RACINE + 'membres/'); });
window.sciboz = { exporter, etat }; // accès pour les tests
init();
