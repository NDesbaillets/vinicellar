// TEAM SCIBOZ : session et navigation communes des pages membres (studio, planning, compte).
// Même projet Supabase que Vinicellar, session isolée (storageKey « sciboz-auth ») : se connecter ici ne connecte pas aux autres applications.
export const RACINE = '/sciboz/';
export const LIENS = [
  { id: 'studio', href: RACINE + 'studio/', fr: 'Studio', en: 'Studio' },
  { id: 'planning', href: RACINE + 'planning/', fr: 'Planning', en: 'Schedule' },
  { id: 'compte', href: RACINE + 'compte/', fr: 'Mon compte', en: 'My account' },
];

export function creerClient() {
  const cfg = window.VC_CONFIG || {};
  if (!window.supabase || !cfg.supabaseUrl || !cfg.supabaseAnonKey) return null;
  return window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { storageKey: 'sciboz-auth', persistSession: true, autoRefreshToken: true } });
}

/** Exige une session ET une ligne sciboz_members. Sans session : redirige vers la connexion (retour sur la page courante).
 *  Renvoie { sb, user, membre } ou null (accès refusé : la page affiche son propre message). `membre` = ligne sciboz_members (role, prenom, nom, telephone, langue, poste, exclusif). */
export async function exigerMembre() {
  const sb = creerClient();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  if (!data.session) { location.replace(RACINE + 'membres/?next=' + encodeURIComponent(location.pathname + location.search)); return null; }
  const user = data.session.user;
  const { data: membre } = await sb.from('sciboz_members').select('*').eq('user_id', user.id).maybeSingle();
  if (!membre) return null;
  return { sb, user, membre };
}

/** Destination de retour sûre après connexion : chemin interne /sciboz/ uniquement. */
export function destination(defaut = RACINE + 'studio/') {
  const n = new URLSearchParams(location.search).get('next') || '';
  return /^\/sciboz\/[A-Za-z0-9\/_\-.?=&%]*$/.test(n) && !n.includes('//') ? n : defaut;
}

/** Remplit <nav id="nav"> : liens des pages membres, page courante marquée aria-current, langue « fr » ou « en ». */
export function monterNav(actif, langue = 'fr') {
  const nav = document.getElementById('nav');
  if (!nav) return;
  nav.replaceChildren();
  for (const l of LIENS) {
    const a = document.createElement('a');
    a.href = l.href; a.textContent = l[langue] || l.fr;
    if (l.id === actif) a.setAttribute('aria-current', 'page');
    nav.append(a);
  }
}

/** Saison sportive : du 1er septembre au 31 août. saison(new Date('2026-12-10')) -> { debut: '2026-09-01', fin: '2027-08-31', libelle: '2026–2027' }. */
export function saison(d = new Date()) {
  const a = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1;
  return { debut: `${a}-09-01`, fin: `${a + 1}-08-31`, libelle: `${a}–${a + 1}` };
}

/** Notifications dans l'application (avenant du 10.12.2026) : bouton + pastille dans l'en-tête, panneau <dialog>.
 *  `sb` null = démonstration (3 notifications fictives en mémoire). Toute erreur reste silencieuse : la page n'est jamais bloquée. */
