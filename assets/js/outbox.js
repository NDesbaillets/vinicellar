// Hors ligne (cave sans réseau) : les actions faites sur place sont gardées sur l'appareil (IndexedDB) puis rejouées dans l'ordre
// à la reconnexion : photos d'entrée, photos de sortie, bouteilles en plus ou en moins, photo ajoutée à une fiche (puis détourée).
// Une copie de la cave (fiches, stock) permet d'ouvrir les pages sans réseau ; les actions en attente s'y appliquent à la lecture.
// Les entrées passent par les brouillons habituels (vérification à la main), les sorties par photo se confirment une à une.
(function () {
  const VC = window.VC;
  const { sb, $, esc, toast, isNet } = VC;
  if (!sb) return;
  let uid = null, busy = false;

  // ---------------------------------------------------------------- IndexedDB : « ops » (file), « kv » (copie de la cave)
  const db = new Promise((ok, ko) => {
    const r = indexedDB.open("vinicellar", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("ops", { keyPath: "n", autoIncrement: true }); r.result.createObjectStore("kv"); };
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
  const tx = async (store, mode, fn) => {
    const d = await db;
    return new Promise((ok, ko) => { const t = d.transaction(store, mode), req = fn(t.objectStore(store)); t.oncomplete = () => ok(req.result); t.onerror = t.onabort = () => ko(t.error); });
  };
  const list = () => tx("ops", "readonly", (s) => s.getAll());
  const put = (op) => tx("ops", "readwrite", (s) => s.put(op));
  const del = (n) => tx("ops", "readwrite", (s) => s.delete(n)).then(paint);
  const add = async (op) => { const n = await tx("ops", "readwrite", (s) => s.add({ uid, uuid: crypto.randomUUID(), at: Date.now(), ...op })); paint(); return n; };
  const kvGet = (k) => tx("kv", "readonly", (s) => s.get(k));
  const kvSet = (k, v) => tx("kv", "readwrite", (s) => s.put(v, k));

  // ---------------------------------------------------------------- copie de la cave, avec les actions en attente
  // Pur (testé) : applique les ajouts, corrections et sorties en attente à une liste de lignes de stock.
  function apply(rows, ops) {
    const out = rows.map((r) => ({ ...r }));
    for (const o of ops) {
      if (o.type !== "adjust" && o.type !== "take") continue;
      let r = out.find((x) => x.item_id === o.item_id && x.location_id === o.location_id);
      if (!r) out.push(r = { item_id: o.item_id, location_id: o.location_id, quantity: 0, bin: o.bin || null });
      r.quantity = Math.max(0, r.quantity + (o.type === "take" ? -1 : o.delta));
    }
    return out;
  }
  async function read(name) {
    const base = await kvGet(name).catch(() => null);
    if (!base) return null;
    return name === "stock" ? apply(base, await list()) : base;
  }
  // Résultat d'une requête select : ses lignes, ou la copie locale si le réseau manque.
  async function rows(res, name) {
    if (!res.error) return res.data || [];
    if (isNet(res.error)) { const c = await read(name); if (c) return c; }
    throw res.error;
  }
  async function snapshot(force) {
    if (!navigator.onLine || !uid) return;
    if (!force && Date.now() - (+localStorage.getItem("vc.snap.at") || 0) < 5 * 60 * 1000) return;
    const [i, s] = await Promise.all([sb.from("items").select("*").order("created_at", { ascending: false }), sb.from("stock").select("*")]);
    if (i.error || s.error) return;
    await kvSet("items", i.data); await kvSet("stock", s.data);
    localStorage.setItem("vc.snap.at", String(Date.now()));
  }

  // ---------------------------------------------------------------- exécution d'une action (en ligne, ou rejeu de la file)
  const b64of = (blob) => new Promise((ok, ko) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(",")[1]); f.onerror = ko; f.readAsDataURL(blob); });
  async function store(path, blob) {
    const { error } = await sb.storage.from("labels").upload(path, blob, { contentType: blob.type, upsert: false });
    if (error && !/already exists|duplicate/i.test(error.message)) throw error;   // rejeu après coupure : déjà envoyée
  }
  async function msgOf(e, fallback) {
    try { const j = await e.context.json(); if (j && j.message) return j.message; } catch { /* pas de corps */ }
    return (e && e.message) || fallback;
  }
  const RUN = {
    // Photos → brouillon (id fixé par l'appareil : un rejeu ne crée pas de doublon) → analyse en arrière-plan.
    async draft(o) {
      const paths = [];
      for (const [i, b] of o.blobs.entries()) { const p = `${o.uid}/shot-${o.uuid}-${i}.${b.type.split("/")[1] || "jpg"}`; await store(p, b); paths.push(p); }
      const { error } = await sb.from("drafts").insert({ id: o.uuid, collection_id: o.collection_id, location_id: o.location_id, qty: o.qty, photo_paths: paths, hint: o.hint || {} });
      if (error) { if (error.code === "23505") return; throw error; }
      sb.functions.invoke("identify", { body: { draft_id: o.uuid } }).then(async ({ error: fe }) => {
        if (fe) await sb.from("drafts").update({ status: "error", error: await msgOf(fe, "Analyse impossible.") }).eq("id", o.uuid);
      });
    },
    async adjust(o) {
      const { error } = await sb.rpc("adjust_stock", { p_item: o.item_id, p_location: o.location_id, p_delta: o.delta, p_bin: o.bin || null });
      if (error) throw error;
    },
    // Sortie d'une bouteille (feuille « Bue / Offerte / Autre » de core.js), puis les détails dans la ligne du carnet.
    async take(o) {
      const { data: tid, error } = await sb.rpc("take_bottle", { p_item: o.item_id, p_location: o.location_id, p_reason: o.reason, p_recipient: o.recipient || null, p_notes: o.rpcNotes || null });
      if (error) throw error;
      const up = await sb.from("tastings").update(o.patch).eq("id", tid);
      if (up.error) console.warn(up.error);
      if (o.rate) await sb.from("items").update({ my_rating: o.rate }).eq("id", o.item_id);
      return tid;
    },
    // Photo de sortie : reconnue à la reconnexion, jamais sortie sans confirmation (voir « À confirmer » dans Sortir).
    async out_photo(o) {
      const { data, error } = await sb.functions.invoke("match", { body: { image: await b64of(o.blob), media_type: "image/jpeg", location_id: o.location_id } });
      if (error) throw Object.assign(new Error(await msgOf(error, "Reconnaissance impossible.")), { status: error.status });
      return data;
    },
    // Photo ajoutée à une fiche ; la photo de la bouteille entière est ensuite détourée (aperçu) comme à l'ajout d'un vin.
    async photo(o) {
      await store(o.path, o.blob);
      const { data: cur, error } = await sb.from("items").select("*").eq("id", o.item_id).single();   // relue : ne pas écraser un ajout récent
      if (error) throw error;
      if (!(cur.photo_paths || []).includes(o.path)) {
        const patch = { photo_paths: [...(cur.photo_paths || []), o.path] };
        if (o.role === "photo" && !VC.mainImagePath(cur)) patch.cover_path = o.path;
        const { error: ue } = await sb.from("items").update(patch).eq("id", o.item_id);
        if (ue) throw ue;
      }
      if (o.role !== "full" || !VC.Visual) return;
      try { await VC.Visual.auto(cur, o.path); toast("Photo ajoutée, aperçu de la bouteille prêt."); }
      catch (e) { if (isNet(e)) throw e; toast("Photo ajoutée. " + (e.message || "Aperçu non créé.")); }
    }
  };

  // Exécute tout de suite si le réseau répond ; sinon (ou si il lâche) garde l'action sur l'appareil.
  async function act(op) {
    op = { uid, uuid: crypto.randomUUID(), ...op };
    if (navigator.onLine) { try { return { data: await RUN[op.type](op) }; } catch (e) { if (!isNet(e)) throw e; } }
    return { queued: true, id: await add(op) };
  }

  // Rejoue la file dans l'ordre. Réseau coupé : on s'arrête, tout reste. Autre erreur : l'action est marquée en échec et gardée.
  async function flush() {
    if (busy || !uid || !navigator.onLine) return;
    busy = true; paint();
    let done = 0;
    try {
      for (const o of await list()) {
        if (o.err || o.review) continue;
        try {
          const res = await RUN[o.type](o);
          if (o.type === "out_photo") await put({ ...o, review: true, res }); else await del(o.n);
          done++;
        } catch (e) {
          if (isNet(e)) break;
          await put({ ...o, err: (e && e.message) || "Échec." });
        }
      }
    } finally { busy = false; paint(); }
    if (done) { toast(`${done} action${done > 1 ? "s" : ""} synchronisée${done > 1 ? "s" : ""}.`); await snapshot(true); window.dispatchEvent(new Event("vc:synced")); }
  }

  // ---------------------------------------------------------------- bandeau et détail de la file
  const LABEL = { draft: (o) => `${o.blobs.length} photo${o.blobs.length > 1 ? "s" : ""} à analyser`, adjust: (o) => `${o.delta > 0 ? "+" : ""}${o.delta} bouteille${Math.abs(o.delta) > 1 ? "s" : ""}`,
    take: () => "Sortie d'une bouteille", out_photo: () => "Photo de sortie", photo: (o) => o.role === "full" ? "Photo de la bouteille, à détourer" : "Photo ajoutée" };
  async function paint() {
    const ops = await list().catch(() => []);
    const wait = ops.filter((o) => !o.err && !o.review).length, bad = ops.filter((o) => o.err).length, rev = ops.filter((o) => o.review).length;
    let bar = $("#vc-ob");
    if (navigator.onLine && !ops.length) { if (bar) bar.remove(); return; }
    if (!bar) { bar = document.createElement("div"); bar.id = "vc-ob"; bar.className = "ob-bar"; bar.setAttribute("role", "status"); ($("#topbar") || document.body).after(bar); }
    const bits = [navigator.onLine ? (busy ? "Synchronisation…" : "") : "Hors ligne", wait && `${wait} en attente`, bad && `${bad} en échec`, rev && `${rev} à confirmer`].filter(Boolean);
    bar.innerHTML = `<span>${esc(bits.join(" · "))}</span>${ops.length ? `<button type="button">Détails</button>` : ""}`;
    bar.querySelector("button")?.addEventListener("click", details);
  }
  async function details() {
    const ops = await list(), items = (await kvGet("items").catch(() => null)) || [];
    const name = (o) => { const it = items.find((x) => x.id === o.item_id); return it ? ` · ${it.name}${it.vintage ? " " + it.vintage : ""}` : ""; };
    const d = VC.sheet(`<h2>En attente d'envoi</h2><div class="ob-list">${ops.length ? ops.map((o) => `<div class="ob-row" data-n="${o.n}"><span><b>${esc(LABEL[o.type](o))}${esc(name(o))}</b>
      <small>${o.err ? `En échec : ${esc(o.err)}` : o.review ? "À confirmer dans Sortir" : navigator.onLine ? "Envoi à venir" : "Envoi à la reconnexion"}</small></span>
      ${o.err ? `<button class="btn quiet" data-retry>Réessayer</button>` : ""}<button class="btn quiet" data-del>Supprimer</button></div>`).join("") : `<p class="muted">Rien en attente.</p>`}</div>
      <div class="row end"><button type="button" class="btn ghost" data-close>Fermer</button></div>`);
    d.addEventListener("click", async (e) => {
      const row = e.target.closest(".ob-row"), o = row && ops.find((x) => x.n === +row.dataset.n);
      if (!o) return;
      if (e.target.closest("[data-del]")) {
        if (!confirm(o.blob || o.blobs ? "Supprimer ? Les photos gardées sur l'appareil seront perdues." : "Supprimer cette action ?")) return;
        await del(o.n);
      } else if (e.target.closest("[data-retry]")) { const { err, ...rest } = o; await put(rest); flush(); }
      else return;
      d.close(); details();
    });
  }

  // ---------------------------------------------------------------- démarrage (appelé par core.js une fois connecté)
  function start(user) {
    uid = user.id;
    paint();
    flush().then(() => snapshot());
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();   // limite l'éviction du stockage par le navigateur
  }
  window.addEventListener("online", () => { paint(); flush(); });
  window.addEventListener("offline", paint);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { paint(); flush(); } });

  VC.ob = { act, add, del, list, read, rows, flush, start, apply };
})();
