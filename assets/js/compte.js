// Mon compte : identité, devise, mot de passe, export de la cave, déconnexion.
(async function () {
  const VC = window.VC;
  const { sb, $, esc, I, toast, fail, CURRENCIES, CATEGORY, STYLE } = VC;
  const ctx = await VC.boot("account");
  const main = $("#main");
  const p = ctx.profile;
  const msg = (f, text, kind) => { const o = f.querySelector(".form-msg"); o.textContent = text; o.className = "form-msg" + (kind ? " " + kind : ""); };

  main.innerHTML = `<div class="page-head"><div><span class="eyebrow">${esc(ctx.user.email)}</span><h1>Mon compte</h1></div></div>
    <form class="card" id="profile" novalidate><h3>Profil</h3>
      <div class="grid2"><label>Prénom<input name="first_name" value="${esc(p.first_name || "")}" maxlength="80"></label><label>Nom<input name="last_name" value="${esc(p.last_name || "")}" maxlength="80"></label>
      <label>Devise par défaut<select name="currency">${CURRENCIES.map((c) => `<option${c === p.currency ? " selected" : ""}>${c}</option>`).join("")}</select></label></div>
      <div class="row" style="margin-top:16px"><button class="btn" type="submit">Enregistrer</button></div><p class="form-msg" role="status"></p></form>
    <form class="card" id="password" novalidate><h3>Mot de passe</h3>
      <div class="grid2"><label>Mot de passe actuel<input type="password" name="current" autocomplete="current-password"></label><span></span>
      <label>Nouveau mot de passe (10 caractères minimum)<input type="password" name="password" autocomplete="new-password" minlength="10"></label>
      <label>Confirmer<input type="password" name="confirm" autocomplete="new-password"></label></div>
      <div class="row" style="margin-top:16px"><button class="btn" type="submit">Changer le mot de passe</button></div><p class="form-msg" role="status"></p></form>
    <div class="card"><h3>Mes données</h3>
      <p class="muted">Export de toute la cave au format du modèle d'import (une ligne par vin et par cave), lisible dans Excel ou Numbers et réimportable tel quel.</p>
      <div class="row"><button class="btn ghost" id="export">${I.download}Exporter la cave (.xlsx)</button><a class="btn ghost" href="/app/importer.html">Importer un tableau</a><button class="btn ghost" id="export-j">${I.download}Exporter le journal (.csv)</button></div>
      <p class="faint" style="margin:14px 0 0;font-size:var(--fs-2)">Analyses d'étiquettes ces dernières 24 h : <span id="quota">…</span></p></div>
    <div class="card"><h3>Fond des aperçus</h3><p class="muted">Derrière les visuels de bouteilles, dans la cave et les fiches. Modifiable à tout moment, sans refaire les visuels. Suit votre compte sur tous vos appareils.</p>
      <div class="bg-choices" id="visual-bg">${[["white", "Blanc", "#fff"], ["ivory", "Ivoire", "#f3efe7"], ["none", "Aucun", "repeating-conic-gradient(var(--sunk) 0 25%, var(--card) 0 50%) 0 0 / 12px 12px"]].map(([k, l, bg]) => `<button type="button" class="bg-choice" data-bg="${k}" aria-pressed="${VC.getVisualBg() === k}"><i style="background:${bg}"></i>${l}</button>`).join("")}</div></div>
    <div class="card" id="prix-card"><h3>Alertes de prix</h3><p class="muted">Pour les vins surveillés depuis les Envies et les Vins passés : prix cible atteint, baisse, promotion, retour en stock. Les prix sont relus chaque nuit.</p>
      <div class="px-prefs">
        <div class="px-pref"><div><b>Notifications sur cet appareil</b><small id="push-state">…</small></div><button class="btn ghost" id="push-btn" type="button">Activer</button></div>
        <label class="px-pref"><div><b>Notifications</b><small>Sur les appareils où elles sont activées.</small></div><input type="checkbox" id="pref-push"></label>
        <label class="px-pref"><div><b>E-mail</b><small>Un récapitulatif à l'adresse du compte.</small></div><input type="checkbox" id="pref-email"></label>
        <label class="px-pref"><div><b>Baisse signalée à partir de</b><small>Par rapport au prix habituel des 60 derniers jours.</small></div><select id="pref-drop">${[10, 15, 20, 25, 30].map((n) => `<option value="${n}">−${n} %</option>`).join("")}</select></label>
      </div>
      <div class="field-label" style="margin-top:16px">Sites consultés <small class="faint">(le site du producteur l'est toujours)</small></div>
      <ul class="px-sites" id="px-sites"></ul>
      <form class="px-add" id="px-add" novalidate><input name="name" maxlength="80" placeholder="Nom, ex. Cave du village" aria-label="Nom du site"><input name="domain" maxlength="120" placeholder="exemple.ch" aria-label="Adresse du site" autocapitalize="none" autocomplete="off"><button class="btn ghost" type="submit">${I.plus}Ajouter</button></form>
      <p class="hint" id="px-usage"></p>
      <div class="row"><button class="btn quiet" id="px-test" type="button">Envoyer une alerte de test</button></div></div>
    <div class="card"><h3>Tableau de la fiche</h3><p class="muted">Les informations affichées sous le stock, dans chaque fiche. Cochez, puis montez ou descendez.</p>
      <ol class="rows-pref" id="rows-pref"></ol><div class="row"><button class="btn" id="rows-save">${I.check}Enregistrer</button><button class="btn quiet" id="rows-reset">Revenir au choix par défaut</button></div></div>
    <div class="card"><h3>Caves et partage</h3><p class="muted">Créer, renommer ou supprimer une cave ; inviter votre conjoint ou votre famille.</p><a class="btn ghost" href="/app/caves.html">${I.share}Gérer les caves et le partage</a></div>
    ${p.is_admin ? `<div class="card"><h3>Administration</h3><p class="muted">Valider les demandes d'invitation.</p><a class="btn ghost" href="/app/admin.html">Demandes d'invitation<span id="req-n"></span></a> <a class="btn ghost" href="/app/api.html">Services et crédits</a></div>` : ""}
    <div class="card"><h3>Session</h3><div class="row"><button class="btn ghost" id="logout">${I.out}Se déconnecter</button><button class="btn ghost" id="logout-all">Se déconnecter de tous les appareils</button></div></div>`;

  if (p.is_admin) sb.from("access_requests").select("id", { count: "exact", head: true }).eq("status", "pending")
    .then(({ count }) => { if (count) $("#req-n").textContent = ` (${count})`; });
  sb.from("ai_calls").select("id", { count: "exact", head: true }).gte("created_at", new Date(Date.now() - 864e5).toISOString())
    .then(({ count }) => ($("#quota").textContent = count ?? 0));

  // Lignes du tableau de la fiche : cochées d'abord, dans l'ordre choisi, puis les autres.
  let rowsSel = VC.ficheRows(p);
  const drawRows = () => {
    const all = [...rowsSel, ...Object.keys(VC.FICHE_ROWS).filter((k) => !rowsSel.includes(k))];
    $("#rows-pref").innerHTML = all.map((k) => { const on = rowsSel.includes(k), i = rowsSel.indexOf(k);
      return `<li${on ? "" : ' class="off"'}><label><input type="checkbox" data-k="${k}"${on ? " checked" : ""}>${VC.FICHE_ROWS[k].label}</label>
        ${on ? `<button type="button" class="icon-btn" data-up="${k}" aria-label="Monter ${VC.FICHE_ROWS[k].label}"${i ? "" : " disabled"}>↑</button><button type="button" class="icon-btn" data-down="${k}" aria-label="Descendre ${VC.FICHE_ROWS[k].label}"${i < rowsSel.length - 1 ? "" : " disabled"}>↓</button>` : ""}</li>`; }).join("");
  };
  drawRows();
  $("#rows-pref").addEventListener("change", (e) => { const k = e.target.dataset.k; if (!k) return; rowsSel = e.target.checked ? [...rowsSel, k] : rowsSel.filter((x) => x !== k); drawRows(); });
  $("#rows-pref").addEventListener("click", (e) => {
    const b = e.target.closest("[data-up],[data-down]"); if (!b) return;
    const k = b.dataset.up || b.dataset.down, i = rowsSel.indexOf(k), j = b.dataset.up ? i - 1 : i + 1;
    [rowsSel[i], rowsSel[j]] = [rowsSel[j], rowsSel[i]]; drawRows();
    $(`#rows-pref [data-${b.dataset.up ? "up" : "down"}="${k}"]`)?.focus();
  });
  $("#rows-reset").addEventListener("click", () => { rowsSel = [...VC.FICHE_DEFAULT]; drawRows(); });
  $("#rows-save").addEventListener("click", async () => {
    const same = rowsSel.join() === VC.FICHE_DEFAULT.join();
    const { error } = await sb.from("profiles").update({ fiche_rows: same ? null : rowsSel }).eq("id", ctx.user.id);
    if (error) return fail(error);
    p.fiche_rows = same ? null : rowsSel; toast("Tableau de la fiche enregistré.");
  });

  // Alertes de prix : réglages, sites, notifications sur cet appareil.
  async function prixCard() {
    await VC.Prix.ensureSites();
    const [{ data: prefs }, { data: sites }, { data: use }] = await Promise.all([
      sb.from("watch_prefs").select("*").maybeSingle(),
      sb.from("watch_sites").select("*").order("builtin", { ascending: false }).order("name"),
      sb.from("watch_usage").select("cost_chf").eq("month", new Date().toISOString().slice(0, 7) + "-01").maybeSingle(),
    ]);
    $("#pref-push").checked = !!prefs?.notify_push; $("#pref-email").checked = !!prefs?.notify_email; $("#pref-drop").value = String(prefs?.drop_pct || 15);
    $("#px-sites").innerHTML = (sites || []).map((x) => `<li><label><input type="checkbox" data-site="${x.id}"${x.enabled ? " checked" : ""}>${esc(x.name)} <small class="faint">${esc(x.domain)}</small></label>${x.builtin ? "" : `<button class="icon-btn" type="button" data-site-del="${x.id}" aria-label="Retirer ${esc(x.name)}">${I.x}</button>`}</li>`).join("");
    $("#px-usage").textContent = `Recherches de pages ce mois : CHF ${Number(use?.cost_chf || 0).toFixed(2)} sur 2.00. Les relevés de prix de la nuit ne coûtent rien.`;
    const st = await VC.Prix.pushState();
    $("#push-state").textContent = { on: "Activées sur cet appareil.", off: "Pas encore activées sur cet appareil.", denied: "Refusées : autorisez-les dans les réglages de l'appareil.", unsupported: /iPhone|iPad/.test(navigator.userAgent) && !VC.standalone ? "Sur iPhone : ouvrez Vinicellar depuis l'écran d'accueil." : "Non disponibles dans ce navigateur." }[st];
    $("#push-btn").textContent = st === "on" ? "Désactiver" : "Activer";
    $("#push-btn").disabled = st === "denied" || (st === "unsupported");
  }
  const savePref = async (patch) => { const { error } = await sb.from("watch_prefs").upsert({ user_id: ctx.user.id, ...patch, updated_at: new Date().toISOString() }); if (error) fail(error); else toast("Réglage enregistré."); };
  $("#pref-push").addEventListener("change", (e) => savePref({ notify_push: e.target.checked }));
  $("#pref-email").addEventListener("change", (e) => savePref({ notify_email: e.target.checked }));
  $("#pref-drop").addEventListener("change", (e) => savePref({ drop_pct: Number(e.target.value) }));
  $("#push-btn").addEventListener("click", async (e) => {
    e.target.disabled = true;
    try {
      if ((await VC.Prix.pushState()) === "on") { await VC.Prix.disablePush(); toast("Notifications désactivées sur cet appareil."); }
      else { await VC.Prix.enablePush(); toast("Notifications activées sur cet appareil."); }
    } catch (err) { toast(err.message || "Activation impossible."); }
    prixCard();
  });
  $("#px-sites").addEventListener("change", async (e) => {
    const id = e.target.dataset.site; if (!id) return;
    const { error } = await sb.from("watch_sites").update({ enabled: e.target.checked }).eq("id", id);
    if (error) fail(error);
  });
  $("#px-sites").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-site-del]"); if (!b) return;
    const { error } = await sb.from("watch_sites").delete().eq("id", b.dataset.siteDel);
    if (error) return fail(error);
    prixCard();
  });
  $("#px-add").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    let domain = f.domain.value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) return toast("Adresse invalide, par exemple : cave-du-village.ch");
    const { error } = await sb.from("watch_sites").insert({ name: f.name.value.trim() || domain, domain });
    if (error) return fail(error, /duplicate|unique/.test(error.message) ? "Ce site est déjà dans la liste." : undefined);
    f.reset(); toast("Site ajouté."); prixCard();
  });
  $("#px-test").addEventListener("click", async () => {
    try {
      const r = await VC.Prix.invoke({ action: "test" });
      toast(r.push || r.email ? `Test envoyé${r.push ? ` : ${r.push} notification${r.push > 1 ? "s" : ""}` : ""}${r.email ? `${r.push ? ", " : " : "}e-mail` : ""}.` : "Rien envoyé : activez les notifications ou l'e-mail ci-dessus.");
    } catch (err) { toast(err.message); }
  });
  prixCard();

  $("#visual-bg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-bg]"); if (!b) return;
    VC.setVisualBg(b.dataset.bg);
    sb.from("profiles").update({ visual_bg: b.dataset.bg }).eq("id", ctx.user.id).then(({ error }) => error && fail(error));
    document.querySelectorAll("#visual-bg [data-bg]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    toast("Fond des aperçus modifié.");
  });
  $("#profile").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const first = f.first_name.value.trim(), last = f.last_name.value.trim();
    const { error } = await sb.from("profiles").update({ first_name: first || null, last_name: last || null, full_name: [first, last].filter(Boolean).join(" ") || null, currency: f.currency.value }).eq("id", ctx.user.id);
    error ? msg(f, "Enregistrement impossible.", "error") : msg(f, "Profil enregistré.", "ok");
  });

  $("#password").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.password.value.length < 10) return msg(f, "Au moins 10 caractères.", "error");
    if (f.password.value !== f.confirm.value) return msg(f, "Les mots de passe ne correspondent pas.", "error");
    const { error: authErr } = await sb.auth.signInWithPassword({ email: ctx.user.email, password: f.current.value });
    if (authErr) return msg(f, "Mot de passe actuel incorrect.", "error");
    const { error } = await sb.auth.updateUser({ password: f.password.value });
    if (error) return msg(f, error.message || "Modification impossible.", "error");
    f.reset(); msg(f, "Mot de passe modifié.", "ok");
  });

  const csv = (rows) => "﻿" + rows.map((r) => r.map((v) => {
    const s = v == null ? "" : Array.isArray(v) ? v.join(", ") : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(";")).join("\n");
  const download = (name, text) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  $("#export").addEventListener("click", async () => {
    const [{ data: items, error }, { data: stock }, { data: places }] = await Promise.all([
      sb.from("items").select("*"), sb.from("stock").select("*"), sb.from("locations").select("*")
    ]);
    if (error) return fail(error);
    // Même format que le modèle d'import : le fichier exporté peut être réimporté tel quel.
    const place = (id) => (places || []).find((x) => x.id === id)?.name || "";
    const T = VC.table;
    const rows = [T.COLUMNS.map((c) => c.h)];
    for (const it of items || []) {
      const st = (stock || []).filter((s) => s.item_id === it.id && s.quantity > 0);
      for (const s of st.length ? st : [{ quantity: 0 }]) rows.push(T.COLUMNS.map((c) => T.cell(c, it, { cave: place(s.location_id), bin: s.bin, qty: s.quantity })));
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Vins");
    XLSX.writeFile(wb, `vinicellar-cave-${VC.today()}.xlsx`);
  });

  $("#export-j").addEventListener("click", async () => {
    const { data, error } = await sb.from("tastings").select("*, items(name, producer, vintage)").order("tasted_on", { ascending: false });
    if (error) return fail(error);
    download(`vinicellar-journal-${VC.today()}.csv`, csv([["Date", "Producteur", "Cuvée", "Millésime", "Note", "Accord", "Occasion", "Commentaire"],
      ...(data || []).map((t) => [t.tasted_on, t.items?.producer, t.items?.name, t.items?.vintage, t.rating, t.pairing, t.occasion, t.notes])]));
  });

  $("#logout").addEventListener("click", async () => { await sb.auth.signOut(); location.href = "/"; });
  $("#logout-all").addEventListener("click", async () => { await sb.auth.signOut({ scope: "global" }); toast("Déconnecté partout."); location.href = "/"; });
})();
