(() => {
  const E = window.Eureka;
  let loading;

  function load(key) {
    if (!loading) loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const done = (error) => {
        clearTimeout(timer);
        delete window.eurekaGoogleReady;
        if (error) reject(error);
        else resolve(window.google.maps);
      };
      const timer = setTimeout(() => done(new Error("Google Maps n’a pas répondu.")), 7000);
      window.eurekaGoogleReady = () => done();
      window.gm_authFailure = () => done(new Error("Google Maps a refusé la clé navigateur."));
      const url = new URL("https://maps.googleapis.com/maps/api/js");
      url.search = new URLSearchParams({ key, loading: "async", callback: "eurekaGoogleReady", language: "fr" });
      script.src = url.href;
      script.async = true;
      script.onerror = () => done(new Error("Impossible de charger Google Maps."));
      document.head.append(script);
    });
    return loading;
  }

  window.EurekaGoogleMap = async (host, onFailure) => {
    const configuration = await E.data(E.sb.functions.invoke("sorties-enrich", { body: { action: "carte_configuration" } }));
    const key = configuration?.google_maps_js_key || configuration?.google_maps_embed_key;
    if (!key) throw new Error("Clé Google Maps JavaScript absente.");
    const maps = await load(key);
    const map = new maps.Map(host, { center: { lat: 46.38, lng: 6.24 }, zoom: 10, gestureHandling: "cooperative",
      streetViewControl: false, mapTypeControl: false });
    window.gm_authFailure = onFailure;
    const info = new maps.InfoWindow({ maxWidth: 290 });
    const markers = [];
    let selected = null;
    info.addListener("closeclick", () => { selected = null; });
    const asPosition = ([lat, lng]) => ({ lat, lng });
    return {
      clear() {
        info.close();
        selected = null;
        for (const marker of markers) marker.setMap(null);
        markers.length = 0;
      },
      add(point, title, kind, popup, refresh) {
        const colors = { activite: "#39736d", restaurant: "#9a4a2b", hotel: "#465789" };
        const marker = new maps.Marker({ position: asPosition(point), map, title, optimized: false,
          icon: { path: maps.SymbolPath.CIRCLE, fillColor: colors[kind], fillOpacity: 1,
            strokeColor: "#fff", strokeWeight: 2, scale: 10 } });
        markers.push(marker);
        marker.addListener("click", async () => {
          selected = marker;
          info.setContent(popup());
          info.open({ map, anchor: marker });
          const content = await refresh();
          if (selected === marker) info.setContent(content);
        });
        return () => { if (selected === marker) info.setContent(popup()); };
      },
      fit(points) {
        if (!points.length) return;
        if (points.length === 1) {
          map.setCenter(asPosition(points[0]));
          map.setZoom(15);
          return;
        }
        const bounds = new maps.LatLngBounds();
        for (const point of points) bounds.extend(asPosition(point));
        map.fitBounds(bounds, 24);
      },
      hasPopup: () => !!selected,
    };
  };
})();
