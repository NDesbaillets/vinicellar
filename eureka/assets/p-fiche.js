(() => {
  const E = window.Eureka;
  const { sb, $, el, data, pages } = E;
  const output = $("#action-status");
  const statusForm = $("#status-form");
  const planForm = $("#plan-form");
  const id = E.params.get("id");
  const occurrenceStates = { prevue: "Prévue", faite: "Faite", annulee: "Annulée" };

  function external(text, value) {
    const href = E.safeUrl(value);
    if (!href) return value;
    const node = E.link(text, href);
    node.target = "_blank";
    node.rel = "noopener noreferrer";
    return node;
  }

  function row(label, value) {
    if (value == null || value === "") return;
    const line = el("div", null, "row");
    const detail = el("dd");
    detail.append(value);
    line.append(el("dt", label), detail);
    $("#details").append(line);
  }

  function coordinates(lat, lng) {
    return lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
      && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  }

  let mapConfiguration;
  function mapKey() {
    mapConfiguration ??= data(sb.functions.invoke("sorties-enrich", {
      body: { action: "carte_configuration" }
    })).then((config) => config?.google_maps_embed_key || null).catch(() => null);
    return mapConfiguration;
  }

  async function map(idea) {
    const host = $("#map");
    host.replaceChildren();
    const place = [idea.adresse, idea.ville].map((part) => part?.trim()).filter(Boolean).join(", ");
    const storedPoint = coordinates(idea.lat, idea.lng);
    host.hidden = !storedPoint && !place;
    if (host.hidden) return;

    const panel = el("div", null, "place-map");
    const header = el("div", null, "place-map-header");
    header.append(el("h3", "Le lieu"));
    if (place) header.append(el("p", place));
    const view = el("div", null, "place-map-view");
    const footer = el("div", null, "place-map-footer");
    const search = new URL("https://www.openstreetmap.org/search");
    search.searchParams.set("query", place);
    const link = external("Ouvrir dans OpenStreetMap", search.href);
    footer.append(link);
    panel.append(header, view, footer);
    host.append(panel);

    const key = await mapKey();
    if (!panel.isConnected) return;
    if (key) {
      const position = storedPoint ? Number(idea.lat) + "," + Number(idea.lng) : place;
      const source = new URL("https://www.google.com/maps/embed/v1/place");
      source.search = new URLSearchParams({ key, q: position, language: "fr" });
      const frame = el("iframe", null, "map-frame map-frame-google");
      frame.title = "Google Maps · " + (place || idea.titre);
      frame.loading = "lazy";
      frame.allowFullscreen = true;
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      frame.src = source.href;
      const open = new URL("https://www.google.com/maps/search/");
      open.search = new URLSearchParams({ api: "1", query: position });
      link.textContent = "Ouvrir dans Google Maps";
      link.href = open.href;
      view.replaceChildren(frame);
      return;
    }

    function showMap(lat, lng, approximate = false) {
      const source = new URL("https://www.openstreetmap.org/export/embed.html");
      const lonSpan = approximate ? 0.04 : 0.012;
      const latSpan = approximate ? 0.025 : 0.008;
      const bbox = [Math.max(-180, lng - lonSpan), Math.max(-90, lat - latSpan),
        Math.min(180, lng + lonSpan), Math.min(90, lat + latSpan)];
      source.search = new URLSearchParams({ bbox: bbox.join(","), marker: lat + "," + lng, layer: "mapnik" });
      const frame = el("iframe", null, "map-frame");
      frame.title = "Carte interactive · " + (place || idea.titre);
      frame.loading = "lazy";
      frame.referrerPolicy = "no-referrer";
      frame.src = source.href;
      link.href = "https://www.openstreetmap.org/?mlat=" + lat + "&mlon=" + lng
        + "#map=" + (approximate ? 13 : 15) + "/" + lat + "/" + lng;
      view.replaceChildren(frame);
    }

    if (storedPoint) {
      showMap(Number(idea.lat), Number(idea.lng));
      return;
    }

    const locate = el("button", "Afficher la carte");
    locate.type = "button";
    const feedback = el("p");
    feedback.setAttribute("role", "status");
    view.append(locate, feedback);
    locate.addEventListener("click", async () => {
      locate.disabled = true;
      E.message(feedback, "Recherche du lieu…");
      try {
        const query = new URL("https://photon.komoot.io/api/");
        query.search = new URLSearchParams({ q: place, limit: "4", lang: "fr" });
        const response = await fetch(query, { signal: AbortSignal.timeout(7000), referrerPolicy: "no-referrer" });
        if (!response.ok) throw new Error();
        const result = await response.json();
        const matches = (Array.isArray(result.features) ? result.features : []).flatMap((feature) => {
          const [lng, lat] = feature.geometry?.coordinates ?? [];
          const { name, street, housenumber, postcode, city, state, country } = feature.properties || {};
          const text = [...new Set([name, [street, housenumber].filter(Boolean).join(" "),
            [postcode, city].filter(Boolean).join(" "), state, country].filter(Boolean))].join(", ");
          return feature.geometry?.type === "Point" && coordinates(lat, lng) && text ? [{ lat, lng, text }] : [];
        });
        if (!matches.length) {
          E.message(feedback, "Lieu introuvable. Essaie le lien OpenStreetMap.");
          return;
        }
        const options = el("div", null, "actions");
        for (const match of matches) {
          const pick = el("button", match.text);
          pick.type = "button";
          pick.addEventListener("click", () => {
            header.append(el("p", "Emplacement indicatif · " + match.text, "place-map-match"));
            showMap(match.lat, match.lng, true);
          });
          options.append(pick);
        }
        view.replaceChildren(el("p", "Choisis le lieu correspondant à la fiche."), options);
      } catch {
        E.message(feedback, "Carte indisponible pour le moment. Le lien OpenStreetMap reste accessible.");
      } finally {
        locate.disabled = false;
      }
    });
  }

  function details(idea, departure) {
    $("#details").replaceChildren();
    const contact = idea.telephone?.replace(/[^\d+]/g, "");
    row("Statut", E.statuts[idea.statut]);
    row("Adresse", [idea.adresse, idea.ville].filter(Boolean).join(", "));
    row("Réservation", external("Site de réservation", idea.site_reservation));
    row("Téléphone", contact && /^\+?\d+$/.test(contact) ? E.link(idea.telephone, "tel:" + contact) : idea.telephone);
    const minimum = idea.budget_min == null ? null : E.currency.format(idea.budget_min);
    const maximum = idea.budget_max == null ? null : E.currency.format(idea.budget_max);
    row("Budget", minimum && maximum ? minimum + " – " + maximum : minimum ? "Dès " + minimum : maximum ? "Jusqu’à " + maximum : null);
    row("Début", E.date(idea.date_debut));
    row("Fin", E.date(idea.date_fin));
    row("Réserver avant", E.date(idea.date_limite_reservation));
    row("Délai minimal pour réserver", idea.delai_reservation_jours == null ? null : idea.delai_reservation_jours + " j");
    row("Préavis de rappel", idea.preavis_semaines == null ? null : idea.preavis_semaines + " sem.");
    row("Conditions nécessaires", E.withoutVerificationLabels(idea.conditions_activite));
    row("Meilleure période", idea.meilleure_periode.map((month) => E.mois[month]).join(", "));
    const firstMonth = E.mois[idea.saison_debut_mois];
    const lastMonth = E.mois[idea.saison_fin_mois];
    row("Récurrence", firstMonth && lastMonth
      ? "Chaque année · " + (firstMonth === lastMonth ? firstMonth : firstMonth + " à " + lastMonth)
      : idea.recurrence_mois ? "Tous les " + idea.recurrence_mois + " mois" : null);
    row("Lieu de départ", departure);
    const planning = idea.parametres_creneau;
    if (planning) {
      if (planning.source_trajets === "google_maps") row("Source du trajet", "Google Maps · voiture, hors trafic en direct");
      if (Array.isArray(planning.hypotheses) && planning.hypotheses.length) {
        row("Valeurs par défaut à l’import", planning.hypotheses.join(" · "));
      }
      const days = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
      row("Temps à prévoir", planning.duree_minutes + " min d’activité · " + planning.aller_minutes
        + " min à l’aller · " + planning.retour_minutes + " min de retour");
      row("Jours possibles", planning.jours.map((day) => days[day - 1]).join(", ") + (planning.demi_journee_flexible ? " · demi-journée flexible" : " à " + planning.heure_activite));
      if (planning.weekend) row("Week-end", (planning.vendredi_soir ?  "Départ vendredi à "
        + planning.heure_vendredi + " · " : "") + "Départ du lieu " + days[(5 + planning.retour_decalage) % 7]
        + " à " + planning.heure_retour);
    } else row("Créneau à réserver", idea.brouillon_creneau ? "Brouillon enregistré · à compléter"
      : idea.proposition_creneau ? "Proposition de Claude" : "À compléter");
    row("Sortie", E.modalites[idea.modalite]);
    row("Mots-clés", idea.tags.join(", "));
    row("Notes", idea.notes);
    row("Source", external("Consulter la source", idea.source_url));
  }

  function scoreCell(label, value, accent) {
    const cell = el("div", null, "score");
    cell.append(el("strong", value == null ? "—" : E.number.format(value), accent ? "couple" : ""));
    cell.append(el("p", label, "score-label"));
    return cell;
  }

  function scoreForm(label, value, step, action) {
    const form = el("form");
    const input = el("input");
    input.type = "number";
    input.name = "score";
    input.min = 0;
    input.max = 10;
    input.step = step;
    input.value = value ?? "";
    input.required = step === "1";
    input.setAttribute("aria-label", label);
    const feedback = el("p");
    form.append(input, el("button", "Valider"), feedback);
    E.bind(form, feedback, (values) => {
      const raw = values.get("score");
      return action(raw === "" ? null : Number(raw));
    });
    return form;
  }

  function addMonths(value, amount) {
    const [year, month, day] = value.split("-").map(Number);
    const target = new Date(Date.UTC(year, month - 1 + amount, 1));
    const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(day, last));
    return target.toISOString().slice(0, 10);
  }

  async function followControls(ctx, members) {
    const role = await data(sb.rpc("sorties_suivi_role", { p_espace: ctx.space.id })).catch(() => null);
    if (!role) return;
    const section = $("#following");
    const controls = $("#following-controls");
    const feedback = $("#following-status");
    const status = { en_attente: "Demande en attente", accepte: "Suivi accepté", refuse: "Suivi refusé" };
    section.hidden = false;
    async function render() {
      const follows = await pages(() => sb.from("sorties_suivis").select("demandeuse,statut")
        .eq("espace_id", ctx.space.id).eq("idee_id", id).order("demandeuse"));
      controls.replaceChildren();
      if (role === "demande") {
        const mine = follows.find((row) => row.demandeuse === ctx.user.id);
        const line = el("div", null, "actions");
        line.append(el("p", mine ? status[mine.statut] : "Recevoir une notification pour cette idée si votre demande est acceptée."));
        line.append(action(mine ? "Retirer le suivi" : "Demander à suivre", () =>
          sb.rpc("sorties_demander_suivi", { p_idee: id, p_activer: !mine })));
        controls.append(line);
        return;
      }
      if (!follows.length) controls.append(el("p", "Aucune demande pour cette idée."));
      for (const row of follows) {
        const name = members.find((member) => member.user_id === row.demandeuse)?.prenom_affiche || "Membre de l’espace";
        const line = el("div", null, "actions");
        line.append(el("p", name + " · " + status[row.statut]));
        const decide = (accepted) => sb.rpc("sorties_decider_suivi",
          { p_idee: id, p_demandeuse: row.demandeuse, p_accepter: accepted });
        if (row.statut === "en_attente") line.append(action("Accepter", () => decide(true)), action("Refuser", () => decide(false)));
        if (row.statut === "accepte") line.append(action("Révoquer le suivi", () => decide(false)));
        controls.append(line);
      }
    }
    function action(label, operation) {
      const button = el("button", label);
      button.type = "button";
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await data(operation());
          await render();
          E.message(feedback, "Suivi enregistré.");
        } catch {
          E.message(feedback, "Le suivi n’a pas pu être enregistré. Réessayez.", true);
        } finally {
          button.disabled = false;
        }
      });
      return button;
    }
    await render();
  }

  E.boot("fiche", async (ctx) => {
    let idea = await E.ideaById(ctx, id);
    if (!idea) return E.ideaGone(ctx);
    const scope = { espace: ctx.space.id };
    const { places, principal } = await E.departureSettings(ctx).catch(() => ({ places: [] }));
    const addresses = window.EurekaAddresses;
    const addressType = E.params.get("adresses");
    const fromMap = addressType === "carte";
    const back = $(".back");
    back.href = fromMap || Object.hasOwn(addresses.kinds, addressType)
      ? E.url("adresses.html", { ...scope, type: addressType, ville: E.params.get("ville"), q: E.params.get("q"), genre: E.params.get("genre"), categorie: E.params.get("categorie"), arrivee: E.params.get("arrivee"), depart: E.params.get("depart") })
      : E.url("", scope);
    if (fromMap) back.textContent = "← Carte";
    if (fromMap || Object.hasOwn(addresses.kinds, addressType)) {
      let start;
      window.addEventListener("touchstart", (event) => {
        const point = event.touches[0];
        start = event.touches.length === 1 && point.clientX <= 28 ? { x: point.clientX, y: point.clientY } : null;
      }, { passive: true });
      window.addEventListener("touchend", (event) => {
        if (!start) return;
        const point = event.changedTouches[0];
        if (point.clientX - start.x > 80 && Math.abs(point.clientY - start.y) < 45) {
          if (document.referrer.startsWith(location.origin + "/eureka/adresses.html")) window.history.back();
          else location.assign(back.href);
        }
        start = null;
      }, { passive: true });
      window.addEventListener("touchcancel", () => { start = null; }, { passive: true });
    }
    $("#edit").href = E.url("editer.html", { ...scope, id });
    $("#complete-idea").href = $("#edit").href + "#completer-ia";
    let photoEditing = false;
    function restaurantMedia() {
      const section = $("#restaurant-media");
      const menu = E.safeUrl(idea.restaurant_media?.menu?.url);
      const gallery = $("#restaurant-dishes");
      const dishes = Array.isArray(idea.restaurant_media?.dishes) ? idea.restaurant_media.dishes
        .filter((item) => E.safeUrl(item?.url)).slice(0, 3) : [];
      $("#restaurant-menu").replaceChildren(...(menu ? [external("Voir la carte · " + (idea.restaurant_media.menu.label || "Menu officiel"), menu)] : []));
      gallery.replaceChildren(...dishes.map((item) => {
        const figure = el("div");
        const visual = E.visual(item.url);
        if (item.label) visual.querySelector("img").alt = item.label;
        figure.append(visual);
        if (E.safeUrl(item.source)) figure.append(external("Source officielle", item.source));
        return figure;
      }));
      section.hidden = addresses.kind(idea) !== "restaurant" || (!menu && !dishes.length);
    }

    async function showIdea() {
      const query = (columns) => pages(() => sb.from("sorties_photos")
        .select(columns).eq("idee_id", id).order("position").order("chemin"));
      const photos = await query("chemin,position,categorie").then((rows) => {
        photoEditing = ctx.editor;
        return rows;
      }).catch(() => query("chemin,position").catch(() => []));
      const signed = await E.signedPhotos([idea.image_path, ...photos.map((row) => row.chemin)]).catch(() => new Map());
      const cover = E.visual(signed.get(idea.image_path) || idea.image_path,
        Array.isArray(idea.illustrations_sources) ? idea.illustrations_sources.map((item) => item?.url) : []);
      const old = $("#hero > .visual");
      if (old) old.replaceWith(cover);
      else $("#hero").prepend(cover);
      const extras = photos.filter((row) => row.chemin !== idea.image_path && signed.has(row.chemin));
      const memories = extras.filter((row) => row.categorie === "souvenir");
      const illustrations = extras.filter((row) => row.categorie !== "souvenir");
      $("#gallery").replaceChildren(...illustrations.map((row) => E.visual(signed.get(row.chemin))));
      $("#souvenirs-gallery").replaceChildren(...memories.map((row) => E.visual(signed.get(row.chemin))));
      $("#gallery-section").hidden = !illustrations.length && !photoEditing;
      $("#souvenirs-section").hidden = !memories.length && !photoEditing;
      $("#urgent").hidden = idea.urgence < 4;
      $("#meta").textContent = E.meta(idea);
      const season = $("#season-badge");
      season.textContent = E.saisons[idea.saison_activite] || "";
      season.hidden = !season.textContent;
      $("#title").textContent = idea.titre;
      $("#pitch").textContent = idea.accroche || "";
      $("#pitch").hidden = !idea.accroche;
      E.renderDescription($("#description"), idea.description);
      $("#description-section").hidden = !idea.description;
      document.title = idea.titre + " · Eurêka";
      const departure = places.find((place) => place.id === idea.lieu_depart_id) || places.find((place) => place.par_defaut);
      details(idea, departure?.nom || "Nyon");
      const profile = $("#restaurant-profile");
      const badges = addresses.distinctions(idea);
      const labels = [addresses.types[idea.type_restaurant], ...(idea.styles_cuisine || [])].filter(Boolean);
      profile.replaceChildren(el("p", labels.join(" · ")), badges);
      profile.hidden = addresses.kind(idea) !== "restaurant" || (!labels.length && !badges.childElementCount);
      restaurantMedia();
      map(idea);
    }
    await showIdea();

    const findIllustrations = $("#find-illustrations");
    findIllustrations.hidden = !ctx.editor;
    if (ctx.editor) {
      const feedback = $("#illustration-status");
      const choices = $("#illustration-choices");
      findIllustrations.addEventListener("click", async () => {
        findIllustrations.disabled = true;
        choices.replaceChildren();
        E.message(feedback, "Recherche sur les pages sources…");
        try {
          const { covers, dishes, menu } = await data(sb.functions.invoke("sorties-enrich", {
            body: { action: "illustrer_fiche", id, espace: ctx.space.id }
          }));
          if (menu || dishes.length) {
            const previous = idea.restaurant_media || {};
            await changeIdea({ restaurant_media: { menu: menu || previous.menu || null,
              dishes: dishes.length ? dishes : previous.dishes || [] } });
            restaurantMedia();
          }
          for (const item of covers) {
            if (!E.safeUrl(item.url)) continue;
            const row = el("li");
            const choose = el("button", "Choisir comme couverture");
            choose.type = "button";
            row.append(E.visual(item.url), choose);
            if (E.safeUrl(item.source)) row.append(external("Voir la source", item.source));
            choose.addEventListener("click", async () => {
              for (const button of choices.querySelectorAll("button")) button.disabled = true;
              try {
                await changeIdea({ image_path: item.url, illustrations_sources: covers });
                await showIdea();
                choices.replaceChildren();
                E.message(feedback, "Couverture mise à jour.");
              } catch {
                E.message(feedback, "Impossible d’enregistrer la couverture.", true);
              } finally {
                for (const button of choices.querySelectorAll("button")) button.disabled = false;
              }
            });
            choices.append(row);
          }
          E.message(feedback, choices.childElementCount ? "Choisis une couverture dans les résultats."
            : (menu || dishes.length) ? "Menu ou photos de plats mis à jour." : "Aucune illustration exploitable sur les pages sources.");
        } catch {
          E.message(feedback, "Impossible de rechercher des illustrations pour le moment.", true);
        } finally {
          findIllustrations.disabled = false;
        }
      });
    }

    if (photoEditing) {
      const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
      for (const [selector, category] of [["#illustration-form", "illustration"], ["#souvenirs-form", "souvenir"]]) {
        const form = $(selector);
        const input = form.elements.photos;
        const paste = $(".paste-photo", form);
        const feedback = $(".photo-status", form);
        let uploads = [];
        function selectPhotos(files, fromClipboard = false) {
          const chosen = category === "illustration" ? files.slice(0, 1) : files;
          const selected = chosen.map((file) => ({
            file, name: crypto.randomUUID() + "." + extensions[file.type], complete: false
          }));
          uploads = fromClipboard && category === "souvenir" ? [...uploads, ...selected] : selected;
          const count = uploads.filter((upload) => !upload.complete).length;
          E.message(feedback, count === 1 ? "1 photo prête à ajouter." :
            count ? count + " photos prêtes à ajouter." : "");
        }
        input.addEventListener("change", () => selectPhotos([...input.files]));
        paste.addEventListener("click", async () => {
          try {
            const files = await E.clipboardPhotos(extensions);
            if (!files.length) throw new Error();
            if (input.disabled) return;
            input.value = "";
            selectPhotos(files, true);
          } catch {
            E.message(feedback, "Aucune image accessible dans le presse-papiers. Copiez une image ou choisissez un fichier.", true);
          }
        });
        form.addEventListener("paste", (event) => {
          const files = [...event.clipboardData.files].filter((file) => extensions[file.type]);
          if (!files.length || input.disabled) return;
          event.preventDefault();
          input.value = "";
          selectPhotos(files, true);
        });
        form.hidden = false;
        E.bind(form, feedback, async () => {
          if (!uploads.length || uploads.some(({ file }) => !extensions[file.type] || !file.size || file.size > 5_000_000)) {
            throw new E.UserError("Choisis des images JPEG, PNG ou WebP de 5 Mo maximum chacune.");
          }
          input.disabled = paste.disabled = true;
          try {
            for (const upload of uploads) {
              if (upload.complete) continue;
              const path = [ctx.space.id, ctx.user.id, "fiche", id, upload.name].join("/");
              const storage = sb.storage.from("eureka-photos");
              const { error } = await storage.upload(path, upload.file, { contentType: upload.file.type });
              if (error && error.error !== "Duplicate" && String(error.statusCode) !== "409") throw error;
              const linked = await sb.rpc("sorties_ajouter_photo_fiche", {
                p_espace: ctx.space.id, p_idee: id, p_nom: upload.name, p_categorie: category
              });
              if (linked.error) {
                if (["22023", "42501"].includes(linked.error.code)) await storage.remove([path]);
                throw linked.error;
              }
              upload.complete = true;
            }
            input.value = "";
            uploads = [];
            return category === "illustration" ? "Photo de couverture mise à jour." : "Photos souvenirs ajoutées.";
          } finally {
            input.disabled = paste.disabled = false;
            const updated = await E.ideaById(ctx, id).catch(() => null);
            if (updated) {
              idea = updated;
              await showIdea().catch(() => {});
            }
          }
        }, "L’ajout des photos n’a pas pu se terminer. Réessaie avec la même sélection.");
      }
    }

    const [members, options] = await Promise.all([
      pages(() => sb.from("sorties_espace_membres").select("user_id,prenom_affiche").eq("espace_id", ctx.space.id).order("user_id")),
      pages(() => sb.from("sorties_options").select("id,nom,lieu,lat,lng,lien,note,trajet_google").eq("idee_id", id).order("id"))
    ]);
    for (const item of options) {
      const node = el("li");
      node.append(el("strong", item.nom));
      if (item.lieu) node.append(el("p", item.lieu));
      if (item.note) node.append(el("p", item.note, "prose"));
      for (const info of [external("Site de l’option", item.lien), coordinates(item.lat, item.lng) && external("Carte",
        "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(item.lat + "," + item.lng))]) {
        if (info) {
          const line = el("div");
          line.append(info);
          node.append(line);
        }
      }
      $("#options").append(node);
    }
    $("#options-section").hidden = !options.length;

    async function changeIdea(body) {
      idea = await E.mustUpdate(sb.from("sorties_idees").update(body).eq("id", id).eq("espace_id", ctx.space.id));
      statusForm.elements.statut.value = idea.statut;
      const departure = places.find((place) => place.id === idea.lieu_depart_id) || places.find((place) => place.par_defaut);
      details(idea, departure?.nom || "Nyon");
      const profile = $("#restaurant-profile");
      const badges = addresses.distinctions(idea);
      const labels = [addresses.types[idea.type_restaurant], ...(idea.styles_cuisine || [])].filter(Boolean);
      profile.replaceChildren(el("p", labels.join(" · ")), badges);
      profile.hidden = addresses.kind(idea) !== "restaurant" || (!labels.length && !badges.childElementCount);
    }

    async function scores() {
      const [wishes, couple] = await Promise.all([
        pages(() => sb.from("sorties_envies").select("user_id,score").eq("idee_id", id).order("user_id")),
        data(sb.from("sorties_scores_couple").select("score").eq("espace_id", ctx.space.id).eq("idee_id", id).maybeSingle())
      ]);
      const points = new Map(wishes.map((wish) => [wish.user_id, wish.score]));
      const cells = members.map((member) => {
        const value = points.get(member.user_id);
        const cell = scoreCell(member.prenom_affiche, value);
        if (ctx.editor && member.user_id === ctx.user.id) {
          cell.append(scoreForm("Mon score d’envie", value, "1", async (score) => {
            const table = () => sb.from("sorties_envies");
            const update = () => E.mustUpdate(table().update({ score }).eq("idee_id", id).eq("user_id", ctx.user.id));
            if (points.has(ctx.user.id)) await update();
            else {
              const result = await table().insert({ idee_id: id, score });
              if (result.error?.code === "23505") await update();
              else if (result.error) throw result.error;
            }
            await scores();
            E.message(output, "Votre envie est enregistrée.");
            return "Votre envie est enregistrée.";
          }));
        }
        return cell;
      });
      const cell = scoreCell("Couple · " + (idea.score_couple_manuel == null ? "moyenne" : "manuel"), couple?.score, true);
      if (ctx.editor) {
        cell.append(scoreForm("Score couple manuel, vide pour la moyenne", idea.score_couple_manuel, "0.1", async (score) => {
          await changeIdea({ score_couple_manuel: score });
          await scores();
          E.message(output, "Score couple enregistré.");
          return "Score couple enregistré.";
        }));
      }
      $("#scores").replaceChildren(...cells, cell);
    }

    let history = [];
    const seasons = E.annualSeasons(idea);
    const seasonSelect = planForm.elements.saison;
    const dateInput = planForm.elements.date;
    const requestedDate = E.params.get("date");
    if (/^\d{4}-\d{2}-\d{2}$/.test(requestedDate || "")) dateInput.value = requestedDate;
    if (seasons.length) {
      $("#season-picker").hidden = false;
      $("#annual-season").hidden = false;
      seasonSelect.disabled = false;
      E.options(seasonSelect, Object.fromEntries(seasons.map((season) => [season.start, E.seasonLabel(season)])));
      const requested = E.params.get("saison");
      if (seasons.some((season) => season.start === requested)) seasonSelect.value = requested;
      seasonSelect.addEventListener("change", updateSeason);
    }

    function updateSeason() {
      const season = seasons.find((item) => item.start === seasonSelect.value);
      if (!season) return;
      dateInput.min = season.start;
      dateInput.max = season.end;
      if (dateInput.value && (dateInput.value < season.start || dateInput.value > season.end)) dateInput.value = "";
      $("#annual-period").textContent = E.seasonLabel(season);
      const matches = E.seasonOccurrences(season, history);
      const completed = matches.find((item) => item.statut === "faite");
      $("#annual-state").textContent = completed
        ? "Réalisée cette saison le " + E.date(completed.date_realisee || completed.date_cible) + "."
        : matches.length ? "Déjà planifiée pour cette saison."
        : "À planifier au moins une fois cette saison.";
    }

    async function occurrences() {
      history = await pages(() => sb.from("sorties_occurrences")
        .select("id,date_cible,date_realisee,statut,debut_planifie,fin_planifie,destination,option_id,sorties_notes_occurrence(user_id,note,commentaire)")
        .eq("idee_id", id).order("date_cible", { ascending: false }).order("id"));
      const rows = history.map((item) => {
        const node = el("div", null, "occurrence");
        node.append(el("strong", E.date(item.date_cible) + " · " + occurrenceStates[item.statut]));
        if (item.destination) node.append(el("p", item.destination));
        if (item.debut_planifie) node.append(el("p", window.EurekaSlots.describe(window.EurekaSlots.eventSlot(item))));
        if (item.date_realisee) node.append(el("p", "Réalisée le " + E.date(item.date_realisee)));
        const notes = item.sorties_notes_occurrence;
        const own = notes.find((entry) => entry.user_id === ctx.user.id);
        for (const entry of notes) {
          const author = members.find((member) => member.user_id === entry.user_id)?.prenom_affiche || "Ancien membre";
          const text = [entry.note, entry.commentaire].filter(Boolean).join(" — ");
          if (text) node.append(el("p", author + " · " + text, "prose"));
        }
        if (ctx.editor) {
          if (item.statut === "prevue") {
            const completion = el("form", null, "actions");
            const caption = el("label", "Date de réalisation", "grow");
            const done = el("input");
            done.type = "date";
            done.name = "date";
            done.value = item.date_cible;
            done.required = true;
            caption.append(done);
            const feedback = el("p", null, "wide-feedback");
            completion.append(caption, el("button", "Marquer réalisée"), feedback);
            E.bind(completion, feedback, async (values) => {
              await E.mustUpdate(sb.from("sorties_occurrences")
                .update({ statut: "faite", date_realisee: values.get("date") })
                .eq("id", item.id).eq("idee_id", id));
              await occurrences();
              E.message(output, "Occurrence réalisée.");
            });
            node.append(completion, E.unscheduleButton({ ...item, idee_id: id }, ctx.space.id, output, async () => {
              idea = await E.ideaById(ctx, id) || idea;
              statusForm.elements.statut.value = idea.statut;
              if (dateInput.value === item.date_cible) dateInput.value = "";
              await occurrences();
              showPlannedRange();
              refreshQuick();
            }));
          }
          const editor = el("form", null, "actions");
          const label = el("label", "Ma note", "grow");
          const input = el("input");
          input.name = "note";
          input.value = own?.note ?? "";
          input.required = true;
          label.append(input);
          const feedback = el("p", null, "wide-feedback");
          editor.append(label, el("button", "Enregistrer la note"), feedback);
          E.bind(editor, feedback, async (values) => {
            const note = values.get("note").trim();
            if (!note) throw new E.UserError("Saisissez une note.");
            const table = sb.from("sorties_notes_occurrence");
            if (own) await E.mustUpdate(table.update({ note }).eq("occurrence_id", item.id).eq("user_id", ctx.user.id));
            else await data(table.insert({ occurrence_id: item.id, note }));
            await occurrences();
            E.message(output, "Note enregistrée.");
          });
          node.append(editor);
          if (item.statut === "faite" && idea.recurrence_mois && idea.parametres_creneau) {
            const next = el("button", "À reprévoir ?");
            next.type = "button";
            next.addEventListener("click", () => {
              planForm.elements.date.value = addMonths(item.date_realisee || item.date_cible, idea.recurrence_mois);
              planForm.elements.date.dispatchEvent(new Event("input"));
              planForm.elements.date.focus();
            });
            node.append(next);
          }
        }
        return node;
      });
      $("#occurrences").replaceChildren(...(rows.length ? rows : [el("p", "Aucune occurrence pour cette idée.")]));
      updateSeason();
    }

    E.options(statusForm.elements.statut, E.statuts);
    statusForm.elements.statut.value = idea.statut;
    dateInput.value = seasons.length ? "" : idea.date_debut || "";
    E.bind(statusForm, output, async (values) => {
      await changeIdea({ statut: values.get("statut") });
      return "Statut enregistré.";
    });
    const slots = window.EurekaSlots;
    const destinationOptions = options.filter((item) => item.lieu);
    const planningAvailable = idea.parametres_creneau && typeof slots?.slot === "function"
      && (!destinationOptions.length || typeof slots.destinationPicker === "function");
    if (!planningAvailable) {
      if (!addresses.kind(idea)) planForm.before(el("p", idea.parametres_creneau ? "Rouvre Eurêka pour actualiser la planification."
        : "Complète le créneau dans la modification de la fiche avant de planifier."));
      planForm.hidden = true;
    }
    let routedIdea = destinationOptions.length ? null : idea;
    let destinationSelect;
    const quick = $("#quick-plan");
    const quickStatus = $("#quick-plan-status");
    const quickChoices = $("#quick-plan-choices");
    const quickAI = $("#quick-plan-ai");
    let quickRequest = 0;
    let saving = false;
    if (destinationOptions.length && planningAvailable && ctx.editor) {
      const chooser = slots.destinationPicker(ctx.space.id, idea, destinationOptions, null, (option) => {
        routedIdea = option ? slots.forDestination(idea, option) : null;
        showPlannedRange();
        refreshQuick();
      });
      destinationSelect = chooser.querySelector("select");
      quick.before(chooser);
    }
    const plannedRange = el("p");
    plannedRange.setAttribute("role", "status");
    planForm.after(plannedRange);
    function showPlannedRange() {
      const date = dateInput.value;
      const settings = routedIdea?.parametres_creneau;
      const range = planningAvailable && settings && slots.slot(settings, date);
      const next = history.filter((item) => item.statut === "prevue" && item.date_cible >= E.swissDay())
        .sort((a, b) => a.date_cible.localeCompare(b.date_cible))[0];
      const saved = history.find((item) => item.statut === "prevue" && item.date_cible === date) || (!date && next);
      const option = options.find((item) => saved && item.id === saved.option_id);
      const weatherIdea = routedIdea?.destination ? routedIdea : saved?.destination
        ? { ...idea, ville: saved.destination, destination: saved.destination, lat: option?.lat ?? option?.trajet_google?.lat,
          lng: option?.lng ?? option?.trajet_google?.lng } : idea;
      window.EurekaWeather?.(weatherIdea, date || next?.date_cible, principal);
      const weekend = $("#weekend-addresses");
      const rangeToUse = date && range ? range : saved?.debut_planifie ? slots.eventSlot(saved) : null;
      const links = addresses.forWeekend(weatherIdea, ctx.space.id, rangeToUse, date || next?.date_cible);
      weekend.hidden = !links.length;
      $(".actions", weekend).replaceChildren(...links);
      plannedRange.textContent = range ? (settings.demi_journee_flexible
        ? "Une demi-journée libre sera recherchée à cette date." : slots.describe(range)) : "";
    }
    dateInput.addEventListener("input", showPlannedRange);
    seasonSelect.addEventListener("change", () => {
      showPlannedRange();
      refreshQuick();
    });

    async function showRecommendation(group, range, current) {
      const week = el("div");
      const weather = el("div");
      group.append(el("strong", "Calendrier de la semaine"), week, el("strong", "Météo du jour proposé"), weather);
      if (window.EurekaWeatherForDay) window.EurekaWeatherForDay(current, range.day, principal, weather);
      else weather.textContent = "Prévision indisponible.";
      const offset = (new Date(range.day + "T00:00Z").getUTCDay() + 6) % 7;
      const monday = Date.parse(range.day + "T00:00Z") - offset * 86_400_000;
      const days = Array.from({ length: 7 }, (_, i) => new Date(monday + i * 86_400_000).toISOString().slice(0, 10));
      const format = new Intl.DateTimeFormat("fr-CH", { weekday: "short", timeZone: "UTC" });
      week.textContent = "Chargement de la semaine…";
      try {
        const first = slots.bounds(days[0]);
        const last = slots.bounds(days.at(-1));
        const [occupied, coverage] = await Promise.all([
          slots.occupiedRanges(ctx.space.id, { debut: first.debut, fin: last.fin }), E.calendarCoverage(ctx.space.id)
        ]);
        const list = el("ul", null, "list quick-week");
        for (const day of days) {
          const bounds = slots.bounds(day);
          const proposed = slots.overlap(bounds, range);
          const busy = occupied.some((item) => slots.overlap(item, bounds));
          const label = format.format(new Date(day + "T00:00Z")) + " " + E.date(day);
          const cell = el("li");
          cell.append(el("span", label), el("small", proposed ? "Proposé" : busy ? "Occupé en partie ou toute la journée"
            : coverage && day >= E.swissDay() && day < coverage ? "Sans conflit connu" : "À vérifier"));
          if (proposed) cell.classList.add("quick-week-proposed");
          list.append(cell);
        }
        week.replaceChildren(list);
      } catch {
        week.textContent = "Calendrier de la semaine indisponible.";
      }
    }

    function quickButton(range, label, reason) {
      const group = el("li");
      group.append(el("strong", label), el("p", slots.describe(range)));
      if (reason) group.append(el("p", reason));
      const button = el("button", "Planifier le " + E.date(range.day));
      button.type = "button";
      const request = quickRequest;
      button.addEventListener("click", async () => {
        if (request !== quickRequest || saving || destinationSelect?.disabled || (routedIdea?.parametres_creneau?.optionId ?? null) !== (range.optionId ?? null)) return;
        saving = button.disabled = true;
        try {
          if (savedDate !== range.day) {
            const [occupied, coverage] = await Promise.all([
              slots.occupiedRanges(ctx.space.id, range), E.calendarCoverage(ctx.space.id)
            ]);
            if (request !== quickRequest || destinationSelect?.disabled) return;
            if (!coverage || range.fin > slots.bounds(coverage).debut) {
              throw new E.UserError("Synchronise l’agenda iCloud pour confirmer la disponibilité.");
            }
            if (range.debut <= Date.now() || occupied.some((item) => slots.overlap(item, range))) {
              throw new E.UserError("Ce créneau n’est plus libre. Les propositions ont été actualisées.");
            }
          }
          const message = await savePlan(range.day, () => range);
          dateInput.value = range.day;
          showPlannedRange();
          E.message(output, message);
          refreshQuick();
        } catch (error) {
          E.message(output, error instanceof E.UserError ? error.message : "Impossible de planifier ce créneau.", true);
          if (savedDate !== range.day) refreshQuick();
        } finally {
          saving = button.disabled = false;
        }
      });
      group.append(button);
      return group;
    }

    async function refreshQuick() {
      const request = ++quickRequest;
      quick.hidden = !ctx.editor || !planningAvailable || typeof slots.quickCandidates !== "function";
      if (quick.hidden) return;
      quickChoices.replaceChildren();
      quickAI.hidden = true;
      quickAI.onclick = null;
      const current = routedIdea?.destination ? routedIdea : routedIdea && idea;
      if (!current) return E.message(quickStatus, "Choisis une destination pour voir les créneaux.");
      const season = seasons.find((item) => item.start === seasonSelect.value);
      if (history.some((item) => item.statut === "prevue"
          && (!season || (item.date_cible >= season.start && item.date_cible <= season.end)))) {
        return E.message(quickStatus, "Cette activité est déjà programmée.");
      }
      E.message(quickStatus, "Recherche des créneaux libres…");
      try {
        const free = await slots.quickCandidates(ctx.space.id, current, season);
        if (request !== quickRequest) return;
        if (!free.length) return E.message(quickStatus, "Aucun créneau libre sur la période synchronisée.");
        E.message(quickStatus, "");
        quickChoices.append(quickButton(free[0], "Prochain créneau libre"));
        const weeks = new Map();
        const clock = new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
        for (const range of free) {
          const week = Math.floor((Date.parse(range.day) + 3 * 86_400_000) / 604_800_000);
          if (!weeks.has(week)) weeks.set(week, range);
        }
        const alternatives = [...weeks.values()].slice(0, 19);
        quickAI.hidden = false;
        quickAI.disabled = false;
        quickAI.onclick = async () => {
          quickAI.disabled = true;
          E.message(quickStatus, "Claude compare les créneaux disponibles…");
          try {
            const result = await data(sb.functions.invoke("sorties-enrich", { body: {
              action: "recommander_creneau", id, espace: ctx.space.id,
              creneaux: alternatives.map((range) => ({ jour: range.day,
                horaire: clock.format(range.debut) + " à " + clock.format(range.fin) }))
            } }));
            if (request !== quickRequest) return;
            const recommendations = result.recommandations || (Number.isInteger(result.indice) ? [result] : []);
            if (!recommendations.length) throw new Error();
            E.message(quickStatus, "");
            for (const [index, { indice, raison }] of recommendations.entries()) {
              const recommendation = alternatives[indice];
              if (!recommendation) continue;
              const card = quickButton(recommendation, "Recommandation de Claude " + (index + 1), raison);
              quickChoices.append(card);
              showRecommendation(card, recommendation, current);
            }
            quickAI.hidden = true;
          } catch {
            if (request !== quickRequest) return;
            E.message(quickStatus, "La recommandation IA est indisponible. Le prochain créneau reste réservable.", true);
            quickAI.disabled = false;
          }
        };
      } catch (error) {
        if (request === quickRequest) E.message(quickStatus, error instanceof E.UserError ? error.message : "Impossible de vérifier les disponibilités.", true);
      }
    }
    let savedDate;
    E.bind(planForm, output, async (values) => {
      const date = values.get("date");
      const season = seasons.find((item) => item.start === values.get("saison"));
      if (seasons.length && (!season || date < season.start || date > season.end)) {
        throw new E.UserError("Choisis une date dans la saison sélectionnée.");
      }
      if (!planningAvailable) throw new E.UserError("Le créneau est indisponible.");
      if (destinationSelect?.disabled) throw new E.UserError("Attends le calcul du trajet.");
      if (!routedIdea) throw new E.UserError("Choisis une destination.");
      if (saving) throw new E.UserError("Une planification est déjà en cours.");
      saving = true;
      try {
        const message = await savePlan(date, () => slots.findForDate(ctx.space.id, routedIdea.parametres_creneau, date));
        refreshQuick();
        return message;
      } finally {
        saving = false;
      }
    });

    async function savePlan(date, getRange) {
      if (savedDate !== date && !history.some((item) => item.date_cible === date && item.statut === "prevue")) {
        const range = await getRange();
        await data(sb.from("sorties_occurrences").insert(slots.occurrence(id, range))).catch((error) => {
          if (error.code === "23P01") throw new E.UserError("Ce créneau chevauche une sortie déjà planifiée.");
          throw error;
        });
        savedDate = date;
      }
      try {
        await changeIdea({ statut: "planifiee" });
        await occurrences();
      } catch {
        throw new E.UserError("Le créneau existe, mais l’affichage ou le statut n’a pas pu être actualisé. Vous pouvez réessayer.");
      }
      savedDate = undefined;
      return "Sortie planifiée pour le " + E.date(date) + ".";
    }

    await Promise.all([scores(), occurrences()]);
    showPlannedRange();
    $("#edit-actions").hidden = !ctx.editor;
    $("#idea").hidden = false;
    refreshQuick();
    E.watchIdea(ctx, idea);
    followControls(ctx, members).catch(() => E.message($("#following-status"), "Le suivi est indisponible.", true));

    let importId = E.params.get("import");
    if (!importId && idea.a_verifier.import) {
      const imports = await data(sb.from("sorties_inbox").select("id").eq("espace_id", ctx.space.id)
        .eq("idee_id", id).eq("user_id", ctx.user.id).limit(1)).catch(() => []);
      importId = imports[0]?.id;
    }
    if (!importId || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(importId)) return;
    const section = $("#import-section");
    const label = $("#import-status");
    const retry = $("#retry-import");
    let deadline = Date.now() + 155_000;
    let refreshed = false;
    section.hidden = false;
    async function progress() {
      try {
        const row = await data(sb.from("sorties_inbox").select("statut,erreur,alerte_budget")
          .eq("id", importId).eq("espace_id", ctx.space.id).eq("idee_id", id).maybeSingle());
        if (!row) {
          section.hidden = true;
          return;
        }
        const budget = row.alerte_budget ? " Le seuil de 70 % du budget mensuel de l’espace est atteint ou le coût prévu dépasse le solde." : "";
        const expired = Date.now() >= deadline;
        if (row.statut === "traite") {
          if (!refreshed) {
            idea = await E.ideaById(ctx, id) || idea;
            await showIdea();
            refreshed = true;
          }
          E.message(label, (row.erreur || "Enrichissement terminé.") + budget);
          retry.hidden = true;
        } else if (row.statut === "echec" || expired || row.statut === "nouveau") {
          E.message(label, (row.erreur || "La fiche est enregistrée. L’enrichissement peut être relancé.") + budget, row.statut === "echec");
          retry.hidden = !ctx.editor;
        } else {
          E.message(label, "Fiche enregistrée. Enrichissement en cours…" + budget);
          retry.hidden = true;
          setTimeout(progress, 3000);
        }
      } catch {
        E.message(label, "Le suivi est indisponible. La fiche est enregistrée.", true);
        retry.hidden = !ctx.editor;
      }
    }
    retry.addEventListener("click", async () => {
      retry.disabled = true;
      try {
        await data(sb.functions.invoke("sorties-enrich", { body: { id: importId, espace: ctx.space.id, reprendre: true } }));
        deadline = Date.now() + 155_000;
        await progress();
      } catch {
        E.message(label, "Impossible de relancer l’enrichissement. Réessayez.", true);
      } finally {
        retry.disabled = false;
      }
    });
    await progress();
  });
})();
