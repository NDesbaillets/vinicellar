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

  if (typeof module !== "undefined") { module.exports = { layout, addDays }; return; }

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

  function draw(events, people, day) {
    const box = $("#agenda");
    const { allDay, timed } = layout(events, day);
    const from = Math.floor(Math.min(480, ...timed.map((e) => e.start)) / 60);
    const to = Math.ceil(Math.max(1320, ...timed.map((e) => e.end)) / 60);
    const who = el("div", null, "who");
    const lanes = el("div", null, "lanes");
    box.style.setProperty("--people", people.length);
    lanes.style.setProperty("--hours", to - from);
    const hours = el("div", null, "hours");
    for (let h = from; h < to; h += 2) {
      const mark = el("span", h + "h");
      mark.style.top = (h - from) * 34 + "px";
      hours.append(mark);
    }
    who.append(el("span"));
    lanes.append(hours);
    for (const person of people) {
      const name = el("div", person.name);
      for (const event of allDay.filter((e) => e.user === person.id)) name.append(el("p", event.titre || "Occupé", "all-day"));
      who.append(name);
      const lane = el("div", null, "lane");
      for (const event of timed.filter((e) => e.user === person.id)) {
        const time = String(Math.floor(event.start / 60)).padStart(2, "0") + ":" + String(event.start % 60).padStart(2, "0");
        const node = el("div", time + " " + (event.titre || "Occupé"), "event");
        node.title = node.textContent;
        node.style.top = (event.start / 60 - from) * 34 + "px";
        node.style.height = ((event.end - event.start) / 60) * 34 + "px";
        node.style.left = (event.lane / event.lanes) * 100 + "%";
        node.style.width = 100 / event.lanes + "%";
        lane.append(node);
      }
      lanes.append(lane);
    }
    box.replaceChildren(who, lanes);
  }

  E.boot("aujourdhui", async (ctx) => {
    const space = ctx.space.id;
    const today = E.swissDay();
    $("#date").textContent = label(today);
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

    let day = today, request = 0;
    async function showDay() {
      const current = ++request;
      $("#day-label").textContent = day === today ? "Aujourd’hui" : label(day);
      try {
        const rows = await events(day);
        if (current !== request) return;
        E.message($("#agenda-state"), "");
        draw(rows, people, day);
      } catch {
        if (current !== request) return;
        $("#agenda").replaceChildren();
        E.message($("#agenda-state"), "Agenda indisponible.", true);
      }
    }
    $("#prev").addEventListener("click", () => { day = addDays(day, -1); showDay(); });
    $("#next").addEventListener("click", () => { day = addDays(day, 1); showDay(); });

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
      const planned = plan.filter((p) => p.recipes || p.menu_id || p.state !== "prevu");
      ring(1, "Soirs prévus", planned.length, 7);
      const tonight = planned.find((p) => p.day === today);
      let title = tonight?.recipes?.title;
      if (!title && tonight?.menu_id) title = (await data(sb.from("recipe_menus").select("title").eq("id", tonight.menu_id).maybeSingle()))?.title;
      $("#meal-label").textContent = "Ce soir · ARÔMES";
      $("#meal").textContent = title || { dehors: "On sort", travail: "Soir de travail", invites: "Invités" }[tonight?.state] || "Rien de prévu, choisir un repas";
    }

    async function kitchen() {
      if (!book) { E.message($("#shop-state"), "Aucun carnet ARÔMES."); $("#add").hidden = true; return; }
      $("#add").hidden = !canEdit;
      await Promise.all([
        shopping().catch(() => E.message($("#shop-state"), "Courses indisponibles.", true)),
        meals().catch(() => { $("#meal").textContent = "Repas indisponibles"; })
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

    const refresh = () => Promise.all([showDay(), kitchen(), ideas().catch((e) => { console.error(e.message); ring(2, "Idées", "!"); })]);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
    await refresh();
  });
})();
