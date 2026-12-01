// Customer side: the technician « en route » on a SeneMap, live (SignalR). The house, the technician gliding to each
// new position, the route (OpenRouteService through /api/route, the part already driven greyed), the time and
// distance left. The map frames both unless the person moved it (« Recentrer » then). No position for 2 minutes:
// « Dernière position il y a X min » instead of pretending it is live. The page reloads by itself when the
// technician changes the status (arrived, work started, finished).
(() => {
  "use strict";

  document.addEventListener("DOMContentLoaded", () => {
    const box = document.querySelector("[data-tracking]");
    if (!box || !window.signalR) return;

    const status = box.querySelector("[data-tracking-status]");
    const element = box.querySelector("[data-tracking-map]");
    const eta = box.querySelector("[data-tracking-eta]");
    const recenter = box.querySelector("[data-tracking-recenter]");
    const home = box.dataset.lat ? [Number(box.dataset.lng), Number(box.dataset.lat)] : null;
    const STALE = 2 * 60 * 1000;

    let map = null;
    let starting = null;
    let tech = null; // { marker, at: [lng, lat], element }
    let lastAt = 0;
    let route = null; // { coordinates, distance, duration }
    let routeAskedAt = 0;
    let userMoved = false;

    const km = (m) => (m >= 1000 ? `${(m / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km` : `${Math.round(m / 10) * 10} m`);

    // ---- Route: split at the technician (driven part grey), time left in proportion of the distance left ----
    const nearestIndex = (coords, p) => {
      let best = 0;
      let bestD = Infinity;
      coords.forEach((c, i) => {
        const d = window.SeneMap.distance(c, p);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      return { index: best, meters: bestD };
    };
    const lengthOf = (coords) => coords.reduce((sum, c, i) => (i ? sum + window.SeneMap.distance(coords[i - 1], c) : 0), 0);

    const drawRoute = () => {
      if (!map || !route || !tech) return;
      const { index } = nearestIndex(route.coordinates, tech.at);
      const ahead = [tech.at, ...route.coordinates.slice(index + 1)];
      const done = route.coordinates.slice(0, index + 1).concat([tech.at]);
      map.getSource("sc-route-ahead").setData({ type: "Feature", geometry: { type: "LineString", coordinates: ahead } });
      map.getSource("sc-route-done").setData({ type: "Feature", geometry: { type: "LineString", coordinates: done } });
      const left = lengthOf(ahead);
      const minutes = route.distance > 0 ? Math.max(1, Math.round(((route.duration * left) / route.distance) / 60)) : null;
      if (eta && minutes) eta.textContent = box.dataset.textEta.replace("{0}", minutes).replace("{1}", km(left));
    };

    const askRoute = async (force) => {
      const now = Date.now();
      const offRoute = route && tech && nearestIndex(route.coordinates, tech.at).meters > 80;
      if (!force && now - routeAskedAt < 20000 && !offRoute) return;
      routeAskedAt = now;
      try {
        const response = await fetch(`/api/route?request=${box.dataset.request}`, { headers: { Accept: "application/json" } });
        if (response.status === 200) {
          route = await response.json();
          drawRoute();
        }
      } catch {
        /* keep the last route */
      }
    };

    // ---- Framing ----
    const frame = () => {
      if (!map || userMoved) return;
      const points = [home, tech?.at].filter(Boolean);
      if (points.length === 2) {
        map.fitBounds([
          [Math.min(points[0][0], points[1][0]), Math.min(points[0][1], points[1][1])],
          [Math.max(points[0][0], points[1][0]), Math.max(points[0][1], points[1][1])],
        ], { padding: 60, maxZoom: 16, duration: 800 });
      } else if (points.length) {
        map.easeTo({ center: points[0], zoom: 15, duration: 800 });
      }
    };

    const freshness = () => {
      if (!status || !lastAt) return;
      const age = Date.now() - lastAt;
      const stale = age > STALE;
      status.textContent = stale ? box.dataset.textStale.replace("{0}", Math.round(age / 60000)) : box.dataset.textLive;
      tech?.element.classList.toggle("sc-map-tech-ancien", stale);
    };
    setInterval(freshness, 15000);

    async function ensureMap(firstPoint) {
      if (map) return map;
      if (starting) return starting;
      element.hidden = false;
      starting = window.SeneMap.create(element, { center: firstPoint ?? home ?? window.SeneMap.DAKAR, zoom: 15 })
        .then(({ map: created, maplibregl }) => {
          map = created;
          const line = (id, color, width, extra = {}) =>
            map.addLayer({ id, type: "line", source: id.replace(/-casing$/, ""), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": width, ...extra } });
          for (const id of ["sc-route-done", "sc-route-ahead"]) map.addSource(id, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          line("sc-route-done", "#B9B2A6", 5);
          line("sc-route-ahead-casing", "#FFFFFF", 8, { "line-opacity": 0.9 });
          line("sc-route-ahead", "#D9541E", 5);
          if (home) {
            const house = document.createElement("div");
            house.className = "sc-map-maison";
            house.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" fill="#F2B544"/></svg>';
            new maplibregl.Marker({ element: house }).setLngLat(home).addTo(map);
          }
          const dot = document.createElement("div");
          dot.className = "sc-map-tech";
          tech = { marker: new maplibregl.Marker({ element: dot }), element: dot, at: null };
          // The person moved the map: stop framing it for them, offer « Recentrer ».
          map.on("dragstart", () => {
            userMoved = true;
            if (recenter) recenter.hidden = false;
          });
          map.on("zoomstart", (event) => {
            if (!event.originalEvent) return;
            userMoved = true;
            if (recenter) recenter.hidden = false;
          });
          return map;
        })
        .catch(() => null);
      return starting;
    }

    recenter?.addEventListener("click", () => {
      userMoved = false;
      recenter.hidden = true;
      frame();
    });

    // ---- A new position: glide to it in about a second (no jump) ----
    let animation = 0;
    const show = async (latitude, longitude, at) => {
      const point = [longitude, latitude];
      lastAt = at ? new Date(at).getTime() : Date.now();
      freshness();
      const ready = await ensureMap(point);
      if (!ready || !tech) return;
      if (!tech.at) {
        tech.at = point;
        tech.marker.setLngLat(point).addTo(map);
      } else {
        const from = tech.at;
        const started = performance.now();
        cancelAnimationFrame(animation);
        const step = (now) => {
          const t = Math.min(1, (now - started) / 1000);
          const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
          tech.at = [from[0] + (point[0] - from[0]) * e, from[1] + (point[1] - from[1]) * e];
          tech.marker.setLngLat(tech.at);
          if (t < 1) animation = requestAnimationFrame(step);
          else drawRoute();
        };
        animation = requestAnimationFrame(step);
      }
      frame();
      drawRoute();
      askRoute(!route);
    };

    const connection = new signalR.HubConnectionBuilder().withUrl(box.dataset.hub).withAutomaticReconnect().build();
    connection.on("position", (lat, lng, at) => show(lat, lng, at));
    connection.on("status", () => location.reload());
    connection
      .start()
      .then(() => connection.invoke("Follow", box.dataset.request))
      .then((last) => last && show(last.latitude, last.longitude, last.at))
      .catch(() => {});

    // ---- Development: a fake technician driving to the house through Ouakam (Show page, « Simulateur ») ----
    document.querySelector("[data-fake-drive]")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      const end = home ?? [-17.488, 14.7225];
      const path = [[-17.4705, 14.7105], [-17.4742, 14.7131], [-17.4786, 14.7158], [-17.4821, 14.7176], [-17.4849, 14.7199], [-17.4868, 14.7212], end];
      const token = document.querySelector("input[name=__RequestVerificationToken]")?.value ?? "";
      for (let i = 0; i < path.length - 1; i++) {
        for (let k = 0; k < 4; k++) {
          const f = k / 4;
          const p = [path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f];
          const body = new FormData();
          body.append("request", box.dataset.request);
          body.append("lat", p[1].toFixed(6));
          body.append("lng", p[0].toFixed(6));
          body.append("__RequestVerificationToken", token);
          await fetch("/api/dev/position", { method: "POST", body }).catch(() => {});
          await new Promise((r) => setTimeout(r, 2500));
        }
      }
      button.disabled = false;
    });
  });
})();
