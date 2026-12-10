// TEAM SCIBOZ : nouveau mot de passe après le lien de réinitialisation. Modèle : /nouveau-mot-de-passe.html de Vinicellar.
// Le client (detectSessionInUrl) transforme le lien en session de récupération ; sans session, le lien est invalide ou expiré.
import { creerClient, RACINE } from '/sciboz/membre.js';

const $ = (s) => document.querySelector(s);
const sb = creerClient();
const msg = $('#msg');
const dire = (t, kind) => { msg.textContent = t; msg.classList.toggle('erreur', kind === 'erreur'); msg.classList.toggle('ok', kind === 'ok'); };
const LIEN_KO = 'Ce lien est invalide ou a expiré. Demandez-en un nouveau avec « Mot de passe oublié » sur la page de connexion.';
let recuperation = false;

if (sb) {
  sb.auth.onAuthStateChange((evt) => { if (evt === 'PASSWORD_RECOVERY') recuperation = true; });
  (async () => {
    try {
      const qs = new URLSearchParams(location.search);
      if (qs.get('token_hash')) await sb.auth.verifyOtp({ token_hash: qs.get('token_hash'), type: qs.get('type') || 'recovery' }).catch(() => null);
      const { data } = await sb.auth.getSession();
      if (location.search) history.replaceState(null, '', location.pathname);
      if (!data.session && !recuperation) dire(LIEN_KO, 'erreur');
    } catch (e) { console.error(e); }
  })();
} else dire('Le service n\'est pas disponible pour le moment.', 'erreur');

$('#reset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  if (!sb) return;
  if (f.password.value.length < 10) return dire('Le mot de passe doit comporter au moins 10 caractères.', 'erreur');
  if (f.password.value !== f.confirm.value) return dire('Les deux mots de passe ne correspondent pas.', 'erreur');
  const btn = f.querySelector('button'); btn.disabled = true;
  try {
    const { data } = await sb.auth.getSession();
    if (!data.session) return dire(LIEN_KO, 'erreur');
    const { error } = await sb.auth.updateUser({ password: f.password.value });
    if (error) return dire(/different from the old|same/i.test(error.message || '') ? 'Choisissez un mot de passe différent de l\'ancien.' : 'Le mot de passe n\'a pas pu être modifié. Réessayez.', 'erreur');
    dire('Mot de passe modifié. Redirection vers la connexion…', 'ok');
    await sb.auth.signOut();
    setTimeout(() => location.replace(RACINE + 'membres/'), 1500);
  } catch (err) { console.error(err); dire('Le mot de passe n\'a pas pu être modifié. Réessayez.', 'erreur'); }
  finally { btn.disabled = false; }
});
