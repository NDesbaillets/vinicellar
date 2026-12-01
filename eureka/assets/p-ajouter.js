(() => {
  const E = window.Eureka;
  const { sb, $, el } = E;
  const form = $("#quick-form");
  const feedback = $("#quick-info");
  const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
  const selected = [];
  let busy = false;
  let pending = null;
  const draftKey = "eureka.partage";
  if (location.hash.startsWith("#text=")) {
    try {
      form.elements.source.value = decodeURIComponent(location.hash.slice(6)).slice(0, 8000);
      sessionStorage.setItem(draftKey, form.elements.source.value);
    } catch { /* Lien tronqué ou stockage indisponible. */ }
    history.replaceState(null, "", location.pathname + location.search);
  }
  try {
    if (!form.elements.source.value) form.elements.source.value = sessionStorage.getItem(draftKey) || "";
  } catch { /* Le formulaire peut être rempli à la main. */ }

  function renderPhotos() {
    const list = $("#selected-photos");
    list.replaceChildren(...selected.map((file, index) => {
      const row = el("li");
      const remove = el("button", "Retirer");
      remove.type = "button";
      remove.disabled = busy;
      remove.setAttribute("aria-label", "Retirer " + file.name);
      remove.addEventListener("click", () => {
        selected.splice(index, 1);
        pending = null;
        renderPhotos();
      });
      row.append(el("span", file.name), remove);
      return row;
    }));
  }

  function take(files) {
    if (busy) return;
    if (files.some((file) => !extensions[file.type] || file.size === 0 || file.size > 5_000_000)) {
      E.message(feedback, "Choisissez des photos JPEG, PNG ou WebP de 5 Mo maximum chacune.", true);
    } else if (files.length + selected.length > 5) {
      E.message(feedback, "Vous pouvez joindre jusqu’à 5 photos.", true);
    } else if (files.length) {
      selected.push(...files);
      pending = null;
      E.message(feedback);
      renderPhotos();
    }
  }

  form.elements.photos.addEventListener("change", (event) => {
    take([...event.target.files]);
    event.target.value = "";
  });
  $("#choose-photos").addEventListener("click", () => form.elements.photos.click());
  $("#camera").addEventListener("click", () => $("#camera-input").click());
  $("#camera-input").addEventListener("change", (event) => {
    take([...event.target.files]);
    event.target.value = "";
  });
  $("#paste").addEventListener("click", async () => {
    try {
      const images = await E.clipboardPhotos(extensions);
      if (!images.length) throw new Error();
      take(images);
    } catch {
      E.message(feedback, "Aucune photo accessible dans le presse-papiers. Choisissez-la dans vos fichiers ou prenez-la avec l’appareil photo.", true);
    }
  });
  document.addEventListener("paste", (event) => {
    const files = [...event.clipboardData.files].filter((file) => file.type.startsWith("image/"));
    if (!files.length || form.hidden || busy) return;
    event.preventDefault();
    take(files);
  });
  form.elements.source.addEventListener("input", () => { pending = null; });

  async function setupSuggestions(ctx) {
    const typePicker = form.elements.etablissement;
    const { places, principal } = await E.departureSettings(ctx);
    if (!principal) return;
    const discoveries = window.EurekaDiscoveries;
    const section = $("#add-suggestions");
    const picker = $("#add-suggestions-place"), button = $("#add-suggestions-search");
    const output = $("#add-suggestions-status"), list = $("#add-suggestions-results");
    const scope = { espace: ctx.space.id };
    const key = "eureka.depart." + ctx.user.id + "." + scope.espace;
    const cache = new Map();
    const resultLink = $("#add-suggestions-map");
    resultLink.href = E.url("adresses.html", { ...scope, type: "carte", genre: "restaurant" });
    const other = $("#add-suggestions-other"), input = $("#add-suggestions-city");
    const locationStatus = $("#add-suggestions-location");
    let nearby = null;
    let locateRequest = 0;

    E.options(picker, { ...Object.fromEntries(places.map(({ id, nom }) => [id, nom])),
      other: "Autre ville ou région", nearby: "Près de moi" });
    picker.value = principal.id;
    section.hidden = false;

    function selection() {
      const saved = places.find(({ id }) => id === picker.value);
      if (saved) return { departure: saved, queryPlace: saved, zone: "" };
      const zone = picker.value === "other" ? (input.value.trim() || null) : nearby?.label;
      return { departure: principal, queryPlace: { ville: picker.value === "nearby" ? nearby?.city : zone }, zone };
    }

    function render() {
      const { departure, zone } = selection();
      const establishment = typePicker.value;
      const key = JSON.stringify([establishment, departure.id, zone]);
      const ready = zone === "" || !!zone;
      const result = ready && cache.get(key);
      other.hidden = picker.value !== "other";
      locationStatus.hidden = picker.value !== "nearby";
      button.disabled = !ready || !!result?.loading;
      button.hidden = !!result?.items?.length;
      resultLink.hidden = establishment !== "restaurant" || !result?.items?.length;
      E.message(output, result?.loading ? "Recherche sur les sites de référence…"
        : result?.error || (result?.items?.length === 0 ? "Aucune nouvelle idée trouvée pour ce lieu." : ""), !!result?.error);
      list.replaceChildren(...(result?.items || []).map((item) => discoveries.card(item, scope, departure, false, establishment)));
    }

    async function locate() {
      const request = ++locateRequest;
      nearby = null;
      render();
      E.message(locationStatus, "Localisation de la commune…");
      try {
        const { coords } = await new Promise((resolve, reject) => {
          if (!navigator.geolocation) return reject(new Error());
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10_000, maximumAge: 60_000 });
        });
        if (request !== locateRequest) return;
        const params = new URLSearchParams({ lat: coords.latitude.toFixed(2), lon: coords.longitude.toFixed(2), lang: "fr", limit: "3" });
        const response = await fetch("https://photon.komoot.io/reverse?" + params, { signal: AbortSignal.timeout(5000), referrerPolicy: "no-referrer" });
        if (!response.ok) throw new Error();
        const { features } = await response.json();
        if (request !== locateRequest) return;
        for (const { properties: place } of features || []) {
          const city = place?.city || place?.town || place?.village || place?.municipality
            || (["city", "town", "village", "municipality"].includes(place?.type) ? place.name : "");
          if (!city) continue;
          nearby = { city, label: [city, place.country].filter(Boolean).join(", ") };
          break;
        }
        if (!nearby) throw new Error();
        E.message(locationStatus, "Autour de " + nearby.label);
      } catch (error) {
        if (request !== locateRequest) return;
        E.message(locationStatus, error?.code === 1 ? "Localisation refusée. Choisis « Autre ville ou région »."
          : "Impossible de trouver ta commune. Choisis « Autre ville ou région ».", true);
      }
      render();
    }

    typePicker.addEventListener("change", render);
    picker.addEventListener("change", () => {
      locateRequest++;
      if (picker.value === "nearby") locate();
      else render();
    });
    input.addEventListener("input", render);
    button.addEventListener("click", async () => {
      const { departure, queryPlace, zone } = selection();
      if (zone !== "" && !zone) return;
      const establishment = typePicker.value;
      const cacheKey = JSON.stringify([establishment, departure.id, zone]);
      if (cache.get(cacheKey)?.loading) return;
      cache.set(cacheKey, { loading: true });
      render();
      try {
        const items = await discoveries.find(scope, { lieu_depart_id: departure.id, inspiration: true,
          ...(zone ? { zone_recherche: zone } : {}),
          ...(establishment !== "activite" ? { type_etablissement: establishment } : {}),
          sources: discoveries.searchSources(key, queryPlace, establishment) });
        cache.set(cacheKey, { items: items.slice(0, 10) });
        if (establishment === "restaurant" && items.length) {
          try { sessionStorage.setItem("eureka.suggestions.carte." + ctx.user.id + "." + scope.espace,
            JSON.stringify(items.slice(0, 10))); } catch { /* Session facultative. */ }
        }
      } catch (error) {
        const response = await error.context?.json?.().catch(() => null);
        cache.set(cacheKey, { error: response?.message || "Impossible de rechercher des idées pour le moment." });
      }
      render();
    });
    render();
  }

  E.boot("ajout", async (ctx) => {
    if (!ctx.editor) throw new E.UserError("Cet espace est en lecture seule pour votre compte.");
    const scope = { espace: ctx.space.id };
    $("#cancel-top").href = E.url("", scope);
    const typePicker = form.elements.etablissement;
    const requested = E.params.get("etablissement");
    if (["activite", "restaurant", "hotel"].includes(requested)) typePicker.value = requested;
    const updateType = () => {
      $("#manual").href = E.url("editer.html", { ...scope, etablissement: typePicker.value });
      $("h1").textContent = { activite: "Ajouter une idée", restaurant: "Ajouter un restaurant",
        hotel: "Ajouter un hébergement" }[typePicker.value];
    };
    typePicker.addEventListener("change", updateType);
    updateType();
    E.bind(form, $("#quick-status"), async (fields) => {
      if (busy) return;
      const input = fields.get("source").trim();
      const url = /^https:\/\/\S+$/i.test(input) ? E.safeUrl(input) : null;
      const type = url ? "lien" : selected.length ? "photo" : "texte";
      if (!input && !selected.length) throw new E.UserError("Saisissez un texte, un lien ou ajoutez une photo.");
      busy = true;
      renderPhotos();
      const controls = [typePicker, form.elements.source, $("#choose-photos"), $("#camera"), $("#paste")];
      controls.forEach((control) => { control.disabled = true; });
      try {
        pending ||= { id: crypto.randomUUID(), paths: [] };
        for (const [i, file] of selected.entries()) {
          if (pending.paths[i]) continue;
          const key = [ctx.space.id, ctx.user.id, pending.id, (i + 1) + "." + extensions[file.type]].join("/");
          const { error } = await sb.storage.from("eureka-photos").upload(key, file, { contentType: file.type });
          if (error && error.error !== "Duplicate" && error.statusCode !== "409") {
            throw new E.UserError("Un visuel n’a pas pu être envoyé. Réessayez.");
          }
          pending.paths[i] = key;
        }
        const { idee_id } = await E.data(sb.functions.invoke("sorties-enrich", {
          body: { id: pending.id, espace: ctx.space.id, type, contenu: url || input, photos: pending.paths, type_etablissement: fields.get("etablissement") },
        }));
        if (!idee_id) throw new Error();
        try { sessionStorage.removeItem(draftKey); } catch { /* Stockage facultatif. */ }
        location.assign(E.url("fiche.html", { ...scope, id: idee_id, import: pending.id }));
        return "Fiche créée.";
      } finally {
        busy = false;
        controls.forEach((control) => { control.disabled = false; });
        renderPhotos();
      }
    }, "L’ajout est indisponible. Réessayez ou créez l’idée à la main.");
    form.hidden = false;
    setupSuggestions(ctx).catch(() => {});
  });
})();
