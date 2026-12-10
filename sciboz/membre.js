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
