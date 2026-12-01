(() => {
  const E = window.Eureka;
  const types = { cafe: "Café", brunch: "Brunch", "street-food": "Street-food", bistronomique: "Bistronomique", gastronomique: "Gastronomique" };
  const kinds = { restaurant: "Restaurants", hotel: "Hôtels" };
  const normal = (value) => (value || "").normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr").trim();

  function kind(idea) {
    if (idea.type_etablissement === "activite") return null;
    if (idea.type_etablissement) return idea.type_etablissement;
    const category = normal(idea.categorie);
    if (/^(restaurants?|cafes?|brunch|street.food|bistronomique|gastronomique)$/.test(category)) return "restaurant";
    if (/^(hotels?|hebergements?)$/.test(category)) return "hotel";
    return null;
  }

  function distinctions(idea) {
    const group = E.el("ul", null, "list address-awards");
    const number = (value) => new Intl.NumberFormat("fr-CH").format(value);
    for (const label of [
      idea.etoiles_michelin && ("Michelin · " + idea.etoiles_michelin + (idea.etoiles_michelin === 1 ? " étoile" : " étoiles")),
      idea.bib_gourmand && "Michelin · Bib Gourmand",
      idea.note_gault_millau != null && ("Gault & Millau · " + number(idea.note_gault_millau) + " / 20"),
      idea.note_google != null && ("Google · " + number(idea.note_google) + " / 5")
    ].filter(Boolean)) group.append(E.el("li", label));
    return group;
  }

  function reservation(idea, arrival, departure) {
    const saved = E.safeUrl(idea.site_reservation);
    if (kind(idea) !== "hotel" || !arrival || !departure) return saved;
    let url = saved && new URL(saved);
    if (!url || !/^(?:www\.)?booking\.com$/.test(url.hostname)) {
      url = new URL("https://www.booking.com/searchresults.fr.html");
      url.searchParams.set("ss", [idea.titre, idea.ville].filter(Boolean).join(", "));
    }
    url.searchParams.set("checkin", arrival);
    url.searchParams.set("checkout", departure);
    url.searchParams.set("group_adults", "2");
    url.searchParams.set("no_rooms", "1");
    return url.href;
  }

  function forWeekend(idea, space, range, day) {
    const city = idea.ville;
    if (!city || !idea.parametres_creneau?.weekend) return [];
    const date = (value) => E.swissDay(new Date(value));
    const arrivee = range ? date(range.debut) : day;
    const depart = range ? date(range.fin) : null;
    return Object.entries(kinds).map(([type, label]) =>
      E.link(label + " à " + city, E.url("adresses.html", { espace: space, type, ville: city, arrivee, depart }), "button"));
  }

  window.EurekaAddresses = { types, kinds, kind, distinctions, normal, reservation, forWeekend };
})();
