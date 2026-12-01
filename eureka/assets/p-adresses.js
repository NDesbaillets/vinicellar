(() => {
  const E = window.Eureka;
  const { $, el, params, pages, sb } = E;
  const A = window.EurekaAddresses;
  const locationCache = new Map();
  const arrival = /^\d{4}-\d{2}-\d{2}$/.test(params.get("arrivee") || "") ? params.get("arrivee") : null;
  const departure = /^\d{4}-\d{2}-\d{2}$/.test(params.get("depart") || "") && params.get("depart") > arrival
    ? params.get("depart") : null;
  const hotel = params.get("type") === "hotel";
  const mapMode = params.get("type") === "carte";
  const type = mapMode ? "carte" : hotel ? "hotel" : "restaurant";
  const kindPicker = $("#map-kind"), categoryPicker = $("#map-category");
  const kinds = { activite: "Activités", ...A.kinds };
  const cityPicker = $("#address-city");
  const search = $("#address-search");
  const mapHost = $("#address-map");
  const mapStatus = $("#address-map-status");
  let map, mapsLoading, googleRejected = false, generation = 0;

  function normalized(value) {
    return A.normal(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  }

  function searchLocation(query) {
    if (!query) return Promise.resolve([]);
    if (!locationCache.has(query)) {
      const params = new URLSearchParams({ q: query, limit: "6" });
      const task = fetch("https://photon.komoot.io/api/?" + params, { signal: AbortSignal.timeout(4000) })
        .then(async (response) => {
          if (!response.ok) throw new Error();
          const { features } = await response.json();
          return Array.isArray(features) ? features : [];
        }).catch(() => { locationCache.delete(query); return []; });
      locationCache.set(query, task);
    }
    return locationCache.get(query);
  }

  function point(feature) {
    const [lng, lat] = feature?.geometry?.coordinates || [];
    return [lat, lng].every(Number.isFinite) ? [lat, lng] : null;
  }

  function locality(properties) {
    return properties?.city || properties?.town || properties?.village || properties?.municipality || properties?.locality;
  }

  async function placeCenter(city, country) {
    const features = await searchLocation([city, country].filter(Boolean).join(", "));
    const match = features.find(({ properties }) =>
      normalized(properties?.name) === normalized(city) &&
      ["city", "town", "village", "municipality", "locality", "district", "hamlet", "suburb"].includes(properties?.type));
    return point(match);
  }

  async function coordinates(idea, origin) {
    if (idea.lat != null && idea.lng != null) return { point: [Number(idea.lat), Number(idea.lng)] };
    const city = normalized(idea.ville);
    const address = normalized(idea.adresse);
    const precision = ({ properties }) => {
      const sameCity = city && normalized(locality(properties)) === city;
      const postal = properties?.postcode;
      const samePostal = postal && address.split(" ").includes(String(postal));
      if (city && !sameCity && !samePostal) return false;
      const street = normalized(properties?.street);
      const house = String(properties?.housenumber || "");
      const name = normalized(properties?.name);
      return (name && [idea.titre, idea.station].some((value) => normalized(value) === name)) ||
        (street && house && (" " + address + " ").includes(" " + street + " " + house + " ")) ||
        (street && house && address.startsWith(house + " " + street));
    };
    const parts = idea.adresse?.split(",").map((part) => part.trim()).filter(Boolean) || [];
    const street = parts.find((part) => /\b\d+[a-z]?\s*$/i.test(part));
    const queries = [...new Set([
      street ? [street, idea.ville].filter(Boolean).join(", ") : idea.adresse,
      idea.adresse || [idea.station || idea.titre, idea.ville].filter(Boolean).join(", ")
    ].filter(Boolean))];
    for (const query of queries) {
      const features = await searchLocation(query);
      const exact = point(features.find(precision));
      if (exact) return { point: exact };
    }
    if (idea.ville) {
      const center = await placeCenter(idea.ville, idea.pays);
      if (center) return { point: center, approximate: "Commune · " + idea.ville };
    }
    if (origin?.ville) {
      const center = await placeCenter(origin.ville, origin.pays);
      if (center) return { point: center, approximate: "Lieu de départ · " + origin.nom };
    }
    return null;
  }

  function stationPins(idea) {
    const options = idea.sorties_options?.filter((option) => option.lieu || (option.lat != null && option.lng != null)) || [];
    if (!options.length) return [idea];
    return options.map((option) => {
      const parts = (option.lieu || "").split(",").map((part) => part.trim()).filter(Boolean);
      const last = parts.at(-1);
      const country = parts.length > 2 || /^(suisse|switzerland|schweiz|france|italie|italia|allemagne|deutschland|autriche)$/i.test(last || "")
        ? last : null;
      const city = (country ? parts.at(-2) : parts.length > 1 ? last : null) || option.nom;
      const position = option.lat != null && option.lng != null ? option : option.trajet_google;
      return { ...idea, station: option.nom, stationId: option.id, adresse: option.lieu, ville: city, pays: country,
        lat: position?.lat, lng: position?.lng };
    });
  }

  async function openStreetMap() {
    if (!window.L) await new Promise((resolve, reject) => {
      const base = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/";
      const styles = el("link");
      styles.rel = "stylesheet";
      styles.href = base + "leaflet.css";
      document.head.append(styles);
      const script = el("script");
      const timer = setTimeout(() => reject(new Error("Carte de secours indisponible.")), 7000);
      script.src = base + "leaflet.js";
      script.onload = () => { clearTimeout(timer); resolve(); };
      script.onerror = () => { clearTimeout(timer); reject(new Error("Carte de secours indisponible.")); };
      document.head.append(script);
    });
    const map = L.map(mapHost, { scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    return {
      clear: () => layer.clearLayers(),
      add(point, title, kind, popup, refresh) {
        const icon = mapMode ? L.divIcon({ className: "map-marker " + kind,
          iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -16] }) : undefined;
        const marker = L.marker(point, { title, alt: title, ...(icon ? { icon } : {}) }).addTo(layer);
        const labelMarker = () => marker.getElement()?.setAttribute("aria-label", title);
        marker.on("add", labelMarker);
        labelMarker();
        marker.bindPopup(popup(), { maxHeight: 380 });
        marker.on("popupopen", async () => {
          const content = await refresh();
          if (marker.isPopupOpen()) marker.setPopupContent(content);
        });
        return () => marker.setPopupContent(popup());
      },
      fit(points) {
        map.invalidateSize();
        map.fitBounds(points, { padding: [24, 24], maxZoom: 15 });
      },
      hasPopup: () => layer.getLayers().some((marker) => marker.isPopupOpen()),
    };
  }

  E.boot("adresses", async (ctx) => {
    const scope = { espace: ctx.space.id };
    $("#addresses-title").textContent = mapMode ? "Carte du recueil" : A.kinds[type];
    $("#address-back").href = E.url("", scope);
    $("#address-add").href = E.url("ajouter.html", { ...scope, etablissement: type });
    $("#address-add").hidden = !ctx.editor || mapMode;
    const ideas = (await pages(() => sb.from("sorties_idees")
      .select("id,titre,accroche,source_url,categorie,type_etablissement,type_restaurant,styles_cuisine,etoiles_michelin,bib_gourmand,note_gault_millau,note_google,tags,format,ville,adresse,lat,lng,image_path,site_reservation,telephone,lieu_depart_id,sorties_options(id,nom,lieu,lat,lng,trajet_google)")
      .eq("espace_id", scope.espace).neq("statut", "archivee").is("fusionnee_dans", null).order("titre").order("id")))
      .filter((idea) => mapMode || A.kind(idea) === type);
    if (mapMode) {
      try {
        const stored = JSON.parse(sessionStorage.getItem("eureka.suggestions.carte." + ctx.user.id + "." + scope.espace) || "[]");
        const saved = new Set(ideas.flatMap((idea) => [A.normal(idea.titre) + "|" + A.normal(idea.ville), idea.source_url]));
        if (Array.isArray(stored)) ideas.push(...stored.slice(0, 10).filter((item) => E.safeUrl(item?.source) &&
          typeof item.titre === "string" && typeof item.ville === "string" && !saved.has(item.source)
          && !saved.has(A.normal(item.titre) + "|" + A.normal(item.ville)))
          .map((item) => ({ ...item, id: "suggestion:" + item.source, type_etablissement: "restaurant",
            categorie: "Suggestion de restaurant", accroche: item.description, suggestion: true })));
      } catch { /* Session facultative. */ }
    }
    const { places, defaultPlace } = await E.departureSettings(ctx).catch(() => ({ places: [] }));
    const origins = new Map(places.map((place) => [place.id, place]));
    const pins = mapMode ? ideas.flatMap(stationPins) : ideas;
    const cities = [...new Set(pins.map((idea) => idea.ville).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
    E.options(cityPicker, Object.fromEntries(cities.map((city) => [city, city])), "Toutes les destinations");
    const requested = cities.find((city) => A.normal(city) === A.normal(params.get("ville")));
    if (requested) cityPicker.value = requested;
    else if (params.get("ville")) {
      const option = el("option", params.get("ville"));
      option.value = option.textContent;
      cityPicker.append(option);
      cityPicker.value = option.value;
    }
    if (mapMode) {
      E.options(kindPicker, kinds, "Tous les types");
      const categories = [...new Set(ideas.flatMap((idea) =>
        [idea.categorie, A.types[idea.type_restaurant], ...(idea.styles_cuisine || []), ...(idea.tags || [])]).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "fr"));
      E.options(categoryPicker, Object.fromEntries(categories.map((category) => [category, category])), "Toutes les catégories");
      $("#map-kind-label").hidden = false;
      $("#map-category-label").hidden = false;
      $("#address-search").placeholder = "Nom, ville, catégorie ou cuisine";
      kindPicker.value = Object.hasOwn(kinds, params.get("genre")) ? params.get("genre") : "";
      categoryPicker.value = categories.includes(params.get("categorie")) ? params.get("categorie") : "";
      search.value = params.get("q") || "";
    }

    function filters() {
      return { ville: cityPicker.value, genre: kindPicker.value, categorie: categoryPicker.value, q: search.value.trim() };
    }

    const categoriesFor = (idea) => [idea.categorie, A.types[idea.type_restaurant],
      ...(idea.styles_cuisine || []), ...(idea.tags || [])].filter(Boolean);

    const booking = $("#address-booking");
    if (arrival) {
      booking.hidden = false;
      E.message(booking, hotel && departure
        ? "Séjour du " + E.date(arrival) + " au " + E.date(departure) + " · 2 adultes"
        : "Sortie du " + E.date(arrival) + " · 2 personnes");
    }

    function card(idea, signed, approximate) {
      const node = el("article", null, "address-card");
      if (signed) {
        const image = el("img");
        image.src = signed;
        image.alt = "";
        image.loading = "lazy";
        node.append(image);
      }
      const heading = el("h3");
      const href = E.url("fiche.html", { ...scope, id: idea.id, adresses: type,
        ...filters(), arrivee: arrival, depart: departure });
      if (mapMode) heading.textContent = idea.titre;
      else heading.append(E.link(idea.titre, href));
      node.append(heading);
      const details = [mapMode && kinds[A.kind(idea) || "activite"], idea.suggestion && "Suggestion", idea.ville, A.types[idea.type_restaurant],
        ...(idea.styles_cuisine || []), idea.adresse].filter(Boolean);
      if (details.length) node.append(el("p", details.join(" · ")));
      if (idea.station) node.append(el("p", "Station · " + idea.station));
      if (approximate) node.append(el("small", "Repère indicatif · " + approximate));
      if (idea.accroche) node.append(el("p", idea.accroche));
      const badges = A.distinctions(idea);
      if (badges.childElementCount) node.append(badges);
      const reservation = A.reservation(idea, arrival, departure);
      const phone = (idea.telephone || "").replace(/[^\d+]/g, "");
      const actions = el("div", null, "actions");
      if (idea.suggestion) {
        actions.append(E.link("Voir la source", E.safeUrl(idea.source), "button"));
        if (ctx.editor) {
          const draft = E.url("editer.html", { ...scope, etablissement: "restaurant" })
            + "#decouverte=" + encodeURIComponent(JSON.stringify({ titre: idea.titre, ville: idea.ville,
              description: idea.description, date: idea.date, source: idea.source }));
          actions.append(E.link("Créer la fiche", draft, "button"));
        }
      } else if (mapMode) actions.append(E.link("Ouvrir la fiche", href, "button"));
      if (!mapMode && reservation) {
        const link = E.link(hotel ? "Voir les chambres" : "Voir les tables", reservation, "button");
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        actions.append(link);
      }
      if (!mapMode && /^\+?\d+$/.test(phone)) actions.append(E.link("Appeler", "tel:" + phone, "button"));
      if (actions.childElementCount) node.append(actions);
      if (arrival) node.append(el("small", "Disponibilité à vérifier auprès de l’établissement."));
      return node;
    }

    async function render() {
      const request = ++generation;
      const { ville: city, q, genre, categorie } = filters();
      if (mapMode) history.replaceState(null, "", E.url("adresses.html", { ...scope, type, ...filters() }));
      const tokens = A.normal(q).split(/\s+/).filter(Boolean);
      const visible = pins.filter((idea) => (!city || A.normal(idea.ville) === A.normal(city))
        && (!genre || genre === (A.kind(idea) || "activite"))
        && (!categorie || categoriesFor(idea).includes(categorie))
        && tokens.every((token) => A.normal([idea.titre, idea.station, idea.ville, idea.adresse, idea.accroche,
          kinds[A.kind(idea) || "activite"], ...categoriesFor(idea)].join(" ")).includes(token)));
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
      map?.clear();
      E.message(mapStatus, "");
      $("#map-legend").hidden = true;
      if ((!city && !mapMode) || !visible.length) return;
      E.message(mapStatus, "Recherche des adresses sur la carte…");
      const known = visible.filter((idea) => idea.lat != null && idea.lng != null);
      const missing = visible.filter((idea) => idea.lat == null || idea.lng == null);
      const points = known.map((idea) => ({ idea, point: [Number(idea.lat), Number(idea.lng)] }));
      let fitted = false;
      const locations = new Map();

      async function loadMap() {
        if (map) return map;
        mapsLoading ||= (async () => {
          if (!googleRejected && window.EurekaGoogleMap) {
            try {
              return await window.EurekaGoogleMap(mapHost, () => {
                googleRejected = true;
                map = mapsLoading = null;
                mapHost.replaceChildren();
                render();
              });
            } catch {
              googleRejected = true;
              mapHost.replaceChildren();
            }
          }
          return openStreetMap();
        })();
        return map = await mapsLoading;
      }

      async function showPoints(batch) {
        if (!batch.length || request !== generation) return;
        mapHost.hidden = false;
        const engine = await loadMap();
        if (request !== generation) return;
        $("#map-legend").hidden = !mapMode;
        for (const { idea, point, approximate } of batch) {
          const key = point.join(",") + (idea.station ? "/" + idea.stationId : "");
          if (locations.has(key)) {
            const atPoint = locations.get(key);
            atPoint.ideas.push({ idea, approximate });
            atPoint.update();
            continue;
          }
          const samePlace = [{ idea, approximate }];
          function popup(signed = new Map()) {
            const content = el("div");
            content.append(...samePlace.map(({ idea: entry, approximate }) => card(entry, signed.get(entry.image_path) || E.safeUrl(entry.image_path), approximate)));
            return content;
          }
          const update = engine.add(point, idea.station || idea.titre, A.kind(idea) || "activite", popup, async () => {
            const photos = await E.signedPhotos(samePlace.map((entry) => entry.idea.image_path)).catch(() => new Map());
            return popup(photos);
          });
          locations.set(key, { ideas: samePlace, update });
        }
        if (!fitted) {
          fitted = true;
          engine.fit(points.map(({ point }) => point));
        }
      }

      try {
        await showPoints(points);
        for (let i = 0; i < missing.length && request === generation; i += 6) {
          const batch = await Promise.all(missing.slice(i, i + 6).map(async (idea) => {
            const location = await coordinates(idea, idea.station ? null : origins.get(idea.lieu_depart_id) || defaultPlace);
            return { idea, ...location };
          }));
          if (request !== generation) return;
          const located = batch.filter(({ point }) => point);
          points.push(...located);
          await showPoints(located);
        }
        if (request !== generation) return;
        if (points.length && !map.hasPopup()) map.fit(points.map(({ point }) => point));
        E.message(mapStatus, [
          googleRejected && points.length ? "Google Maps indisponible · Carte OpenStreetMap affichée." : "",
          points.length < visible.length ? "Certaines positions n’ont pas pu être trouvées. Les fiches restent dans la liste." : "",
        ].filter(Boolean).join(" "));
      } catch {
        if (request !== generation) return;
        mapHost.hidden = true;
        E.message(mapStatus, "La carte est indisponible. Les fiches restent accessibles dans la liste.", true);
      }
    }

    cityPicker.addEventListener("change", render);
    kindPicker.addEventListener("change", render);
    categoryPicker.addEventListener("change", render);
    let searchTimer;
    search.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(render, 180);
    });
    $("#addresses").hidden = false;
    await render();
  });
})();
