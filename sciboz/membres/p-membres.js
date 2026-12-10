// TEAM SCIBOZ : connexion des membres. Client et session : creerClient() (storageKey « sciboz-auth »).
import { creerClient, destination } from '/sciboz/membre.js';

const $ = (s) => document.querySelector(s);
const sb = creerClient();
const dire = (el, t, kind) => { el.textContent = t || ''; el.classList.toggle('erreur', kind === 'erreur'); };

async function init() {
  if (!sb) return dire($('#msg'), 'Le service n\'est pas disponible pour le moment.', 'erreur');
  try {
    const { data } = await sb.auth.getSession();
    if (data.session) location.replace(destination());
  } catch (e) { console.error(e); }
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, msg = $('#msg');
  if (!sb) return dire(msg, 'Le service n\'est pas disponible pour le moment.', 'erreur');
  if (!f.email.value.trim() || !f.password.value) return dire(msg, 'Renseignez votre adresse e-mail et votre mot de passe.', 'erreur');
  const btn = f.querySelector('button'); btn.disabled = true; dire(msg, 'Connexion…');
  try {
    const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
    if (error) return dire(msg, error.status === 429 ? 'Trop de tentatives. Patientez quelques minutes.' : error.status >= 500 || !error.status ? 'Connexion impossible pour le moment. Réessayez.' : 'Adresse e-mail ou mot de passe incorrect.', 'erreur');
    location.replace(destination());
  } catch (err) { console.error(err); dire(msg, 'Connexion impossible. Vérifiez votre réseau et réessayez.', 'erreur'); }
  finally { btn.disabled = false; }
});

$('#btn-oubli').addEventListener('click', () => {
  const v = $('#vue-oubli'), ouvert = v.classList.toggle('app-cache') === false;
  $('#btn-oubli').setAttribute('aria-expanded', String(ouvert));
  if (ouvert) { $('#oubli-form').email.value = $('#login-form').email.value; $('#oubli-form').email.focus(); }
});

$('#oubli-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, msg = $('#msg-oubli'), email = f.email.value.trim();
  if (!sb) return dire(msg, 'Le service n\'est pas disponible pour le moment.', 'erreur');
  if (!/^\S+@\S+\.\S+$/.test(email)) return dire(msg, 'Saisissez une adresse e-mail valide.', 'erreur');
  f.querySelector('button').disabled = true;
  try { await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/sciboz/nouveau-mot-de-passe.html' }); } catch (err) { console.error(err); }
  // Message neutre : identique que l'adresse soit connue ou non (et même en cas d'échec d'envoi).
  dire(msg, 'Si cette adresse correspond à un compte, un lien de réinitialisation vient d\'être envoyé. Pensez à vérifier vos courriers indésirables.');
  setTimeout(() => { f.querySelector('button').disabled = false; }, 30000);
});

init();
