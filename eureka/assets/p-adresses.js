(() => {
  const E = window.Eureka;
  const { $, el, params, pages, sb } = E;
  const A = window.EurekaAddresses;
  const locationCache = new Map();
  const arrival = /^\d{4}-\d{2}-\d{2}$/.test(params.get("arrivee") || "") ? params.get("arrivee") : null;
  const departure = /^\d{4}-\d{2}-\d{2}$/.test(params.get("depart") || "") && params.get("depart") > arrival
    ? params.get("depart") : null;
  const hotel = params.get("type") === "hotel";
  const type = hotel ? "hotel" : "restaurant";
  const cityPicker = $("#address-city");
  const search = $("#address-search");
  const mapHost = $("#address-map");
  const mapStatus = $("#address-map-status");
  let map, layer, generation = 0;

  function coordinates(idea) {
    if (idea.lat != null && idea.lng != null) return Promise.resolve([Number(idea.lat), Number(idea.lng)]);
    if (!idea.ville) return Promise.resolve(null);
    if (!locationCache.has(idea.id)) {
      const query = new URLSearchParams({ q: [idea.titre, idea.adresse, idea.ville].filter(Boolean).join(", "), limit: "5" });
      const result = fetch("https://photon.komoot.io/api/?" + query, { signal: AbortSignal.timeout(4000) })
        .then(async (response) => {
          if (!response.ok) return null;
          const { features } = await response.json();
          const match = features?.find(({ properties }) =>
            A.normal(properties?.name) === A.normal(idea.titre)
            && A.normal(properties?.city || properties?.town || properties?.village) === A.normal(idea.ville));
          const [lng, lat] = match?.geometry?.coordinates || [];
          return [lat, lng].every(Number.isFinite) ? [lat, lng] : null;
        }).catch(() => null);
      locationCache.set(idea.id, result);
    }
    return locationCache.get(idea.id);
  }

  E.boot("adresses", async (ctx) => {
    const scope = { espace: ctx.space.id };
    $("#addresses-title").textContent = A.kinds[type];
    $("#address-back").href = E.url("", scope);
    $("#address-add").href = E.url("ajouter.html", { ...scope, etablissement: type });
    $("#address-add").hidden = !ctx.editor;
    const ideas = (await pages(() => sb.from("sorties_idees")
      .select("id,titre,accroche,categorie,type_etablissement,type_restaurant,styles_cuisine,etoiles_michelin,bib_gourmand,note_gault_millau,note_google,ville,adresse,lat,lng,image_path,site_reservation,telephone")
      .eq("espace_id", scope.espace).neq("statut", "archivee").is("fusionnee_dans", null).order("titre").order("id")))
      .filter((idea) => A.kind(idea) === type);
    const cities = [...new Set(ideas.map((idea) => idea.ville).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
    E.options(cityPicker, Object.fromEntries(cities.map((city) => [city, city])), "Toutes les destinations");
    const requested = cities.find((city) => A.normal(city) === A.normal(params.get("ville")));
    if (requested) cityPicker.value = requested;
    else if (params.get("ville")) {
      const option = el("option", params.get("ville"));
      option.value = option.textContent;
      cityPicker.append(option);
      cityPicker.value = option.value;
    }
    const booking = $("#address-booking");
    if (arrival) {
      booking.hidden = false;
      E.message(booking, hotel && departure
        ? "Séjour du " + E.date(arrival) + " au " + E.date(departure) + " · 2 adultes"
        : "Sortie du " + E.date(arrival) + " · 2 personnes");
    }

    function card(idea, signed) {
      const node = el("article", null, "address-card");
      if (signed) {
        const image = el("img");
        image.src = signed;
        image.alt = "";
        image.loading = "lazy";
        node.append(image);
      }
      const heading = el("h3");
      heading.append(E.link(idea.titre, E.url("fiche.html", { ...scope, id: idea.id, adresses: type,
        ville: cityPicker.value, arrivee: arrival, depart: departure })));
      node.append(heading);
      const details = [A.types[idea.type_restaurant], ...(idea.styles_cuisine || []), idea.adresse].filter(Boolean);
      if (details.length) node.append(el("p", details.join(" · ")));
      if (idea.accroche) node.append(el("p", idea.accroche));
      const badges = A.distinctions(idea);
      if (badges.childElementCount) node.append(badges);
      const reservation = A.reservation(idea, arrival, departure);
      const phone = (idea.telephone || "").replace(/[^\d+]/g, "");
      const actions = el("div", null, "actions");
      if (reservation) {
        const link = E.link(hotel ? "Voir les chambres" : "Voir les tables", reservation, "button");
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        actions.append(link);
      }
      if (/^\+?\d+$/.test(phone)) actions.append(E.link("Appeler", "tel:" + phone, "button"));
      if (actions.childElementCount) node.append(actions);
      if (arrival) node.append(el("small", "Disponibilité à vérifier auprès de l’établissement."));
      return node;
    }

    async function render() {
      const request = ++generation;
      const city = cityPicker.value;
      const tokens = A.normal(search.value).split(/\s+/).filter(Boolean);
      const visible = ideas.filter((idea) => (!city || A.normal(idea.ville) === A.normal(city)) &&
        tokens.every((token) => A.normal([idea.titre, idea.ville, A.types[idea.type_restaurant], ...(idea.styles_cuisine || [])].join(" ")).includes(token)));
      const results = $("#address-results");
      results.replaceChildren();
      const groups = new Map();
      for (const idea of visible) {
        const destination = idea.ville || "Destination à préciser";
        if (!groups.has(destination)) groups.set(destination, []);
        groups.get(destination).push(idea);
      }
      for (const [name, entries] of [...groups].sort(([a], [b]) => a.localeCompare(b, "fr"))) {
        const section = el("section");
        section.append(el("h2", name));
        const list = el("div", null, "address-grid");
        list.append(...entries.map((idea) => card(idea)));
        section.append(list);
        results.append(section);
      }
      if (!visible.length) results.append(el("p", "Aucune adresse pour cette recherche."));
      mapHost.hidden = true;
      layer?.clearLayers();
      E.message(mapStatus, "");
      if (!city || !visible.length) return;
      if (!window.L) return E.message(mapStatus, "La carte est indisponible. Les adresses restent affichées.");
      E.message(mapStatus, "Recherche des adresses sur la carte…");
      const points = [];
      for (let i = 0; i < visible.length && request === generation; i += 4) {
        points.push(...await Promise.all(visible.slice(i, i + 4).map(async (idea) => ({ idea, point: await coordinates(idea) }))));
      }
      if (request !== generation) return;
      const located = points.filter(({ point }) => point);
      E.message(mapStatus, located.length < visible.length ? "Les adresses sans position fiable restent disponibles dans la liste." : "");
      if (!located.length) return;
      mapHost.hidden = false;
      if (!map) {
        map = L.map(mapHost, { scrollWheelZoom: false });
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }).addTo(map);
        layer = L.layerGroup().addTo(map);
      }
      map.invalidateSize();
      for (const { idea, point } of located) {
        const marker = L.marker(point, { title: idea.titre, alt: idea.titre }).addTo(layer);
        marker.bindPopup(card(idea));
        marker.on("popupopen", async () => {
          if (!idea.image_path) return;
          const photos = await E.signedPhotos([idea.image_path]).catch(() => new Map());
          if (marker.isPopupOpen()) marker.setPopupContent(card(idea, photos.get(idea.image_path) || E.safeUrl(idea.image_path)));
        });
      }
      map.fitBounds(located.map(({ point }) => point), { padding: [24, 24], maxZoom: 15 });
    }

    cityPicker.addEventListener("change", render);
    search.addEventListener("input", render);
    $("#addresses").hidden = false;
    await render();
  });
})();
