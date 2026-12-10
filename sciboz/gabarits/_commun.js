// TEAM SCIBOZ : helpers communs des gabarits (module ES, aucune dépendance).
// Contrat : docs/sciboz/02-contrat.md §3. Un gabarit retourne un nœud 1080 × 1350 ; node.pret = promesse des images.

export const W = 1080, H = 1350;
export const NBSP = ' ';

// ---- Typographie française
export function typo(s) {
  return String(s == null ? '' : s)
    .replace(/[ \u00A0]+([:;!?])/g, NBSP + '$1') // espace existant seulement : « 12:30 » reste intact
    .replace(/([A-Za-zÀ-ÿ])([;!?])/g, '$1' + NBSP + '$2')
    .replace(/\b(\d{1,3})\s?[-–]\s?(\d{1,3})\b/g, '$1–$2') // scores 7-4 -> 7–4
    .replace(/\b(20\d\d)\s?[-–]\s?(20\d\d)\b/g, '$1\u2060–\u2060$2') // 2026-2027 -> 2026–2027, insécable (U+2060)
    .replace(/"([^"]*)"/g, '«' + NBSP + '$1' + NBSP + '»')
    .replace(/'/g, '’')
    .trim();
}
export const aCompleter = (libelle) => `[À COMPLÉTER : ${libelle}]`;
export const contientAcompleter = (s) => /\[À COMPLÉTER/.test(String(s || ''));
export const manquants = (s) => [...String(s || '').matchAll(/\[À COMPLÉTER : ([^\]]*)\]/g)].map((m) => m[1]);
// AAAA-MM-JJ -> JJ.MM.AAAA
export const fmtDate = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || ''); };
export const lignes = (v) => String(v || '').split('\n').map((x) => x.trim()).filter(Boolean);
// Valeur saisie typographiée, ou marqueur [À COMPLÉTER : …] si vide.
export const texte = (d, cle, libelle) => { const v = typo(d && d[cle]); return v || aCompleter(libelle); };
// Taille de titre : 96 px, réduite si le mot le plus long déborderait des 936 px utiles.
export const tailleTitre = (t, max = 96) => Math.min(max, Math.floor(936 / (Math.max(...String(t).split(/\s+/).map((w) => w.length), 1) * 0.82)));

// ---- DOM
export function h(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k);
  return e;
}
export const nomJoueur = (prenom, nom) => h('span', 'ts-nom', h('span', 'ts-prenom', typo(prenom)), ' ', h('b', 'ts-patronyme', typo(nom).toUpperCase()));

export function placeholder(libelle, cls = '') {
  return h('div', 'ts-ph ' + cls, h('span', 'ts-ph-legende', aCompleter(libelle)));
}
// Image lue via ctx.signer (URL signée Storage ou data:). Échec ou chemin vide : placeholder à compléter.
export function image(node, ctx, chemin, cls, libelle) {
  const box = h('div', cls);
  if (!chemin) { box.append(placeholder(libelle)); return box; }
  const img = document.createElement('img');
  img.alt = libelle;
  img.className = 'ts-img';
  box.append(img);
  const echec = () => box.replaceChildren(placeholder(libelle + ' (fichier illisible)'));
  node._p.push(Promise.resolve(ctx.signer(chemin)).then((u) => new Promise((ok) => {
    img.onload = ok; img.onerror = () => { echec(); ok(); }; img.src = u;
  })).catch(echec));
  return box;
}

// Logo TS : ~100 px visibles. Les PNG bleus ont une marge transparente (cadre 1080 × 1350, motif 138–942 × 273–1077) : on décale l'image, sans la recadrer.
export function monogramme(ctx, fond, style) {
  const w = h('div', 'ts-logo ts-mono'); // data-rouge-ok : segment rouge du logo
  w.dataset.rougeOk = '1';
  const img = document.createElement('img');
  img.alt = 'Team Sciboz';
  if (fond === 'bleu') { img.src = ctx.assets['logo-simple-blanc']; img.className = 'ts-mono-blanc'; }
  else { img.src = ctx.assets['logo-simple-bleu']; img.className = 'ts-mono-bleu'; }
  w.append(img);
  if (style) Object.assign(w.style, style);
  return w;
}
// Logo complet bleu (fond blanc, ou glace en multiply) : ~300 px visibles de large. Motif 303–2036 × 190–992 dans 2363 × 1182.
export function logoComplet(ctx) {
  const w = h('div', 'ts-logo ts-complet');
  w.dataset.rougeOk = '1';
  const img = document.createElement('img');
  img.alt = 'Team Sciboz'; img.src = ctx.assets['logo-complet-bleu'];
  w.append(img);
  return w;
}

export function maisonSvg(w, h_, cx, cy, fond) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', w); svg.setAttribute('height', h_); svg.setAttribute('viewBox', `0 0 ${w} ${h_}`);
  svg.setAttribute('class', 'ts-maison');
  for (let r = 90; r <= 810; r += 90) {
    const c = document.createElementNS(ns, 'circle');
    c.setAttribute('cx', cx); c.setAttribute('cy', cy); c.setAttribute('r', r); c.setAttribute('fill', 'none');
    c.setAttribute('stroke', fond === 'bleu' ? 'rgba(255,255,255,0.16)' : 'rgba(29,43,78,0.12)'); c.setAttribute('stroke-width', '1');
    svg.append(c);
  }
  return svg;
}
// Roue tronquée : 27 % hors cadre à droite et 28 % en haut ou en bas (≈ 47 % de la surface hors cadre).
export function roueTronquee(ctx, fond, coin) {
  const img = document.createElement('img');
  img.alt = ''; img.className = 'ts-roue ts-roue-' + coin + (fond === 'bleu' ? '' : ' ts-roue-clair');
  img.src = ctx.assets[fond === 'bleu' ? 'roue-acier' : 'roue-bleu'];
  return img;
}
// Marqueur roue : petite roue entière près du hashtag.
export function marqueurRoue(ctx, fond) {
  const img = document.createElement('img');
  img.alt = ''; img.className = 'ts-marqueur';
  img.src = ctx.assets[fond === 'bleu' ? 'roue-blanc' : 'roue-bleu'];
  return img;
}

// Squelette : fond, motifs, monogramme, zones corps et pied.
// opts.fond : 'bleu' | 'glace' | 'blanc' ; opts.maison : 'haut' | 'bas' (la roue prend le coin opposé).
export function base(ctx, opts) {
  const { fond, maison = 'haut' } = opts;
  const motif = ctx.motif || 'aucun';
  const roueCoin = maison === 'haut' ? 'bas' : 'haut';
  const node = h('div', `ts-post ts-fond-${fond}`);
  node._p = [];
  Object.defineProperty(node, 'pret', { get: () => Promise.all(node._p) });
  const avecRoue = motif.includes('roue');
  if (motif.includes('maison')) node.append(maisonSvg(W, H, 1040, maison === 'haut' ? 40 : H - 40, fond));
  if (avecRoue) node.append(roueTronquee(ctx, fond, roueCoin));
  if (opts.entete !== false) node.append(monogramme(ctx, fond, { left: '72px', top: '72px' }));
  const corps = h('div', 'ts-corps');
  const pied = h('div', 'ts-pied' + (avecRoue && roueCoin === 'bas' ? ' ts-pied-roue' : ''));
  node.append(corps, pied);
  return { node, corps, pied, avecRoue };
}
