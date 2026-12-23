// Admin : état et crédits des services externes (relevés de l'edge function api-suivi).
(async function () {
  const VC = window.VC;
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
  const ETATS = { ok: ["OK", "#2e7d32"], alerte: ["Alerte", "#c77700"], panne: ["Panne", "#b3261e"], inconnu: ["Inconnu", "#8a8a8a"] };

  async function load() {
    const [{ data, error }, { data: recharge, error: e2 }] = await Promise.all([
      sb.from("api_releves").select("*").order("created_at", { ascending: false }).limit(50),
      sb.from("api_recharge").select("montant_usd, le").maybeSingle(),
    ]);
    if (error || e2) return fail(error || e2);
    const row = ([id, [nom, usage, lien]]) => {
      const r = data.find((x) => x.service === id), [label, color] = ETATS[r?.etat || "inconnu"];
      return `<div class="member"><div style="flex:1"><b>${nom}</b> <small class="muted">${usage}</small><br>${esc(r?.detail || "Pas encore de relevé.")}
          ${r?.dernier_succes ? `<br><small class="faint">Dernier succès le ${date(r.dernier_succes.slice(0, 10))}</small>` : ""}</div>
        <div style="text-align:right"><b style="color:${color}">● ${label}</b><br><a href="${lien}" target="_blank" rel="noopener"><small>Facturation</small></a></div></div>`;
    };
    main.innerHTML = `<div class="page-head"><div><span class="eyebrow">Administration</span><h1>Services et crédits</h1></div></div>
      <div class="card"><p class="muted">${data[0] ? `Relevé du ${date(data[0].created_at.slice(0, 10))}. Un relevé par jour.` : "Aucun relevé."}</p>
        ${Object.entries(SERVICES).map(row).join("")}
        <div class="row"><button class="btn" id="refresh">Actualiser</button></div></div>
      <div class="card"><h3>Dernière recharge Claude</h3><p class="muted">Sert à estimer le solde restant.</p>
        <form class="row" id="recharge"><input name="montant" type="number" min="0" step="0.01" required placeholder="Montant en $" aria-label="Montant en dollars" value="${esc(recharge?.montant_usd ?? "")}">
          <input name="le" type="date" required aria-label="Date de la recharge" value="${esc(recharge?.le || "")}"><button class="btn ghost" type="submit">Enregistrer</button></form></div>`;
  }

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
