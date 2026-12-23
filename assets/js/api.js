// Admin : état et crédits des services externes (relevés de l'edge function api-suivi).
(async function () {
  const VC = window.VC;
  // Le relevé ne stocke que du texte (lib.ts de api-suivi) : on en relit les nombres.
  // shortcut: dépend de la formulation de lib.ts ; ajouter des colonnes numériques à api_releves si elle change souvent.
  VC.apiMesure = (d) => {
    let m = /^([\d.]+)( \$| crédits)? sur ([\d.]+)/.exec(d || "");
    if (m) return { valeur: +m[1], sur: +m[3], unite: m[2] || "" };
    m = /^Solde (-?[\d.]+) \$/.exec(d || "");
    return m ? { valeur: +m[1] } : null;
  };
  const { sb, $, esc, date, toast, fail } = VC;
  const ctx = await VC.boot("account");
  const main = $("#main");
  if (!ctx.profile.is_admin) { main.innerHTML = `<div class="empty"><p>Page réservée à l'administrateur.</p></div>`; return; }

  const SERVICES = {
    claude: ["Claude", "Caves, recettes, Eurêka, Sciboz, prix", "https://platform.claude.com/settings/billing"],
    gemini: ["Gemini", "Vidéos des réels, Sciboz", "https://aistudio.google.com/usage"],
    apify: ["Apify", "Lecture des réels Instagram", "https://console.apify.com/billing"],
    fal: ["fal.ai", "Détourage et photos de recettes", "https://fal.ai/dashboard/billing"],
    tavily: ["Tavily", "Recherche web Eurêka", "https://app.tavily.com"],
    maps: ["Google Maps", "Trajets Eurêka", "https://console.cloud.google.com/billing"],
    resend: ["Resend", "E-mails d'alerte", "https://resend.com/settings/billing"],
  };
  const ETATS = { ok: ["OK", "✓"], alerte: ["Alerte", "!"], panne: ["Panne", "✕"], inconnu: ["Inconnu", "?"] };
  const RANG = { inconnu: 0, ok: 1, alerte: 2, panne: 3 };
  const JOURS = 30;
  const jour = (d) => new Date(d).toLocaleDateString("sv-SE");    // AAAA-MM-JJ, heure locale
  const badge = (etat, texte = ETATS[etat][0]) => `<span class="api-badge ${etat}"><i aria-hidden="true">${ETATS[etat][1]}</i>${texte}</span>`;

  // Anneau : une proportion quand on en connaît une ; sinon un cercle pointillé à la couleur de l'état (rien de mesuré).
  const anneau = (etat, part, centre, legende) => `<div class="api-ring ${etat}">
      <svg viewBox="0 0 120 120" ${part === null ? 'aria-hidden="true"' : `role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(part * 100)}" aria-label="${esc(legende)}"`}>
        <circle class="fond" cx="60" cy="60" r="52"></circle>
        ${part === null ? `<circle class="vide" cx="60" cy="60" r="52"></circle>` : part ? `<circle class="arc" cx="60" cy="60" r="52" pathLength="100" style="--p:${Math.max(1.5, part * 100).toFixed(1)}"></circle>` : ""}
      </svg><b>${centre}</b></div><small class="muted">${legende}</small>`;
  const borne = (x) => Math.max(0, Math.min(1, x));

  function chiffres(id, r, recharge, releves) {
    const m = VC.apiMesure(r.detail);
    if (m?.sur) {
      const part = borne(m.valeur / m.sur), pct = Math.round(part * 100) || (m.valeur ? "<1" : 0);
      return anneau(r.etat, part, `${pct} %`, `${m.valeur}${m.unite} consommés sur ${m.sur}${m.unite}`);
    }
    if (m && (id === "claude" || id === "gemini")) {
      const ref = recharge?.montant_usd > 0 ? +recharge.montant_usd : null;
      return anneau(r.etat, ref ? borne(m.valeur / ref) : null, `${m.valeur.toFixed(2)} $`, ref ? `restant (estimé) sur ${ref} $` : "restant (estimé)");
    }
    if (m) {
      // Sans montant de recharge : la référence est le plus haut solde relevé sur la période.
      const max = Math.max(m.valeur, ...releves.map((x) => VC.apiMesure(x.detail)?.valeur || 0));
      return anneau(r.etat, max > 0 ? borne(m.valeur / max) : 0, `${m.valeur.toFixed(2)} $`,
        `≈ ${Math.max(0, Math.floor(m.valeur / .018))} détourages · anneau : part du plus haut solde sur 30 jours`);
    }
    return anneau(r.etat, null, ETATS[r.etat][1], esc(r.detail));
  }

  // Un trait par jour (le pire état du jour) ; la hauteur double la couleur, pour les daltoniens.
  function historique(releves) {
    const parJour = new Map();
    for (const r of releves) { const j = jour(r.created_at); if (!parJour.has(j) || RANG[r.etat] > RANG[parJour.get(j).etat]) parJour.set(j, r); }
    return `<div class="api-histo">${Array.from({ length: JOURS }, (_, i) => {
      const j = jour(Date.now() - (JOURS - 1 - i) * 864e5), r = parJour.get(j);
      if (!r) return `<span title="${date(j)} : pas de relevé"></span>`;
      const t = `${date(j)} : ${ETATS[r.etat][0]}. ${r.detail}`;
      return `<button type="button" class="${r.etat}" title="${esc(t)}" aria-label="${esc(t)}"></button>`;
    }).join("")}</div><small class="faint api-note">30 derniers jours</small>`;
  }

  async function load() {
    const [{ data, error }, { data: soldes, error: e2 }] = await Promise.all([
      sb.from("api_releves").select("*").gte("created_at", new Date(Date.now() - JOURS * 864e5).toISOString()).order("created_at", { ascending: false }).limit(1000),
      sb.from("api_soldes").select("service, montant_usd"),
    ]);
    if (error || e2) return fail(error || e2);
    const derniers = Object.keys(SERVICES).map((id) => data.find((x) => x.service === id) || { service: id, etat: "inconnu", detail: "Pas encore de relevé." });
    const nb = (etat) => derniers.filter((r) => r.etat === etat).length;
    const carte = (r) => {
      const [nom, usage, lien] = SERVICES[r.service];
      return `<article class="card api-card"><header><div><h3>${nom}</h3><small class="muted">${usage}</small></div>${badge(r.etat)}</header>
        <div class="api-jauge">${chiffres(r.service, r, soldes.find((x) => x.service === r.service), data.filter((x) => x.service === r.service))}</div>
        <div>${historique(data.filter((x) => x.service === r.service))}</div>
        <footer><small class="faint">${r.dernier_succes ? `Dernier succès le ${date(jour(r.dernier_succes))}` : ""}</small><a href="${lien}" target="_blank" rel="noopener"><small>Facturation</small></a></footer></article>`;
    };
    main.innerHTML = `<div class="page-head"><div><span class="eyebrow">Administration</span><h1>Services et crédits</h1>
        <p class="muted">${data[0] ? `Relevé du ${date(jour(data[0].created_at))}. Un relevé par jour.` : "Aucun relevé."}</p></div>
        <button class="btn" id="refresh">Actualiser</button></div>
      <div class="api-tiles">${Object.keys(ETATS).filter((e) => e === "ok" || nb(e)).map((e) => `<div class="card"><b>${nb(e)}</b>${badge(e)}</div>`).join("")}</div>
      <div class="api-grid">${derniers.map(carte).join("")}</div>
      <div class="card"><h3>Soldes Claude et Gemini</h3><p class="muted">Après une recharge, saisir le solde affiché dans la console : l'estimation repart de là.</p>
        ${["claude", "gemini"].map((id) => `<form class="row solde" data-service="${id}"><input name="montant" type="number" min="0" step="0.01" required placeholder="Solde ${SERVICES[id][0]} en $" aria-label="Solde ${SERVICES[id][0]} en dollars" value="${esc(soldes.find((x) => x.service === id)?.montant_usd ?? "")}"><button class="btn ghost" type="submit">${SERVICES[id][0]} : enregistrer</button></form>`).join("")}</div>`;
  }

  // Toucher un trait de l'historique affiche son détail (les infobulles n'existent pas au doigt).
  main.addEventListener("click", (e) => {
    const b = e.target.closest(".api-histo button");
    if (b) b.closest("div").parentElement.querySelector(".api-note").textContent = b.title;
  });

  main.addEventListener("click", async (e) => {
    const b = e.target.closest("#refresh");
    if (!b) return;
    b.disabled = true;
    const { error } = await sb.functions.invoke("api-suivi", { body: {} });
    if (error) { b.disabled = false; return fail(error, "Relevé impossible."); }
    load();
  });
  main.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const { error } = await sb.from("api_soldes").upsert({ service: f.dataset.service, montant_usd: Number(f.montant.value), le: new Date().toISOString() });
    if (error) return fail(error, "Enregistrement impossible.");
    toast("Solde enregistré. Actualiser pour recalculer.");
  });
  load();
})();
