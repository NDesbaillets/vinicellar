(() => {
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const dayOf = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" });
  const addDays = (day, n) => new Date(Date.parse(day + "T12:00Z") + n * 86400000).toISOString().slice(0, 10);
  const minutes = (instant) => { const [h, m] = clock.format(instant).split(":").map(Number); return h * 60 + m; };

  // Événements d'un jour suisse : bornés à ce jour, puis répartis en colonnes quand ils se chevauchent.
  function layout(events, day) {
    const allDay = [], timed = [];
    for (const event of events) {
      const debut = new Date(event.debut), fin = new Date(event.fin);
      const first = dayOf.format(debut), last = dayOf.format(new Date(Math.max(debut, fin - 1)));
      if (day < first || day > last) continue;
      const start = first < day ? 0 : minutes(debut);
      const end = dayOf.format(fin) > day ? 1440 : minutes(fin);
      if (start === 0 && end === 1440) allDay.push(event);
      else timed.push({ ...event, start, end: Math.max(end, start + 30) });
    }
    timed.sort((a, b) => a.start - b.start || a.end - b.end);
    let group = [], ends = [], limit = 0;
    const close = () => { for (const item of group) item.lanes = ends.length; group = []; ends = []; };
    for (const item of timed) {
      if (item.start >= limit) close();
      let lane = ends.findIndex((end) => end <= item.start);
      if (lane < 0) lane = ends.length;
      ends[lane] = item.end;
      item.lane = lane;
      group.push(item);
      limit = Math.max(limit, item.end);
    }
    close();
    return { allDay, timed };
  }

  // Semaines complètes (lundi à dimanche) couvrant le mois du jour donné.
  function monthGrid(day) {
    const weekday = (d) => (new Date(d + "T12:00Z").getUTCDay() + 6) % 7;
    const first = day.slice(0, 8) + "01";
    const next = addDays(first, 32).slice(0, 8) + "01";
    const days = [];
    for (let d = addDays(first, -weekday(first)); d < next || weekday(d); d = addDays(d, 1)) days.push(d);
    return days;
  }

  if (typeof module !== "undefined") { module.exports = { layout, addDays, monthGrid }; return; }

  const E = window.Eureka;
  const { sb, $, el, data } = E;
  const long = new Intl.DateTimeFormat("fr-CH", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const label = (day) => long.format(new Date(day + "T12:00Z"));

  function show(tab) {
    for (const id of ["journee", "courses", "idees"]) $("#" + id).hidden = id !== tab;
    for (const button of document.querySelectorAll(".tabs button")) button.setAttribute("aria-pressed", button.dataset.tab === tab);
  }

  function ring(index, name, value, total) {
    const ns = "http://www.w3.org/2000/svg";
    const button = document.querySelectorAll(".rings button")[index];
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 36 36");
    svg.setAttribute("aria-hidden", "true");
    for (const filled of [false, true]) {
      const circle = document.createElementNS(ns, "circle");
      for (const [key, v] of Object.entries({ cx: 18, cy: 18, r: 15.9 })) circle.setAttribute(key, v);
      if (filled) {
        circle.setAttribute("stroke-dasharray", (total ? (value / total) * 100 : 0) + " 100");
        circle.setAttribute("transform", "rotate(-90 18 18)");
      }
      svg.append(circle);
    }
    const text = document.createElementNS(ns, "text");
    text.setAttribute("x", 18);
    text.setAttribute("y", 21);
    text.textContent = total == null ? value : value + "/" + total;
    svg.append(text);
    button.replaceChildren(svg, name);
    button.setAttribute("aria-label", name + " : " + text.textContent);
  }

  const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  const part = (day, options) => new Intl.DateTimeFormat("fr-CH", { ...options, timeZone: "UTC" }).format(new Date(day + "T12:00Z"));

  // Frise horizontale : une piste par personne, les événements qui se chevauchent s'empilent.
  function draw(events, people, day) {
    const { allDay, timed } = layout(events, day);
    const from = Math.floor(Math.min(420, ...timed.map((e) => e.start)) / 60) * 60;
    const to = Math.ceil(Math.max(1380, ...timed.map((e) => e.end)) / 60) * 60;
    const x = (m) => ((m - from) / (to - from)) * 100 + "%";
    const now = minutes(new Date());
    const rows = people.map((person) => {
      const row = el("div", null, "person"), track = el("div", null, "track");
      const own = timed.filter((e) => e.user === person.id);
      track.style.setProperty("--lanes", Math.max(1, ...own.map((e) => e.lanes)));
      for (const event of own) {
        const node = el("span", event.titre || "Occupé", "event");
        node.title = hhmm(event.start) + " " + node.textContent;
        node.style.left = x(event.start);
        node.style.width = ((event.end - event.start) / (to - from)) * 100 + "%";
        node.style.setProperty("--lane", event.lane);
        track.append(node);
      }
      if (day === E.swissDay() && now >= from && now <= to) {
        const mark = el("i", null, "now");
        mark.style.left = x(now);
        track.append(mark);
      }
      row.append(el("b", person.name), track);
      return row;
    });
    const hours = el("div", null, "hours");
    for (let m = Math.ceil(from / 180) * 180; m < to; m += 180) {
      const mark = el("span", m / 60 + "h");
      mark.style.left = x(m);
      hours.append(mark);
    }
    $("#agenda").replaceChildren(...rows, hours);
    return [...allDay.map((e) => ({ ...e, start: -1 })), ...timed].sort((a, b) => a.start - b.start);
  }

  E.boot("aujourdhui", async (ctx) => {
    const space = ctx.space.id;
    const today = E.swissDay();
    for (const button of document.querySelectorAll("[data-tab]")) button.addEventListener("click", () => show(button.dataset.tab));

    const members = await data(sb.from("sorties_espace_membres").select("user_id,prenom_affiche").eq("espace_id", space));
    const people = members.map((m) => ({ id: m.user_id, name: m.prenom_affiche || "Membre" }))
      .sort((a, b) => (b.id === ctx.user.id) - (a.id === ctx.user.id));

    // Agenda : la fonction partagée (étape 20) ; sinon, seulement ses propres agendas (RLS).
    async function events(day) {
      const from = addDays(day, -1) + "T00:00:00Z", to = addDays(day, 2) + "T00:00:00Z";
      const shared = await sb.rpc("sorties_agenda_partage", { p_espace: space, p_debut: from, p_fin: to });
      if (!shared.error) return shared.data.map((e) => ({ ...e, user: e.user_id }));
      if (shared.error.code !== "PGRST202") throw shared.error;
      const own = await E.pages(() => sb.from("sorties_occupation").select("calendrier_id,debut,fin,titre")
        .lt("debut", to).gt("fin", from).order("debut").order("calendrier_id"));
      return own.map((e) => ({ ...e, user: ctx.user.id }));
    }

    const hour = Math.floor(minutes(new Date()) / 60);
    const me = people.find((p) => p.id === ctx.user.id)?.name || "vous";
    $("#greeting").textContent = (hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir") + ", " + me;

    let day = today, request = 0, items = [], outings = [], dinners = new Map();

    const meal = (d) => dinners.get(d);
    function dayButton(d, content) {
      const button = el("button");
      button.type = "button";
      button.append(...content);
      button.setAttribute("aria-label", label(d) + (outings.some((o) => o.date_cible === d) ? ", sortie prévue" : "") + (meal(d) ? ", repas prévu" : ""));
      button.setAttribute("aria-pressed", d === day);
      if (d === today) button.setAttribute("aria-current", "date");
      if (meal(d)) button.dataset.meal = "";
      if (outings.some((o) => o.date_cible === d)) button.dataset.outing = "";
      button.addEventListener("click", () => { day = d; showDay(); });
      return button;
    }

    // Tout ce qui dépend du jour choisi, sans requête.
    function paint() {
      const days = monthGrid(day);
      const monday = days.indexOf(day) - days.indexOf(day) % 7;
      $("#big").textContent = Number(day.slice(8));
      $("#date").textContent = label(day);
      $("#week").replaceChildren(...days.slice(monday, monday + 7).map((d) =>
        dayButton(d, [el("small", part(d, { weekday: "short" })), el("span", Number(d.slice(8)))])));
      $("#month-name").textContent = part(day, { month: "long", year: "numeric" });
      $("#month").replaceChildren(...["L", "M", "M", "J", "V", "S", "D"].map((d) => el("small", d)), ...days.map((d) => {
        const button = dayButton(d, [String(Number(d.slice(8)))]);
        if (d.slice(0, 7) !== day.slice(0, 7)) button.className = "outside";
        return button;
      }));

      const todays = outings.filter((o) => o.date_cible === day);
      const names = new Map(people.map((p) => [p.id, p.name]));
      const line = (time, title, who) => {
        const item = el("li");
        item.append(el("time", time), title, el("small", who));
        return item;
      };
      $("#program").replaceChildren(
        ...todays.map((o) => line("Sortie", E.link(o.sorties_idees.titre, E.url("fiche.html", { espace: space, id: o.idee_id })), "à deux")),
        ...items.map((e) => line(e.start < 0 ? "Journée" : hhmm(e.start), el("span", e.titre || "Occupé"), names.get(e.user) || "")));
      const count = (n, word) => n ? [n + " " + word + (n > 1 ? "s" : "")] : [];
      $("#summary").textContent = [...count(todays.length, "sortie"), ...(items.length ? [items.length + " rendez-vous"] : [])].join(" · ") || "Journée libre.";

      const dinner = meal(day);
      $("#meal-label").textContent = (day === today ? "Ce soir" : "Ce soir-là") + " · ARÔMES";
      $("#meal").textContent = dinner || "Rien de prévu, choisir un repas";
    }

    // Repas du soir et sorties prévues autour du mois affiché.
    let loaded = "";
    async function calendar() {
      const days = monthGrid(day), from = days[0], to = days[days.length - 1];
      const [plan, planned] = await Promise.all([
        book ? data(sb.from("recipe_meal_plan").select("day,state,menu_id,recipes(title)")
          .eq("book_id", book).eq("slot", "soir").gte("day", from).lte("day", to)) : [],
        data(sb.from("sorties_occurrences").select("date_cible,idee_id,sorties_idees!inner(titre,espace_id)")
          .eq("sorties_idees.espace_id", space).eq("statut", "prevue").gte("date_cible", from).lte("date_cible", to))
      ]);
      const ids = plan.filter((p) => !p.recipes && p.menu_id).map((p) => p.menu_id);
      const menus = new Map(ids.length ? (await data(sb.from("recipe_menus").select("id,title").in("id", ids))).map((m) => [m.id, m.title]) : []);
      dinners = new Map(plan.map((p) => [p.day, p.recipes?.title || menus.get(p.menu_id) ||
        { dehors: "On sort", travail: "Soir de travail", invites: "Invités" }[p.state]]).filter(([, title]) => title));
      outings = planned;
    }

    async function showDay() {
      const current = ++request;
      items = [];
      E.message($("#agenda-state"), "");
      paint();
      const month = day.slice(0, 7) + (book || "");
      const [rows] = await Promise.all([
        events(day).catch(() => null),
        month === loaded ? null : calendar().then(() => { loaded = month; })
          .catch(() => E.message($("#agenda-state"), "Repas et sorties indisponibles.", true))
      ]);
      if (current !== request) return;
      if (rows) items = draw(rows, people, day);
      else { $("#agenda").replaceChildren(); E.message($("#agenda-state"), "Agenda indisponible.", true); }
      paint();
    }
    const reload = () => { loaded = ""; return showDay(); };
    $("#prev").addEventListener("click", () => { day = addDays(day, -7); showDay(); });
    $("#next").addEventListener("click", () => { day = addDays(day, 7); showDay(); });

    // Courses et repas viennent d'un carnet ARÔMES : par défaut celui qu'on vous a partagé, sinon le vôtre.
    const books = await data(sb.from("recipe_book_members").select("book_id,role,recipe_books(name)").eq("user_id", ctx.user.id));
    books.sort((a, b) => (a.role === "owner") - (b.role === "owner"));
    let stored = null;
    try { stored = localStorage.getItem("eureka.carnet"); } catch { /* stockage bloqué */ }
    const chosen = books.find((b) => b.book_id === stored) || books[0];
    let book = chosen?.book_id;
    let canEdit = chosen && chosen.role !== "reader";

    async function shopping() {
      const items = await data(sb.from("recipe_shopping_items").select("id,label,checked,at_home").eq("book_id", book).order("created_at"));
      const list = items.filter((item) => !item.at_home);
      $("#shopping").replaceChildren(...list.map((item) => {
        const row = el("li"), line = el("label"), box = el("input");
        box.type = "checkbox";
        box.checked = item.checked;
        box.disabled = !canEdit;
        box.addEventListener("change", async () => {
          try {
            await E.mustUpdate(sb.from("recipe_shopping_items").update({ checked: box.checked }).eq("id", item.id));
            await shopping();
          } catch {
            box.checked = !box.checked;
            E.message($("#shop-state"), "Impossible de modifier l’article.", true);
          }
        });
        line.append(box, el("span", item.label));
        row.append(line);
        return row;
      }));
      E.message($("#shop-state"), list.length ? "" : "La liste est vide.");
      ring(0, "Courses", list.filter((item) => item.checked).length, list.length);
    }

    async function meals() {
      const plan = await data(sb.from("recipe_meal_plan").select("day,state,menu_id,recipes(title)")
        .eq("book_id", book).eq("slot", "soir").gte("day", today).lte("day", addDays(today, 6)));
      ring(1, "Soirs prévus", plan.filter((p) => p.recipes || p.menu_id || p.state !== "prevu").length, 7);
    }

    async function kitchen() {
      if (!book) { E.message($("#shop-state"), "Aucun carnet ARÔMES."); $("#add").hidden = true; return; }
      $("#add").hidden = !canEdit;
      await Promise.all([
        shopping().catch(() => E.message($("#shop-state"), "Courses indisponibles.", true)),
        meals().catch(() => ring(1, "Soirs prévus", "!"))
      ]);
    }
    if (books.length > 1) {
      E.options($("#book"), Object.fromEntries(books.map((b) => [b.book_id, b.recipe_books.name])));
      $("#book").value = book;
      $("#book-picker").hidden = false;
      $("#book").addEventListener("change", () => {
        book = $("#book").value;
        canEdit = books.find((b) => b.book_id === book).role !== "reader";
        try { localStorage.setItem("eureka.carnet", book); } catch { /* stockage bloqué */ }
        kitchen();
        reload();
      });
    }
    E.bind($("#add"), $("#shop-state"), async (form) => {
      const text = form.get("label").trim();
      if (!text) return "";
      await data(sb.from("recipe_shopping_items").insert({ book_id: book, label: text, aisle: "autre", checked: false, added_by: ctx.user.id }));
      $("#add").reset();
      await shopping();
      return "Ajouté.";
    });

    async function ideas() {
      const [planned, scores, all, annual] = await Promise.all([
        data(sb.from("sorties_occurrences").select("date_cible,idee_id,sorties_idees!inner(titre,espace_id)")
          .eq("sorties_idees.espace_id", space).eq("statut", "prevue").gte("date_cible", today).order("date_cible")),
        E.pages(() => sb.from("sorties_scores_couple").select("idee_id,score").eq("espace_id", space).order("idee_id")),
        E.pages(() => sb.from("sorties_idees")
          .select("id,titre,accroche,categorie,type_etablissement,format,type_lieu,ville,distance_nyon_km,image_path,illustrations_sources,urgence")
          .eq("espace_id", space).in("statut", ["envie", "preselection"]).is("fusionnee_dans", null).order("id")),
        E.annualPlanningTasks(space).catch(() => [])
      ]);
      const score = new Map(scores.map((s) => [s.idee_id, s.score]));
      // Restaurants et hôtels ont leurs propres pages : ici, seulement des activités.
      const todo = all.filter((idea) => !window.EurekaAddresses.kind(idea))
        .sort((a, b) => b.urgence - a.urgence || (score.get(b.id) ?? -1) - (score.get(a.id) ?? -1));
      const shown = todo.slice(0, 6);
      const tables = all.filter((idea) => window.EurekaAddresses.kind(idea) === "restaurant")
        .sort((a, b) => (score.get(b.id) ?? -1) - (score.get(a.id) ?? -1) || b.urgence - a.urgence).slice(0, 4);
      const signed = await E.signedPhotos([...shown, ...tables].map((idea) => idea.image_path)).catch(() => new Map());
      const row = (title, href, detail) => {
        const item = el("li");
        item.append(E.link(title, href), el("p", detail));
        return item;
      };
      const fiche = (id, extra) => E.url("fiche.html", { espace: space, id, ...extra });
      $("#annual").replaceChildren(...annual.slice(0, 3).map(({ idea, season }) =>
        row(idea.titre, fiche(idea.id, { saison: season.start }) + "#annual-season", E.seasonLabel(season))));
      $("#annual-block").hidden = !annual.length;
      $("#planned").replaceChildren(...planned.slice(0, 5).map((p) => row(p.sorties_idees.titre, fiche(p.idee_id), label(p.date_cible))));
      $("#planned-block").hidden = !planned.length;
      $("#wishes").replaceChildren(...shown.map((idea) => E.ideaCard(idea, score.get(idea.id), space, signed)));
      $("#tables").replaceChildren(...tables.map((idea) => E.ideaCard(idea, score.get(idea.id), space, signed)));
      $("#tables-block").hidden = !tables.length;
      $("#all-tables").href = E.url("adresses.html", { espace: space, type: "restaurant" });
      $("#all-ideas").href = E.url("", { espace: space });
      $("#all-ideas").textContent = "Voir les " + todo.length + " activités";
      ring(2, "Planifiées", planned.length);
    }

    const refresh = () => Promise.all([reload(), kitchen(), ideas().catch((e) => { console.error(e.message); ring(2, "Idées", "!"); })]);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
    await refresh();
  });
})();
