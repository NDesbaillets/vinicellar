// Calendrier public des compétitions (FR/EN selon <html lang>). Données : RPC sciboz_public_events (aucun joueur, aucune note interne).
(() => {
  const URL_BASE = 'https://ysdkbkujgbkrpjishttp.supabase.co';
  const KEY = 'sb_publishable_zh57QdYbqyr1dYqY-NsH7g_3hYb9rer'; // clé publishable : publique par conception
  const en = document.documentElement.lang === 'en';
  const T = en
    ? { ongoing: 'Ongoing', soon: 'Upcoming', done: 'Finished', results: 'See the results', none: 'No competition scheduled for now.', err: 'The schedule is unavailable. Please try again later.',
        place: ' in ', one: 'Competition on ', range: (a, b) => `Competition from ${a} to ${b}`, tail: ' Team Sciboz represents Curling Olympic Mulhouse.', copied: 'Link copied', copy: 'Copy link', locale: 'en-GB' }
    : { ongoing: 'En cours', soon: 'À venir', done: 'Terminé', results: 'Voir les résultats', none: 'Aucune compétition programmée pour le moment.', err: 'Le calendrier est indisponible. Réessayez plus tard.',
        place: ' à ', one: 'Compétition le ', range: (a, b) => `Compétition du ${a} au ${b}`, tail: ' Team Sciboz y représente le Curling Olympic Mulhouse.', copied: 'Lien copié', copy: 'Copier le lien', locale: 'fr-FR' };
  const ICS = `${URL_BASE}/functions/v1/sciboz-ics?public=1`;
  const fmt = (d) => d.split('-').reverse().join('.');
  const today = new Date().toISOString().slice(0, 10);
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };

  const sub = document.getElementById('abo');
  if (sub) {
    sub.href = ICS.replace('https://', 'webcal://');
    const b = document.getElementById('abo-copie');
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(ICS); b.textContent = T.copied; } catch { window.prompt('URL', ICS); }
      setTimeout(() => { b.textContent = T.copy; }, 2500);
    });
  }

  const box = document.getElementById('liste');
  const carte = (e) => {
    const etat = e.fin < today ? 'done' : e.debut <= today ? 'ongoing' : 'soon';
    const d = el('details', 'cal-ev cal-' + etat);
    const s = el('summary');
    s.append(el('span', 'cal-date', e.debut === e.fin ? fmt(e.debut) : `${fmt(e.debut)} – ${fmt(e.fin)}`), el('span', 'cal-titre', e.titre), el('span', 'cal-etat', T[etat === 'done' ? 'done' : etat === 'ongoing' ? 'ongoing' : 'soon']));
    d.append(s);
    const dates = e.debut === e.fin ? T.one + fmt(e.debut) : T.range(fmt(e.debut), fmt(e.fin));
    d.append(el('p', 'cal-desc', `${dates}${e.lieu ? T.place + e.lieu : ''}.${T.tail}`));
    if (e.debut <= today && /^https:\/\//.test(e.url_resultats || '')) {
      const a = el('a', 'pub-bouton', T.results); a.href = e.url_resultats; a.rel = 'noopener noreferrer'; a.target = '_blank';
      const w = el('p', 'cal-lien'); w.append(a); d.append(w);
    }
    return d;
  };
  fetch(`${URL_BASE}/rest/v1/rpc/sciboz_public_events`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: '{}' })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((rows) => {
      box.textContent = '';
<<<<<<< HEAD
      if (!rows.length || (box.dataset.max && !rows.some((e) => e.fin >= today))) { box.append(el('p', null, T.none)); return; }
      const a = rows.filter((e) => e.fin >= today), p = rows.filter((e) => e.fin < today).reverse();
      const max = +box.dataset.max;
      (max ? a.slice(0, max) : [...a, ...p]).forEach((e) => box.append(carte(e)));
=======
      if (!rows.length) { box.append(el('p', null, T.none)); return; }
      const a = rows.filter((e) => e.fin >= today), p = rows.filter((e) => e.fin < today).reverse();
      [...a, ...p].forEach((e) => box.append(carte(e)));
>>>>>>> origin/main
    })
    .catch(() => { box.textContent = T.err; });
})();
