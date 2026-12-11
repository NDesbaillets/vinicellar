// TEAM SCIBOZ : Mon compte (profil, mot de passe, flux agenda). ?demo=1 : tout en mémoire, sans connexion.
import { exigerMembre, monterNav, monterNotifications } from '/sciboz/membre.js';

const $ = (s) => document.querySelector(s);
const demo = new URLSearchParams(location.search).get('demo') === '1';
const msg = (id, t, erreur = false) => { const e = $(id); e.textContent = t || ''; e.classList.toggle('erreur', erreur); };
let sb = null, jeton = null;

async function copier(el, m) {
  try { await navigator.clipboard.writeText(el.value); } catch { el.focus(); el.select(); if (!document.execCommand?.('copy')) return msg(m, 'Copie impossible : sélectionnez le lien et copiez-le à la main.', true); }
  msg(m, 'Lien copié.');
}

function afficherFlux(token) {
  const cfg = window.VC_CONFIG || {};
  const url = `${cfg.supabaseUrl || 'https://exemple.supabase.co'}/functions/v1/sciboz-ics?t=${encodeURIComponent(token)}`;
  $('#flux-url').value = url;
  $('#flux-copier').disabled = false; $('#flux-renouveler').disabled = false;
  const w = $('#flux-webcal'); w.href = url.replace(/^https:/, 'webcal:'); w.removeAttribute('aria-disabled');
  const moi = url + '&vue=moi';
  $('#flux-url-moi').value = moi; $('#flux-copier-moi').disabled = false;
  const w2 = $('#flux-webcal-moi'); w2.href = moi.replace(/^https:/, 'webcal:'); w2.removeAttribute('aria-disabled');
}

async function deconnexion() {
  if (demo) return;
  await sb.auth.signOut(); location.replace('/sciboz/membres/');
}

async function init() {
  monterNav('compte');
  let membre = { prenom: '', nom: '', telephone: '', langue: 'fr', poste: '' }, email = '';
  if (demo) {
    $('#bandeau-demo').classList.remove('app-cache');
    membre = { prenom: 'Membre', nom: 'Exemple', telephone: '', langue: 'fr', poste: 'Joueur' }; email = 'membre@exemple.invalid';
    jeton = 'demo' + '0'.repeat(60);
  } else {
    try {
      const s = await exigerMembre();
      if (!s) { $('#etat').textContent = 'Accès réservé à l\'équipe, ou service momentanément indisponible.'; return; }
      sb = s.sb; membre = s.membre; email = s.user.email || '';
      const { data, error } = await sb.rpc('sciboz_flux_token');
      jeton = error ? null : data;
    } catch (e) { console.error(e); $('#etat').textContent = 'Le compte n\'a pas pu être chargé. Vérifiez votre réseau et réessayez.'; return; }
  }
  $('#etat').classList.add('app-cache'); $('#vue-app').classList.remove('app-cache');
  monterNotifications(demo ? null : sb, { id: 'demo' }, membre.langue === 'en' ? 'en' : 'fr');
  $('#email').value = email; $('#poste').value = membre.poste || '—';
  const f = $('#f-profil');
  f.prenom.value = membre.prenom || ''; f.nom.value = membre.nom || ''; f.telephone.value = membre.telephone || ''; f.langue.value = membre.langue === 'en' ? 'en' : 'fr';
  if (jeton) afficherFlux(jeton); else msg('#m-flux', 'Le lien du calendrier est indisponible pour le moment.', true);
  $('#flux-url').addEventListener('focus', (e) => e.target.select());
  $('#flux-url-moi').addEventListener('focus', (e) => e.target.select());
  $('#flux-copier-moi').onclick = () => copier($('#flux-url-moi'), '#m-flux');

  f.addEventListener('submit', async (e) => {
    e.preventDefault(); msg('#m-profil', '');
    if (!demo) {
      const { error } = await sb.rpc('sciboz_mon_profil_maj', { p_prenom: f.prenom.value.trim(), p_nom: f.nom.value.trim(), p_telephone: f.telephone.value.trim(), p_langue: f.langue.value });
      if (error) return msg('#m-profil', 'Le profil n\'a pas pu être enregistré. Réessayez.', true);
    }
    msg('#m-profil', 'Profil enregistré.');
  });

  const g = $('#f-mdp');
  g.addEventListener('submit', async (e) => {
    e.preventDefault(); msg('#m-mdp', '');
    if (g.mdp.value.length < 10) return msg('#m-mdp', 'Le mot de passe doit contenir au moins 10 caractères.', true);
    if (g.mdp.value !== g.conf.value) return msg('#m-mdp', 'Les deux mots de passe ne sont pas identiques.', true);
    if (!demo) {
      const { error } = await sb.auth.updateUser({ password: g.mdp.value });
      if (error) return msg('#m-mdp', 'Le mot de passe n\'a pas pu être changé. Reconnectez-vous puis réessayez.', true);
    }
    g.reset(); msg('#m-mdp', 'Mot de passe modifié.');
  });

  $('#flux-copier').onclick = () => copier($('#flux-url'), '#m-flux');
  $('#flux-renouveler').onclick = () => { $('#flux-confirme').classList.remove('app-cache'); $('#flux-oui').focus(); };
  $('#flux-non').onclick = () => { $('#flux-confirme').classList.add('app-cache'); $('#flux-renouveler').focus(); };
  $('#flux-oui').onclick = async () => {
    msg('#m-flux', '');
    let t = 'demo' + Math.random().toString(16).slice(2).padEnd(60, '1').slice(0, 60);
    if (!demo) {
      const { data, error } = await sb.rpc('sciboz_flux_token_renouveler');
      if (error || !data) return msg('#m-flux', 'Le lien n\'a pas pu être renouvelé. Réessayez.', true);
      t = data;
    }
    afficherFlux(t); $('#flux-confirme').classList.add('app-cache'); $('#flux-renouveler').focus();
    msg('#m-flux', 'Nouveau lien créé. L\'ancien ne fonctionne plus.');
  };
  $('#logout').onclick = $('#logout2').onclick = deconnexion;
  if (!demo) monterPush();
}