export function monterNotifications(sb, user, langue = 'fr') {
  const barre = document.querySelector('.app-barre');
  if (!barre || document.getElementById('nt-btn')) return;
  const T = langue === 'en'
    ? { b: 'Notifications', n: (n) => `${n} unread`, aucune: 'No notifications.', tout: 'Mark all as read', fermer: 'Close', voir: 'View the event', neuf: 'New' }
    : { b: 'Notifications', n: (n) => `${n} non lue${n > 1 ? 's' : ''}`, aucune: 'Aucune notification.', tout: 'Tout marquer comme lu', fermer: 'Fermer', voir: 'Voir l\'événement', neuf: 'Nouveau' };
  const h = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [n, v] of Object.entries(a)) if (v != null && v !== false) e.setAttribute(n, v === true ? '' : v); e.append(...k.filter((x) => x != null)); return e; };
  const pad = (n) => String(n).padStart(2, '0');
  const quand = (s) => { const d = new Date(s); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

  let liste = sb ? [] : [
    { id: 'n1', type: 'event_created', message: 'Membre A a ajouté l\'événement « Tournoi Exemple » (12.12.2026 – 14.12.2026).', event_id: 'e1', created_at: new Date(Date.now() - 3600e3).toISOString(), read_at: null },
    { id: 'n2', type: 'presence_changed', message: 'Membre B a indiqué que vous êtes présent à « Entraînement Exemple » (11.12.2026).', event_id: 'e2', created_at: new Date(Date.now() - 86400e3).toISOString(), read_at: null },
    { id: 'n3', type: 'event_deleted', message: 'Membre C a supprimé l\'événement « Rencontre Exemple » (01.12.2026).', event_id: null, created_at: new Date(Date.now() - 5 * 86400e3).toISOString(), read_at: new Date().toISOString() },
  ];
  const nonLues = () => liste.filter((n) => !n.read_at).length;

  const pastille = h('span', { class: 'nt-pastille app-cache', 'aria-hidden': 'true' });
  const annonce = h('span', { class: 'nt-sr', 'aria-live': 'polite' });
  const btn = h('button', { type: 'button', class: 'nt-btn', id: 'nt-btn', 'aria-haspopup': 'dialog' }, T.b, pastille, annonce);
  const ul = h('ul', { class: 'nt-liste' });
  const tout = h('button', { type: 'button', class: 'btn sec' }, T.tout);
  const dlg = h('dialog', { class: 'nt-panneau', 'aria-labelledby': 'nt-titre' },
    h('div', { class: 'nt-haut' }, h('h2', { id: 'nt-titre' }, T.b), h('button', { type: 'button', class: 'btn sec', 'aria-label': T.fermer }, T.fermer)),
    ul, h('div', { class: 'nt-pied' }, tout));
  dlg.querySelector('.nt-haut button').onclick = () => dlg.close();
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  const anchor = document.getElementById('logout');
  barre.insertBefore(btn, anchor && anchor.parentNode === barre ? anchor : null);
  document.body.append(dlg);

  const marquer = (ids) => { // ids null = toutes ; renvoie la promesse (jamais rejetée)
    const now = new Date().toISOString();
    liste.forEach((n) => { if (!n.read_at && (!ids || ids.includes(n.id))) n.read_at = now; });
    dessiner();
    return sb ? Promise.resolve(sb.rpc('sciboz_notifs_lues', { p_ids: ids })).catch(() => {}) : Promise.resolve();
  };
  let dernier = null;
  function dessiner() {
    const n = nonLues();
    pastille.textContent = n > 99 ? '99+' : String(n);
    pastille.classList.toggle('app-cache', !n);
    btn.setAttribute('aria-label', n ? `${T.b}, ${T.n(n)}` : T.b);
    if (dernier !== null && n !== dernier) annonce.textContent = n ? `${T.b} : ${T.n(n)}` : `${T.b} : 0`;
    dernier = n;
    tout.disabled = !n;
    ul.replaceChildren(...(liste.length ? liste.map((x) => {
      const lien = x.event_id && h('a', { href: `${RACINE}planning/?evenement=${encodeURIComponent(x.event_id)}` }, T.voir);
      if (lien) lien.addEventListener('click', (e) => {
        e.preventDefault();
        const aller = () => location.assign(lien.href);
        if (x.read_at) return aller();
        Promise.race([marquer([x.id]), new Promise((r) => setTimeout(r, 800))]).then(aller);
      });
      return h('li', { class: 'nt-item' + (x.read_at ? '' : ' neuf') },
        h('time', { datetime: x.created_at }, quand(x.created_at), x.read_at ? null : h('b', {}, ' · ' + T.neuf)),
        h('p', {}, x.message), lien || null);
    }) : [h('li', { class: 'nt-vide' }, T.aucune)]));
  }
  async function recharger() {
    if (!sb) return dessiner();
    try {
      const { data, error } = await sb.from('sciboz_notifications').select('id,type,message,event_id,created_at,read_at').order('created_at', { ascending: false }).limit(50);
      if (error || !data) return;
      liste = data; dessiner();
    } catch { /* silencieux */ }
  }
  tout.onclick = () => marquer(null);
  btn.onclick = () => { dlg.showModal(); recharger(); };
  dessiner();
  recharger();
  if (sb) {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') recharger(); });
    setInterval(() => { if (document.visibilityState === 'visible') recharger(); }, 60000);
  }
}
