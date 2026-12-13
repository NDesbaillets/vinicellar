// Sortir une bouteille : photo → reconnue parmi les bouteilles de la cave → « Bue » ou « Offerte » en un geste.
// Sans photo : recherche dans la liste.
(async function () {
  const VC = window.VC;
  const { sb, $, esc, I, bottleSvg, signed, mainImagePath, windowStatus, toast } = VC;
  await VC.boot("cellar");
  const main = $("#main");
  let loc = new URLSearchParams(location.search).get("loc") || VC.getLoc() || "all";
  if (loc === "all") loc = "";

  let places = [], items = [], stock = [], getUrl = () => null;
  async function load() {
    const [p, a, b] = await Promise.all([VC.loadPlaces(), sb.from("items").select("*"), sb.from("stock").select("*").gt("quantity", 0)]);
    // Sans réseau : copie de la cave gardée sur l'appareil (outbox.js), avec les actions en attente.
    places = p.filter((x) => VC.canEdit(x.collection_id)); items = (await VC.ob.rows(a, "items")).filter((it) => VC.canEdit(it.collection_id));
    stock = (await VC.ob.rows(b, "stock")).filter((s) => s.quantity > 0);
    if (loc && !places.some((x) => x.id === loc)) loc = "";
    getUrl = await signed(items.map(mainImagePath));
  }
  const rowsOf = (id) => stock.filter((s) => s.item_id === id);
  const qty = (id) => rowsOf(id).filter((s) => !loc || s.location_id === loc).reduce((a, s) => a + s.quantity, 0);
  const available = () => items.filter((it) => qty(it.id) > 0)
    .sort((a, b) => ((windowStatus(a)?.rank ?? 5) - (windowStatus(b)?.rank ?? 5)) || VC.title(a).localeCompare(VC.title(b), "fr"));

  const open = (it) => VC.takeOut({ item: it, stock: rowsOf(it.id), places, loc, onDone: async () => { await load(); drawList($("#q") ? $("#q").value : ""); } });

  function pickRow(it) {
    return `<button class="pick" data-id="${it.id}"><span><b>${esc(it.name)}</b>${it.vintage ? ` ${it.vintage}` : ""}<small>${esc([it.producer, it.appellation || it.region].filter(Boolean).join(" · "))}</small></span><span class="tag qty">${qty(it.id)}</span></button>`;
  }
  function drawList(q = "") {
    const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
    const terms = norm(q).split(/\s+/).filter(Boolean);
    const list = available().filter((it) => !terms.length || terms.every((t) => norm([it.name, it.producer, it.vintage, it.region, it.appellation, it.country, ...(it.grapes || [])].join(" ")).includes(t)));
    $("#picks").innerHTML = list.length ? list.map(pickRow).join("") : `<p class="muted">Aucune bouteille${q ? " ne correspond" : " en stock ici"}.</p>`;
  }

  function render() {
    main.innerHTML = `<div class="page-head"><div><span class="eyebrow">Sortie de cave</span><h1>Sortir une bouteille</h1></div></div>
      <label style="max-width:420px">Cave<select id="loc"><option value="">Toutes les caves</option>${places.map((p) => `<option value="${p.id}"${p.id === loc ? " selected" : ""}>${esc(VC.placeLabel(p, places))}</option>`).join("")}</select></label>
      <div class="capture" style="margin-top:16px">
        <label class="capture-btn">${I.camera}<span>Photographier la bouteille</span><small class="muted">Elle est reconnue parmi vos bouteilles</small><input type="file" accept="image/*" capture="environment" data-photo></label>
        <label class="capture-btn">${I.image}<span>Choisir une photo</span><small class="muted">Depuis l'album</small><input type="file" accept="image/*" data-photo></label>
      </div>
      <div id="review"></div>
      <div id="result"></div>
      <div class="divider">ou dans la liste</div>
      <label class="search"><span class="sr">Rechercher</span>${I.search}<input type="search" id="q" placeholder="Domaine, cuvée, cépage…" autocomplete="off"></label>
      <div class="pick-list" id="picks"></div>`;
    drawList();
    $("#loc").addEventListener("change", (e) => { loc = e.target.value; VC.setLoc(loc || "all"); drawList($("#q").value); });
    $("#q").addEventListener("input", (e) => drawList(e.target.value));
    main.querySelectorAll("[data-photo]").forEach((inp) => inp.addEventListener("change", () => { if (inp.files[0]) onPhoto(inp.files[0]); inp.value = ""; }));
    main.addEventListener("click", (e) => { const b = e.target.closest(".pick[data-id]"); if (b) open(items.find((x) => x.id === b.dataset.id)); });
    main.addEventListener("click", reviewClick);
    drawReview();
  }

  // Photos de sortie prises hors ligne : reconnues à la reconnexion, confirmées une à une (jamais sorties toutes seules).
  async function drawReview() {
    const box = $("#review"), ops = (await VC.ob.list()).filter((o) => o.type === "out_photo" && o.review);
    if (!box) return;
    box.innerHTML = ops.length ? `<div class="card" style="margin-top:16px"><h3 style="margin:0 0 8px">À confirmer</h3><div class="queue">${ops.map((o) => {
      const r = o.res || {}, it = items.find((x) => x.id === r.item_id), read = r.read || {};
      return `<div class="qitem" data-n="${o.n}"><div class="qthumb"><img src="${URL.createObjectURL(o.blob)}" alt=""></div>
        <div class="qbody"><b>${it ? esc(it.name) + (it.vintage ? " " + it.vintage : "") : "Non reconnue"}</b>
          <small>${it ? `Reconnue${r.confidence != null ? ` · ${Math.round(r.confidence * 100)} %` : ""}` : esc([read.producer, read.name, read.vintage].filter(Boolean).join(" · ") || "Choisissez-la dans la liste.")}</small></div>
        <div class="qacts">${it ? `<button class="btn" data-ok>Sortir</button>` : ""}<button class="icon-btn" data-no aria-label="Ignorer cette photo">${I.trash}</button></div></div>`;
    }).join("")}</div></div>` : "";
  }
  async function reviewClick(e) {
    const q = e.target.closest("#review .qitem");
    if (!q) return;
    const o = (await VC.ob.list()).find((x) => x.n === +q.dataset.n);
    if (!o) return;
    if (e.target.closest("[data-no]")) { await VC.ob.del(o.n); return drawReview(); }
    const it = e.target.closest("[data-ok]") && items.find((x) => x.id === (o.res || {}).item_id);
    if (it) VC.takeOut({ item: it, stock: rowsOf(it.id), places, loc, onDone: async () => { await VC.ob.del(o.n); await load(); drawList($("#q") ? $("#q").value : ""); drawReview(); } });
  }

  async function queuePhoto(img) {
    await VC.ob.add({ type: "out_photo", blob: img.blob, location_id: loc || null });
    $("#result").innerHTML = `<p class="notice info" style="margin-top:16px">Photo gardée sur l'appareil. À la reconnexion, la bouteille sera reconnue et vous la confirmerez ici. Vous pouvez aussi la choisir dans la liste ci-dessous.</p>`;
  }

  async function onPhoto(file) {
    const res = $("#result");
    let img;
    try { img = await VC.shrink(file, 1200, .8); } catch (e) { return VC.fail(e, "Image illisible."); }
    if (!navigator.onLine) return queuePhoto(img);
    res.innerHTML = `<div class="card" style="margin-top:16px"><div class="preview"><img src="${img.preview}" alt="">
      <div class="progress"><b>Je cherche dans votre cave…</b><div class="bar"><span></span></div><small class="muted">Quelques secondes.</small></div></div></div>`;
    const { data, error } = await sb.functions.invoke("match", { body: { image: img.b64, media_type: "image/jpeg", location_id: loc || null } });
    if (error) {
      if (VC.isNet(error)) return queuePhoto(img);
      let msg = "La reconnaissance a échoué. Choisissez dans la liste.";
      try { const j = await error.context.json(); if (j && j.message) msg = j.message; } catch { /* réponse vide */ }
      res.innerHTML = `<p class="notice" style="margin-top:16px">${esc(msg)}</p>`;
      return;
    }
    const it = items.find((x) => x.id === data.item_id);
    const alts = (data.alternatives || []).map((id) => items.find((x) => x.id === id)).filter((x) => x && x !== it);
    if (!it) {
      const read = data.read || {};
      res.innerHTML = `<div class="notice" style="margin-top:16px">Cette bouteille n'est pas dans ${loc ? "cette cave" : "vos caves"}${read.name || read.producer ? ` (lu : ${esc([read.producer, read.name, read.vintage].filter(Boolean).join(" · "))})` : ""}.
        ${alts.length ? "Peut-être :" : "Choisissez-la dans la liste ci-dessous."}</div>${alts.length ? `<div class="pick-list">${alts.map(pickRow).join("")}</div>` : ""}`;
      if (read.producer || read.name) { $("#q").value = read.producer || read.name; drawList($("#q").value); }
      return;
    }
    const url = getUrl(mainImagePath(it));
    res.innerHTML = `<div class="card" style="margin-top:16px"><div class="match">${VC.itemVisual(it, () => url)}
      <div><span class="eyebrow">Reconnue${data.confidence != null ? ` · ${Math.round(data.confidence * 100)} %` : ""}</span><h2 style="margin:0">${esc(it.name)}${it.vintage ? ` <span class="faint">${it.vintage}</span>` : ""}</h2><p class="muted" style="margin:4px 0 12px">${esc(it.producer || "")}</p>
      <button class="btn big" id="go">${I.glass}Sortir cette bouteille</button></div></div>
      ${alts.length ? `<p class="muted" style="margin:14px 0 0">Pas la bonne ? Peut-être :</p><div class="pick-list">${alts.map(pickRow).join("")}</div>` : ""}</div>`;
    $("#go").addEventListener("click", () => open(it));
    open(it);   // la feuille « Bue / Offerte » s'ouvre directement
  }

  try { await load(); render(); } catch (e) { VC.fail(e, "Impossible de charger la cave."); }
  window.addEventListener("vc:synced", async () => { try { await load(); drawList($("#q") ? $("#q").value : ""); drawReview(); } catch { /* écran inchangé */ } });
  if (!available().length && !items.length) toast("Votre cave est vide.");
})();