// Notifications push : même clé VAPID publique que Vinicellar et ARÔMES ; abonnement enregistré par la RPC sciboz_push_subscribe.
const VAPID_PUBLIC = 'BBkHgMDBgJTiHVrdDKjRY7SZCxJMSr3NRcdD0BPxrp9hY0YwtY629J6FobuCvam-WQ06ux1xkDhjEwKXs2coOq4';
const b64 = (v) => Uint8Array.from(atob((v + '='.repeat((4 - v.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function monterPush() {
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return;
  const btn = $('#push-btn');
  try { await navigator.serviceWorker.register('/sciboz/sw.js', { scope: '/sciboz/' }); } catch (e) { console.error(e); return; }
  const reg = await navigator.serviceWorker.ready;
  $('#bloc-push').classList.remove('app-cache');
  const maj = async () => {
    const sub = await reg.pushManager.getSubscription();
    btn.textContent = sub ? 'Désactiver les notifications' : 'Activer les notifications';
    // Rattache l'abonnement existant au compte courant (idempotent).
    if (sub && Notification.permission === 'granted') { const j = sub.toJSON(); sb.rpc('sciboz_push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }).then(() => {}, () => {}); }
    return sub;
  };
  await maj();
  btn.onclick = async () => {
    msg('#m-push', '');
    try {
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        const { error } = await sb.from('sciboz_push_subscriptions').delete().eq('endpoint', sub.endpoint);
        if (error) throw error;
        await sub.unsubscribe().catch(() => {}); await maj(); return msg('#m-push', 'Notifications désactivées sur cet appareil.');
      }
      if (await Notification.requestPermission() !== 'granted') return msg('#m-push', 'Autorisation refusée : activez-la dans les réglages du navigateur ou du téléphone.', true);
      const n = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID_PUBLIC) });
      const j = n.toJSON();
      const { error } = await sb.rpc('sciboz_push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
      if (error) throw error;
      await maj(); msg('#m-push', 'Notifications activées sur cet appareil.');
    } catch (e) { console.error(e); msg('#m-push', 'L\'opération a échoué. Réessayez.', true); }
  };
}
init();
