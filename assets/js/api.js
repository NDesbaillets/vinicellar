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

  function chiffres(id, r, recharge) {
    const m = VC.apiMesure(r.detail);
    if (m?.sur) {
      const part = Math.min(1, m.valeur / m.sur), pct = Math.round(part * 100);
      return jauge(`${m.valeur}${m.unite}`, `sur ${m.sur}${m.unite} · ${pct || (m.valeur ? "<1" : 0)} % consommé`, part, r.etat);
    }
    if (m) {
      const note = id === "fal" ? `≈ ${Math.max(0, Math.floor(m.valeur / .018))} détourages` : "restant (estimé)";
      return id === "claude" && recharge?.montant_usd > 0
        ? jauge(`${m.valeur.toFixed(2)} $`, `${note} sur ${recharge.montant_usd} $`, Math.max(0, Math.min(1, m.valeur / recharge.montant_usd)), r.etat)
        : `<div class="api-val">${m.valeur.toFixed(2)} $</div><small class="muted">${note}</small>`;
    }
    return `<p class="api-detail">${esc(r.detail)}</p>`;
  }
  const jauge = (valeur, legende, part, etat) => `<div class="api-val">${valeur}</div>
    <div class="api-meter ${etat}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(part * 100)}" aria-label="${esc(legende)}"><i style="width:${part ? Math.max(2, part * 100) : 0}%"></i></div><small class="muted">${legende}</small>`;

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
    const [{ data, error }, { data: recharge, error: e2 }] = await Promise.all([
      sb.from("api_releves").select("*").gte("created_at", new Date(Date.now() - JOURS * 864e5).toISOString()).order("created_at", { ascending: false }).limit(1000),
      sb.from("api_recharge").select("montant_usd, le").maybeSingle(),
    ]);
    if (error || e2) return fail(error || e2);
    const derniers = Object.keys(SERVICES).map((id) => data.find((x) => x.service === id) || { service: id, etat: "inconnu", detail: "Pas encore de relevé." });
    const nb = (etat) => derniers.filter((r) => r.etat === etat).length;
    const carte = (r) => {
      const [nom, usage, lien] = SERVICES[r.service];
      return `<article class="card api-card"><header><div><h3>${nom}</h3><small class="muted">${usage}</small></div>${badge(r.etat)}</header>
        <div>${chiffres(r.service, r, recharge)}</div>
        <div>${historique(data.filter((x) => x.service === r.service))}</div>
        <footer><small class="faint">${r.dernier_succes ? `Dernier succès le ${date(jour(r.dernier_succes))}` : ""}</small><a href="${lien}" target="_blank" rel="noopener"><small>Facturation</small></a></footer></article>`;
    };
    main.innerHTML = `<div class="page-head"><div><span class="eyebrow">Administration</span><h1>Services et crédits</h1>
        <p class="muted">${data[0] ? `Relevé du ${date(jour(data[0].created_at))}. Un relevé par jour.` : "Aucun relevé."}</p></div>
        <button class="btn" id="refresh">Actualiser</button></div>
      <div class="api-tiles">${Object.keys(ETATS).filter((e) => e === "ok" || nb(e)).map((e) => `<div class="card"><b>${nb(e)}</b>${badge(e)}</div>`).join("")}</div>
      <div class="api-grid">${derniers.map(carte).join("")}</div>
      <div class="card"><h3>Dernière recharge Claude</h3><p class="muted">Sert à estimer le solde restant.</p>
        <form class="row" id="recharge"><input name="montant" type="number" min="0" step="0.01" required placeholder="Montant en $" aria-label="Montant en dollars" value="${esc(recharge?.montant_usd ?? "")}">
          <input name="le" type="date" required aria-label="Date de la recharge" value="${esc(recharge?.le || "")}"><button class="btn ghost" type="submit">Enregistrer</button></form></div>`;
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
    const { error } = await sb.from("api_recharge").upsert({ id: true, montant_usd: Number(f.montant.value), le: f.le.value });
    if (error) return fail(error, "Enregistrement impossible.");
    toast("Recharge enregistrée.");
  });
  load();
})();
