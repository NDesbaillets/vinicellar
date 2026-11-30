(() => {
  const E = window.Eureka;
  const { $, el } = E;
  const panel = $("#weather");
  const status = $("#weather-status");
  const list = $("#weather-days");
  const forecasts = new Map();
  const swissSource = $("#weather-swiss-source");
  const genericSource = $("#weather-generic-source");
  let selection = "";
  let border;

  function inside(lng, lat, ring) {
    let contains = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x, y] = ring[i], [otherX, otherY] = ring[j];
      if ((y > lat) !== (otherY > lat) && lng < x + (otherX - x) * (lat - y) / (otherY - y)) {
        contains = !contains;
      }
    }
    return contains;
  }

  async function inSwitzerland(lat, lng) {
    if (lat < 45.8 || lat > 47.9 || lng < 5.9 || lng > 10.6) return false;
    border ??= fetch("/eureka/assets/frontiere-suisse.json", { signal: AbortSignal.timeout(3000) })
      .then((response) => {
        if (!response.ok) throw new Error();
        return response.json();
      }).catch(() => {
        border = undefined;
        return [];
      });
    return (await border).some(([outer, ...holes]) =>
      inside(lng, lat, outer) && !holes.some((hole) => inside(lng, lat, hole)));
  }

  function dayPlus(day, amount) {
    return new Date(Date.parse(day + "T00:00Z") + amount * 86400_000).toISOString().slice(0, 10);
  }

  function forecast(lat, lng, today, model = "") {
    const query = new URLSearchParams({
      latitude: lat, longitude: lng, timezone: "Europe/Zurich", forecast_days: "16", past_days: "3",
      daily: "weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max"
    });
    if (model) {
      query.set("models", model);
      query.set("forecast_days", "5");
      query.delete("past_days");
    }
    const key = [lat, lng, today, model].join("/");
    if (!forecasts.has(key)) {
      forecasts.set(key, fetch("https://api.open-meteo.com/v1/forecast?" + query, {
        signal: AbortSignal.timeout(8000), referrerPolicy: "no-referrer"
      }).then(async (response) => {
        if (!response.ok) throw new Error();
        const { daily } = await response.json();
        if (!Array.isArray(daily?.time)) throw new Error();
        return daily;
      }).catch((error) => {
        forecasts.delete(key);
        throw error;
      }));
    }
    return forecasts.get(key);
  }

  function forecastDay(daily, date, source) {
    const i = daily?.time.indexOf(date) ?? -1;
    const code = daily?.weather_code?.[i];
    const low = daily?.temperature_2m_min?.[i], high = daily?.temperature_2m_max?.[i];
    if (i < 0 || ![code, low, high].every(Number.isFinite)) return null;
    return { code, low, high, rain: daily.precipitation_probability_max?.[i], source };
  }

  async function forecastDays(lat, lng, today, dates) {
    const swissEnd = dayPlus(today, 4);
    const swiss = dates.some((date) => date >= today && date <= swissEnd) && await inSwitzerland(lat, lng);
    const local = swiss
      ? await forecast(lat, lng, today, "meteoswiss_icon_seamless").catch(() => null)
      : null;
    const result = dates.map((date) => date >= today && date <= swissEnd
      ? forecastDay(local, date, "MétéoSuisse") : null);
    const last = dayPlus(today, 15);
    if (!dates.some((date, i) => date <= last && !result[i])) return result;
    try {
      const generic = await forecast(lat, lng, today);
      return dates.map((date, i) => result[i] || forecastDay(generic, date, "Open-Meteo"));
    } catch (error) {
      if (result.some(Boolean)) return result;
      throw error;
    }
  }

  function conditions(code) {
    if (code === 0) return { label: "Ensoleillé", icon: "soleil" };
    if (code <= 2) return { label: "Éclaircies", icon: "eclaircies" };
    if (code === 3) return { label: "Couvert", icon: "couvert" };
    if (code <= 48) return { label: "Brouillard", icon: "brouillard" };
    if (code >= 95) return { label: "Orages", icon: "orage" };
    if ((code >= 71 && code <= 77) || code >= 85) return { label: "Neige", icon: "neige" };
    return { label: "Pluie", icon: "pluie" };
  }

  const locations = new Map();

  function locate(place) {
    if (place.lat != null && place.lng != null) return Promise.resolve([Number(place.lat), Number(place.lng)]);
    const query = [place.city, place.country].filter(Boolean).join(", ");
    if (!query) return Promise.resolve(null);
    if (!locations.has(query)) {
      const params = new URLSearchParams({ q: query, limit: "1", lang: "fr" });
      locations.set(query, fetch("https://photon.komoot.io/api/?" + params, { signal: AbortSignal.timeout(4000) })
        .then(async (response) => {
          if (!response.ok) throw new Error();
          const { features } = await response.json();
          const [lng, lat] = features?.[0]?.geometry?.coordinates || [];
          return [lat, lng].every(Number.isFinite) ? [lat, lng] : null;
        }).catch(() => { locations.delete(query); return null; }));
    }
    return locations.get(query);
  }

  function weatherPlaces(idea, principal) {
    const home = principal && { name: principal.nom, city: principal.ville, country: principal.pays };
    const invitation = /\binvitations?\b/i.test([idea.categorie, idea.titre].filter(Boolean).join(" "));
    const activity = invitation && home ? { ...home, name: "À la maison · " + home.name }
      : { name: idea.destination || idea.ville || idea.titre, city: idea.ville || idea.adresse, lat: idea.lat, lng: idea.lng };
    const sameTown = home?.city && activity.city === home.city && activity.lat == null;
    return home && !invitation && !sameTown ? [home, activity] : [invitation ? activity : sameTown ? home : activity];
  }

  function weatherIcon(name, size) {
    const namespace = "http://www.w3.org/2000/svg";
    const icon = document.createElementNS(namespace, "svg");
    const symbol = document.createElementNS(namespace, "use");
    icon.setAttribute("aria-hidden", "true");
    icon.setAttribute("class", "weather-icon");
    icon.setAttribute("width", String(size));
    icon.setAttribute("height", String(size));
    symbol.setAttribute("href", "/eureka/assets/meteo-icones.svg?v=35#" + name);
    icon.append(symbol);
    return icon;
  }

  window.EurekaWeatherForDay = async (idea, day, principal, output) => {
    const today = E.swissDay();
    if (day > dayPlus(today, 15)) {
      output.textContent = "Prévisions disponibles environ 16 jours à l’avance.";
      return;
    }
    output.textContent = "Chargement des prévisions…";
    const summaries = await Promise.all(weatherPlaces(idea, principal).map(async (place) => {
      const point = await locate(place);
      const [item] = point ? await forecastDays(...point, today, [day]).catch(() => []) : [];
      const weather = item && conditions(item.code);
      const row = el("li", null, "weather-summary");
      if (weather) row.append(weatherIcon(weather.icon, 32));
      row.append(el("small", place.name + " · " + (weather
        ? weather.label + ` · ${Math.round(item.low)} à ${Math.round(item.high)} °C · ${item.source}`
        : "Prévision indisponible")));
      return row;
    }));
    const list = el("ul", null, "list");
    list.append(...summaries);
    output.replaceChildren(list);
  };

  window.EurekaWeather = async (idea, day, principal) => {
    const key = idea && /^\d{4}-\d{2}-\d{2}$/.test(day)
      ? [idea.id, idea.destination, idea.ville, idea.lat, idea.lng, day, principal?.id].join("/") : "";
    if (selection === key) return;
    selection = key;
    panel.hidden = !key;
    if (!key) return;
    const places = weatherPlaces(idea, principal);
    status.textContent = "";
    list.replaceChildren();
    swissSource.hidden = true;
    genericSource.hidden = true;
    $("#weather-title").textContent = "Météo · " + places.map((place) => place.name).join(" / ");
    const today = E.swissDay();
    const limit = dayPlus(today, 15);
    const dates = Array.from({ length: 7 }, (_, index) => dayPlus(day, index - 3));
    if (dates[0] <= limit) status.textContent = "Chargement des prévisions…";
    const forecasts = await Promise.all(places.map(async (place) => {
      if (dates[0] > limit) return { place, days: [] };
      const point = await locate(place);
      if (!point) return { place, days: [], missing: true };
      const days = await forecastDays(...point, today, dates).catch(() => []);
      return { place, days };
    }));
    if (selection !== key) return;
    status.textContent = day > limit ? "Prévisions disponibles jusqu’à 16 jours environ." : "";
    const sources = new Set(forecasts.flatMap(({ days }) => days.filter(Boolean).map((item) => item.source)));
    swissSource.hidden = !sources.has("MétéoSuisse");
    genericSource.hidden = !sources.size;
    list.replaceChildren(...dates.map((date, i) => {
      const entry = el("li");
      const label = el(date === day ? "strong" : "span", E.date(date));
      if (date === day) label.textContent += " · activité";
      entry.append(label);
      for (const { place, days, missing } of forecasts) {
        const item = days[i];
        const weather = item && conditions(item.code);
        const details = weather
          ? (date < today ? "Estimation passée · " : "") + weather.label
            + ` · ${Math.round(item.low)} à ${Math.round(item.high)} °C`
            + (item.rain == null ? "" : ` · Précipitations ${item.rain} %`)
            + (sources.size > 1 ? " · " + item.source : "")
          : missing ? "Lieu non localisé" : date < today ? "Jour passé" : "Prévision indisponible";
        const summary = el("small", (places.length > 1 ? place.name + " · " : "") + details);
        const row = el("div", null, "weather-summary");
        row.append(summary);
        if (weather) {
          row.prepend(weatherIcon(weather.icon, date === day ? 40 : 32));
        }
        entry.append(row);
      }
      return entry;
    }));
  };
})();
