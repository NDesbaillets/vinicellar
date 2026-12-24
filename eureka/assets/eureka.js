(() => {
  const config = window.VC_CONFIG;
  const sb = window.supabase && config?.supabaseUrl && config.supabaseAnonKey
    ? window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey)
    : null;
  const $ = (selector, root = document) => root.querySelector(selector);
  const params = new URLSearchParams(location.search);
  const formats = { demi_journee: "Demi-journée", journee: "Journée", week_end: "Week-end", sejour: "Séjour" };
  const statuts = { envie: "Envie", preselection: "Présélectionnée", planifiee: "Planifiée", faite: "Faite", archivee: "Archivée", manquee: "Manquée" };
  const modalites = { couple: "En couple", seul: "En solo" };
  const mois = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [
    i + 1, new Intl.DateTimeFormat("fr-CH", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, i)))
  ]));
  const number = new Intl.NumberFormat("fr-CH", { maximumFractionDigits: 1 });
  const currency = new Intl.NumberFormat("fr-CH", { style: "currency", currency: "CHF" });

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  const swissDayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" });
  function swissDay(instant = new Date()) {
    return swissDayFormat.format(instant);
  }

  async function calendarCoverage(space, enabled = data(sb.rpc("sorties_agenda_actif", { p_espace: space }))) {
    if (!await enabled) return null;
    const query = (fields) => pages(() => sb.from("sorties_calendriers").select(fields)
      .eq("actif", true).eq("disponible", true).order("id"));
    const calendars = await query("id,synchro_le,couverture_miroir").catch(() => query("id,synchro_le"));
    if (!calendars.length) return null;
    const ends = calendars.map(({ synchro_le, couverture_miroir }) => {
      const synced = Date.parse(synchro_le);
      if (!Number.isFinite(synced) || Date.now() - synced > 3_600_000) return null;
      if (Date.parse(couverture_miroir?.synchro) === synced && Number.isFinite(Date.parse(couverture_miroir.fin))) {
        return swissDay(new Date(couverture_miroir.fin));
      }
      const day = swissDay(new Date(synced));
      return new Date(Date.parse(day + "T00:00Z") + 91 * 86_400_000).toISOString().slice(0, 10);
    });
    return ends.every(Boolean) ? ends.sort()[0] : null;
  }

  async function departurePlaces(space) {
    return pages(() => sb.from("sorties_lieux_depart").select("id,nom,ville,pays,par_defaut")
      .eq("espace_id", space).order("par_defaut", { ascending: false }).order("nom").order("id"));
  }

  async function departureSettings(ctx) {
    const [places, preference] = await Promise.all([
      departurePlaces(ctx.space.id),
      data(sb.from("sorties_preferences_depart").select("lieu_id").eq("espace_id", ctx.space.id)
        .eq("user_id", ctx.user.id).maybeSingle())
    ]);
    const defaultPlace = places.find((place) => place.par_defaut);
    return { places, defaultPlace, principal: places.find((place) => place.id === preference?.lieu_id) || defaultPlace };
  }

  async function annualPlanningTasks(space, planning = false) {
    const ideas = await pages(() => sb.from("sorties_idees")
      .select("id,titre,accroche,description,ville,image_path,meilleure_periode,saison_debut_mois,saison_fin_mois,sorties_occurrences(date_cible,date_realisee,statut)" + (planning ? ",lieu_depart_id,parametres_creneau,lat,lng,adresse,categorie,format,statut,urgence,preavis_semaines,date_limite_reservation,delai_reservation_jours,saison_activite,conditions_activite,site_reservation,sorties_options(id,nom,lieu,lat,lng,trajet_google)" : ""))
      .eq("espace_id", space).not("saison_debut_mois", "is", null)
      .neq("statut", "archivee").is("fusionnee_dans", null).order("id"));
    const tasks = ideas.flatMap((idea) => {
      const [season] = annualSeasons(idea);
      return season && !seasonOccurrences(season, idea.sorties_occurrences || []).length ? [{ idea, season }] : [];
    });
    tasks.sort((a, b) => a.season.start.localeCompare(b.season.start) || a.idea.titre.localeCompare(b.idea.titre, "fr"));
    return tasks;
  }

  function annualSeasons(idea, today = swissDay()) {
    const first = idea.saison_debut_mois;
    const last = idea.saison_fin_mois;
    if (!mois[first] || !mois[last]) return [];
    const year = Number(today.slice(0, 4));
    return [year - 1, year, year + 1, year + 2].map((startYear) => {
      const endYear = startYear + Number(last < first);
      const start = new Date(Date.UTC(startYear, first - 1, 1)).toISOString().slice(0, 10);
      const end = new Date(Date.UTC(endYear, last, 0)).toISOString().slice(0, 10);
      return { start, end };
    }).filter((season) => season.end >= today).slice(0, 2);
  }

  function seasonOccurrences(season, occurrences) {
    return occurrences.filter((item) => {
      if (item.statut !== "prevue" && item.statut !== "faite") return false;
      const day = item.statut === "faite" ? item.date_realisee || item.date_cible : item.date_cible;
      return day >= season.start && day <= season.end;
    });
  }

  function seasonLabel(season) {
    return "Du " + date(season.start) + " au " + date(season.end);
  }

  const saisons = Object.freeze({ hiver: "Hiver", printemps: "Printemps", ete: "Été", automne: "Automne", toute_annee: "Toute l’année" });

  function withoutVerificationLabels(text = "") {
    return (text || "").replace(/[^\S\r\n]*\([^\S\r\n]*à[^\S\r\n]+(?:vérifier|confirmer)[^\S\r\n]*\)/gi, "")
      .replace(/^[ \t]*à[ \t]+(?:vérifier|confirmer)[.!]?[ \t]*$/gim, "");
  }

  function renderDescription(target, text = "") {
    const heading = /^([^\S\n]*(?:Idée|Programme suggéré|Repas et pauses|À prévoir|Points d'attention|Points d’attention|Vérifié sur le web)[^\S\n]*:)/i;
    const output = document.createDocumentFragment();
    let verified = false;
    for (const [index, line] of withoutVerificationLabels(text).replace(/\r\n?/g, "\n").split("\n").entries()) {
      if (index) output.append("\n");
      const label = line.match(heading)?.[0];
      if (label) {
        output.append(el("strong", label, "description-heading"));
        verified = /^\s*Vérifié sur le web\s*:/i.test(label);
      }
      appendSources(output, line.slice(label?.length ?? 0), verified);
    }
    target.replaceChildren(output);
  }

  function appendSources(target, text, verified) {
    const pattern = /\[([^\[\]]+)\]\((https:\/\/[^\s()<>"']+)\)|(https:\/\/[^\s<>"'\[\]]+)|\(([a-z\d-]+(?:\.[a-z\d-]+)*\.[a-z]{2,})\)(?=\s*$)/gi;
    let offset = 0;
    for (const match of text.matchAll(pattern)) {
      const [original, label, markdown, plain, host] = match;
      let value = plain || "";
      if (plain) {
        const opens = (plain.match(/\(/g) || []).length;
        const closes = (plain.match(/\)/g) || []).length;
        value = plain.replace(/[.,;:!?]+$/, "");
        for (let i = opens; i < closes && value.endsWith(")"); i++) value = value.slice(0, -1);
      }
      const href = safeUrl(markdown || value || (verified && host ? "https://" + host : ""));
      target.append(text.slice(offset, match.index));
      if (href && !new URL(href).username && !new URL(href).password) {
        const anchor = link(label || value || host, href, "description-source");
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        if (host) target.append("(", anchor, ")");
        else target.append(anchor, plain ? plain.slice(value.length) : "");
      } else target.append(original);
      offset = match.index + original.length;
    }
    target.append(text.slice(offset));
  }

  async function clipboardPhotos(extensions) {
    const photos = [];
    for (const item of await navigator.clipboard.read()) {
      const mime = item.types.find((type) => extensions[type]);
      if (mime) photos.push(new File([await item.getType(mime)], "Photo collée." + extensions[mime], { type: mime }));
    }
    return photos;
  }

  function link(text, href, className) {
    const node = el("a", text, className);
    node.href = href;
    return node;
  }

  function url(path = "", values = {}) {
    const search = new URLSearchParams(Object.entries(values).filter(([, value]) => value != null && value !== ""));
    return "/eureka/" + path + (search.size ? "?" + search : "");
  }

  function safeUrl(value) {
    if (!value) return null;
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" ? parsed.href : null;
    } catch {
      return null;
    }
  }

  function visual(path, alternatives = []) {
    const box = el("div", null, "visual");
    const urls = [...new Set([path, ...alternatives].map(safeUrl).filter(Boolean))];
    if (urls.length) {
      const img = el("img");
      img.alt = "";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", () => {
        const next = urls.shift();
        if (next) img.src = next;
        else img.remove();
      });
      img.src = urls.shift();
      box.append(img);
    }
    return box;
  }

  function privatePhoto(value) {
    return typeof value === "string" && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/(?:[0-9a-f-]{36}\/[1-5]|fiche\/[0-9a-f-]{36}\/[0-9a-f-]{36})\.(jpg|png|webp)$/.test(value);
  }

  async function signedPhotos(paths) {
    const keys = [...new Set(paths.filter(privatePhoto))];
    const signed = new Map();
    for (let i = 0; i < keys.length; i += 100) {
      const { data: batch } = await sb.storage.from("eureka-photos").createSignedUrls(keys.slice(i, i + 100), 900);
      for (const row of batch || []) if (row.signedUrl) signed.set(row.path, row.signedUrl);
    }
    return signed;
  }

  function options(select, entries, empty) {
    select.replaceChildren();
    if (empty != null) select.add(new Option(empty, ""));
    for (const [value, label] of Object.entries(entries)) select.add(new Option(label, value));
  }

  function date(value) {
    if (!value) return null;
    return value.split("-").reverse().join(".");
  }

  function meta(idea) {
    return [
      formats[idea.format],
      idea.categorie,
      idea.ville || (idea.type_lieu === "generique" ? "Sans lieu fixe" : null),
      idea.distance_nyon_km != null ? number.format(idea.distance_nyon_km) + " km" : null
    ].filter(Boolean).join(" · ");
  }

  async function data(request) {
    const result = await request;
    if (result.error) throw result.error;
    return result.data;
  }

  async function pages(makeQuery) {
    const rows = [];
    const limit = 250;
    for (let start = 0; ; start += limit) {
      const batch = await data(makeQuery().range(start, start + limit - 1));
      rows.push(...batch);
      if (batch.length < limit) return rows;
    }
  }

  function message(node, text = "", error = false) {
    node.textContent = text;
    node.classList.toggle("error", error);
    node.setAttribute("role", error ? "alert" : "status");
  }

  function bind(form, output, action, failure = "Impossible d’enregistrer. Réessayez.") {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = $('button[type="submit"], button:not([type])', form);
      if (button.disabled) return;
      button.disabled = true;
      message(output, "Enregistrement…");
      try {
        const confirmation = await action(new FormData(form));
        message(output, confirmation);
      } catch (error) {
        message(output, error instanceof UserError ? error.message : failure, true);
      } finally {
        button.disabled = false;
      }
    });
  }

  class UserError extends Error {}

  function navigation(ctx, page) {
    const nav = $("#nav");
    const entries = [
      ["Idées", url("", { espace: ctx.space.id }), "idees"],
      ["Planification", url("planification.html", { espace: ctx.space.id }), "planification"],
      ["Souvenirs", url("", { espace: ctx.space.id, statut: "faite" }), "faite"]
    ];
    entries.push(["Rappels", url("rappels.html", { espace: ctx.space.id }), "rappels"]);
    if (ctx.editor) entries.splice(2, 0, ["Ajouter une idée", url("ajouter.html", { espace: ctx.space.id }), "ajout"]);
    for (const [name, href, key] of entries) {
      const item = link(name, href);
      if (key === page || key === "planification" && page === "planifiee") item.setAttribute("aria-current", "page");
      if (key === "ajout") {
        item.className = page === "idees" || page === "planifiee" || page === "faite" ? "add add-primary" : "add";
        item.setAttribute("aria-label", name);
        item.replaceChildren(el("span", "+"));
      }
      nav.append(item);
    }
    nav.hidden = false;
  }

  function mustUpdate(request) {
    // Une mise à jour invisible pour la RLS peut renvoyer zéro ligne sans erreur.
    return data(request.select().single());
  }

  async function unschedule(occurrence, space) {
    await mustUpdate(sb.from("sorties_occurrences").update({ statut: "annulee" })
      .eq("id", occurrence.id).eq("idee_id", occurrence.idee_id).in("statut", ["prevue", "annulee"]));
    const remaining = await data(sb.from("sorties_occurrences").select("id")
      .eq("idee_id", occurrence.idee_id).eq("statut", "prevue").limit(1));
    if (!remaining.length) {
      await data(sb.from("sorties_idees").update({ statut: "preselection" })
        .eq("id", occurrence.idee_id).eq("espace_id", space).eq("statut", "planifiee"));
    }
  }

  function unscheduleButton(occurrence, space, feedback, refresh) {
    const button = el("button", "Déprogrammer");
    button.type = "button";
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await unschedule(occurrence, space);
        await refresh();
        message(feedback, "Activité déprogrammée.");
      } catch {
        message(feedback, "Impossible de terminer la déprogrammation. Réessaie.", true);
      } finally {
        button.disabled = false;
      }
    });
    return button;
  }

  async function cleanOtherPush(userId) {
    try {
      if (!("serviceWorker" in navigator)) return;
      const key = "eureka.push.user";
      const active = localStorage.getItem(key);
      if (!active || active === userId) return;
      const registration = await navigator.serviceWorker.getRegistration("/eureka/");
      if (registration?.scope !== new URL("/eureka/", location.origin).href || !registration.pushManager) return;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) await subscription.unsubscribe();
      localStorage.removeItem(key);
    } catch { /* Le navigateur peut bloquer l'accès aux réglages de l'appareil. */ }
  }

  async function boot(page, start) {
    const state = $("#state");
    try {
      if (!sb) throw new UserError("Le service est momentanément indisponible.");
      const { session } = await data(sb.auth.getSession());
      if (!session) {
        await cleanOtherPush(null);
        location.replace("/recettes/connexion.html?next=" + encodeURIComponent(location.pathname + location.search));
        return;
      }
      cleanOtherPush(session.user.id);
      sb.auth.onAuthStateChange((event, current) => {
        if (event === "SIGNED_OUT" || (event === "SIGNED_IN" && current?.user.id !== session.user.id)) {
          location.reload();
        }
      });
      const memberships = await pages(() => sb.from("sorties_espace_membres")
        .select("espace_id, role, sorties_espaces(id, nom)").eq("user_id", session.user.id).order("espace_id"));
      const spaces = memberships.filter((row) => row.sorties_espaces)
        .map((row) => ({ ...row.sorties_espaces, role: row.role }))
        .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
      if (!spaces.length) throw new UserError("Vous n’avez accès à aucun espace Eurêka.");
      const requested = params.get("espace");
      const space = requested ? spaces.find((item) => item.id === requested) : spaces[0];
      if (!space) throw new UserError("Cet espace n’est pas accessible depuis votre compte.");
      const ctx = { user: session.user, space, spaces, editor: space.role === "owner" || space.role === "membre" };
      navigation(ctx, page);
      await start(ctx);
      message(state);
    } catch (error) {
      message(state, error instanceof UserError ? error.message : "Impossible de charger Eurêka. Vérifiez votre connexion puis réessayez.", true);
    }
  }

  function ideaById(ctx, id) {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || "")) {
      throw new UserError("Cette idée n’est pas accessible.");
    }
    return data(sb.from("sorties_idees").select("*").eq("espace_id", ctx.space.id).eq("id", id).maybeSingle());
  }

  function ideaGone(ctx) {
    location.replace(url("", { espace: ctx.space.id, avis: "introuvable" }));
  }

  function pendingPhotos(ctx, ideaId) {
    const query = sb.from("sorties_photos_a_supprimer").select("chemin").eq("espace_id", ctx.space.id);
    return ideaId ? query.eq("idee_id", ideaId) : query;
  }

  async function cleanDeletedPhotos(ctx, ideaId) {
    const rows = await data(pendingPhotos(ctx, ideaId).order("chemin").limit(50));
    if (!rows.length) return true;
    const paths = rows.map((row) => row.chemin);
    await sb.storage.from("eureka-photos").remove(paths);
    const remaining = await data(sb.rpc("sorties_confirmer_suppression_photos", {
      p_espace: ctx.space.id, p_chemins: paths
    }));
    return remaining === 0;
  }

  function watchIdea(ctx, idea) {
    const area = $("#delete-idea");
    const dialog = $("dialog", area);
    let busy = false;
    let checking = false;

    async function check() {
      if (busy || checking || document.hidden) return;
      checking = true;
      try {
        const row = await data(sb.from("sorties_idees").select("id")
          .eq("espace_id", ctx.space.id).eq("id", idea.id).maybeSingle());
        if (!row && !busy) ideaGone(ctx);
      } catch { /* Une panne réseau ne confirme pas une suppression. */ }
      finally { checking = false; }
    }
    setInterval(check, 15000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", (event) => { if (event.persisted) check(); });
    if (!ctx.editor) return;

    const feedback = $(".delete-status", dialog);
    const buttons = [...dialog.querySelectorAll("button")];
    area.hidden = false;
    $(".delete-link", area).addEventListener("click", () => {
      $("#delete-description", dialog).textContent = "La suppression de « " + idea.titre +
        " » est définitive, photos, scores, rappels et créneaux provisoires compris.";
      message(feedback);
      dialog.showModal();
    });
    dialog.addEventListener("cancel", (event) => { if (busy) event.preventDefault(); });
    $("form", dialog).addEventListener("submit", async (event) => {
      if (event.submitter?.value !== "delete") return;
      event.preventDefault();
      if (busy) return;
      busy = true;
      buttons.forEach((button) => { button.disabled = true; });
      message(feedback, "Suppression en cours…");
      try {
        await data(pendingPhotos(ctx, idea.id).limit(1));
      } catch {
        message(feedback, "La suppression n’est pas disponible pour le moment. Réessayez.", true);
        busy = false;
        buttons.forEach((button) => { button.disabled = false; });
        return;
      }
      try {
        const rows = await data(sb.from("sorties_idees").delete()
          .eq("espace_id", ctx.space.id).eq("id", idea.id).select("id"));
        if (!rows.length) {
          message(feedback, "Suppression refusée. Cette fiche a déjà disparu ou vous n’avez plus le droit de la supprimer.", true);
          return;
        }
        const clean = await cleanDeletedPhotos(ctx, idea.id).catch(() => false);
        location.replace(url("", { espace: ctx.space.id, avis: clean ? "supprimee" : "photos" }));
      } catch {
        message(feedback, "La fiche n’a pas pu être supprimée. Réessayez.", true);
      } finally {
        busy = false;
        buttons.forEach((button) => { button.disabled = false; });
      }
    });
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/eureka/sw.js", { scope: "/eureka/" }).catch(() => {});
    });
  }

  // Retour par balayage vers la droite (adapté de recettes) : suit le doigt, puis history.back() ou getTarget().
  function swipeBack(getTarget) {
    const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let t0 = null, moving = false, pts = [];
    const page = document.querySelector("main") || document.body;
    const reset = () => { page.style.transition = calm ? "none" : "transform .2s ease, opacity .2s ease"; page.style.transform = ""; page.style.opacity = ""; };
    const blocked = (el) => {
      for (; el && el !== document.body; el = el.parentElement) {
        if (el.matches && el.matches("input,textarea,select,[contenteditable],[data-no-swipe],dialog")) return true;
        if (el.scrollWidth > el.clientWidth + 2 && /(auto|scroll)/.test(getComputedStyle(el).overflowX)) return true;
      }
      return false;
    };
    document.addEventListener("touchstart", (e) => {
      const t = e.touches[0];
      // Hors mode standalone, le bord gauche appartient au geste natif du navigateur.
      t0 = e.touches.length === 1 && (standalone || t.clientX > 24) && !blocked(e.target) && !document.querySelector("dialog[open]")
        ? { x: t.clientX, y: t.clientY } : null;
      moving = false; pts = [[t.clientX, e.timeStamp]];
    }, { passive: true });
    document.addEventListener("touchmove", (e) => {
      if (!t0) return;
      const t = e.touches[0], dx = t.clientX - t0.x, dy = t.clientY - t0.y;
      pts.push([t.clientX, e.timeStamp]); if (pts.length > 3) pts.shift();
      if (!moving) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { t0 = null; return; }
        if (dx > 12 && dx > Math.abs(dy) * 1.5) moving = true; else return;
      }
      if (calm) return;
      page.style.transition = "none";
      page.style.transform = `translateX(${Math.max(0, dx)}px)`;
      page.style.opacity = String(1 - Math.min(dx, 300) / 900);
    }, { passive: true });
    const end = (e) => {
      if (!t0) return;
      const dx = e.changedTouches[0].clientX - t0.x, a = pts[0], b = pts[pts.length - 1];
      const vx = a && b && b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0, go = moving && (dx > 90 || (dx > 30 && vx > 0.5));
      t0 = null; moving = false;
      if (!go) { reset(); return; }
      const leave = () => {
        if (document.referrer.startsWith(location.origin + "/eureka/") && history.length > 1) history.back(); else location.assign(getTarget());
        setTimeout(reset, 400); // si la page reste affichée (bfcache)
      };
      if (calm) { leave(); return; }
      page.style.transition = "transform .15s ease, opacity .15s ease";
      page.style.transform = "translateX(100%)"; page.style.opacity = "0";
      setTimeout(leave, 150);
    };
    document.addEventListener("touchend", end, { passive: true });
    document.addEventListener("touchcancel", () => { if (t0) { t0 = null; moving = false; reset(); } }, { passive: true });
    window.addEventListener("pageshow", reset);
  }

  function ideaCard(idea, score, space, signed) {
    const target = url("fiche.html", { id: idea.id, espace: space });
    const article = link(null, target, "card");
    const image = el("div", null, "card-image");
    image.append(visual(signed.get(idea.image_path) || idea.image_path,
      Array.isArray(idea.illustrations_sources) ? idea.illustrations_sources.map((item) => item?.url) : []));
    if (idea.urgence >= 4) image.append(el("span", "Urgent", "badge"));
    const content = el("div");
    const metrics = el("p", null, "metrics");
    metrics.append(
      el("span", "Couple " + (score == null ? "—" : number.format(score) + "/10"), "couple"),
      el("span", "Urgence " + idea.urgence + "/5", idea.urgence >= 4 ? "accent" : "")
    );
    content.append(el("p", meta(idea), "eyebrow"), el("h2", idea.titre));
    if (idea.accroche) content.append(el("p", idea.accroche, "pitch"));
    content.append(metrics);
    article.append(image, content);
    return article;
  }

  window.Eureka = {
    sb, $, params, formats, statuts, modalites, mois, number, currency, el, link, url, safeUrl,
    visual, signedPhotos, options, date, meta, data, pages, message, bind, UserError, mustUpdate, boot, ideaById,
    ideaGone, watchIdea, cleanDeletedPhotos, renderDescription, withoutVerificationLabels, saisons, clipboardPhotos, annualSeasons, seasonOccurrences, seasonLabel, annualPlanningTasks, departurePlaces, departureSettings, swissDay, calendarCoverage, unscheduleButton, swipeBack, ideaCard
  };
})();
