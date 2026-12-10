// Dictée vocale : bouton micro sous un <textarea>. Web Speech API du navigateur (Chrome, Edge, Safari) ; absent ailleurs, le bouton n'apparaît pas.
// shortcut: reconnaissance du navigateur (audio traité par le fournisseur du navigateur), pas de repli serveur ; à remplacer par une edge function Gemini si Firefox ou la précision des noms propres posent problème.
export function monterDictee(ta, langue = 'fr-FR') {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR || !ta) return;
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'btn sec dictee'; btn.setAttribute('aria-pressed', 'false');
  const etat = document.createElement('p');
  etat.className = 'app-msg'; etat.setAttribute('role', 'status'); etat.setAttribute('aria-live', 'polite');
  const lib = (actif) => { btn.textContent = actif ? 'Arrêter la dictée' : 'Dicter'; btn.setAttribute('aria-pressed', String(actif)); };
  lib(false);
  (ta.closest('label') || ta).after(btn, etat);

  let rec = null, base = '';
  const arreter = () => { if (rec) rec.stop(); };
  btn.onclick = () => {
    if (rec) return arreter();
    etat.textContent = '';
    rec = new SR(); rec.lang = langue; rec.continuous = true; rec.interimResults = true;
    base = ta.value && !/\s$/.test(ta.value) ? ta.value + ' ' : ta.value;
    rec.onresult = (e) => {
      let fini = '', prov = '';
      for (const r of e.results) (r.isFinal ? (fini += r[0].transcript) : (prov += r[0].transcript));
      ta.value = base + fini + prov;
      if (!prov) base = base + fini;                                   // un segment terminé devient définitif
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    };
    rec.onerror = (e) => {
      etat.textContent = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Micro refusé : autorisez-le dans le navigateur.'
        : e.error === 'no-speech' ? 'Aucune voix détectée.' : e.error === 'aborted' ? '' : 'La dictée a échoué. Réessayez.';
    };
    rec.onend = () => { rec = null; lib(false); };
    try { rec.start(); lib(true); } catch { rec = null; etat.textContent = 'La dictée n\'a pas pu démarrer.'; }
  };
}
