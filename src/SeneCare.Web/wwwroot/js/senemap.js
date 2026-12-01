// SeneMap: the one map of SENECARE (MapLibre, vector tiles OpenFreeMap « Positron » recoloured to the charter).
// MapLibre (≈ 250 kB) is loaded only when a map is about to show (Ui/_MapAssets gives its versioned URLs and the
// style URL, Map:StyleUrl). Light on purpose: no rotation nor tilt, pixel ratio capped at 2, small tile cache,
// shops / restaurants hidden. Without WebGL (old phones) the caller shows a message instead of the map.
(() => {
  "use strict";

  const DAKAR = [-17.47, 14.71];
  const COLORS = {
    background: "#F6F1EA",
    water: "#C9D8E0",
    park: "#DDE8D3",
    land: "#EFE9DF",
    building: "#E8E0D2",
    roadMain: "#FFFFFF",
    roadMinor: "#EFE7DC",
    casing: "#E2DACB",
    text: "#12324A",
    halo: "#F6F1EA",
  };
  const SATELLITE = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

  let library = null;
  const assets = () => document.getElementById("sc-maplibre");

  /** Loads MapLibre once (script + stylesheet), resolves with window.maplibregl. */
  function load() {
    if (window.maplibregl) return Promise.resolve(window.maplibregl);
    if (library) return library;
    const template = assets();
    if (!template) return Promise.reject(new Error("no-assets"));
    library = new Promise((resolve, reject) => {
      const css = template.content.querySelector("link");
      if (css && !document.querySelector("link[data-maplibre]")) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = css.getAttribute("href");
        link.dataset.maplibre = "";
        document.head.append(link);
      }
      const script = document.createElement("script");
      script.src = template.content.querySelector("script").getAttribute("src");
      script.onload = () => (window.maplibregl ? resolve(window.maplibregl) : reject(new Error("no-maplibre")));
      script.onerror = () => {
        library = null;
        reject(new Error("network"));
      };
      document.head.append(script);
    });
    return library;
  }

  const webgl = () => {
    try {
      const canvas = document.createElement("canvas");
      return !!(window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")));
    } catch {
      return false;
    }
  };

  const set = (map, id, kind, property, value) => {
    try {
      map[kind === "layout" ? "setLayoutProperty" : "setPaintProperty"](id, property, value);
    } catch {
      /* property not valid for this layer */
    }
  };

  /** SENECARE colours on the base style, layer by layer (by type and id): no copy of the style JSON. */
  function recolor(map) {
    for (const layer of map.getStyle().layers) {
      const id = layer.id.toLowerCase();
      if (layer.type === "background") set(map, layer.id, "paint", "background-color", COLORS.background);
      else if (layer.type === "fill") {
        if (/water|ocean|sea/.test(id)) set(map, layer.id, "paint", "fill-color", COLORS.water);
        else if (/park|wood|grass|forest|cemetery|garden|pitch|green/.test(id)) set(map, layer.id, "paint", "fill-color", COLORS.park);
        else if (/building/.test(id)) set(map, layer.id, "paint", "fill-color", COLORS.building);
        else if (/landuse|landcover|residential/.test(id)) set(map, layer.id, "paint", "fill-color", COLORS.land);
      } else if (layer.type === "line") {
        if (/water/.test(id)) set(map, layer.id, "paint", "line-color", COLORS.water);
        else if (/casing/.test(id)) set(map, layer.id, "paint", "line-color", COLORS.casing);
        else if (/motorway|trunk|primary|major|secondary/.test(id)) set(map, layer.id, "paint", "line-color", COLORS.roadMain);
        else if (/highway|road|street|minor|service|path|track|tertiary|tunnel|bridge/.test(id)) set(map, layer.id, "paint", "line-color", COLORS.roadMinor);
      } else if (layer.type === "symbol") {
        // Shops, restaurants, etc.: hidden (a map to find a house, not a guide).
        if (/poi|amenity|shop|food|aerodrome|airport|aeroway|transit|station/.test(id)) {
          set(map, layer.id, "layout", "visibility", "none");
          continue;
        }
        set(map, layer.id, "paint", "text-color", COLORS.text);
        set(map, layer.id, "paint", "text-halo-color", COLORS.halo);
        if (/road|highway|street/.test(id)) set(map, layer.id, "paint", "text-opacity", 0.75);
      }
    }
  }

  /** Aerial view (Esri World Imagery), under the labels, hidden until « Satellite » is chosen. */
  function addSatellite(map) {
    if (map.getSource("sc-satellite")) return;
    map.addSource("sc-satellite", { type: "raster", tiles: [SATELLITE], tileSize: 256, maxzoom: 18, attribution: "Imagerie © Esri" });
    const firstLabel = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
    map.addLayer({ id: "sc-satellite", type: "raster", source: "sc-satellite", layout: { visibility: "none" } }, firstLabel);
  }

  /** Shows a message in place of the map (no WebGL, style or network failure). */
  function fail(container, key) {
    container.classList.remove("sc-map-chargement");
    const text = container.dataset[key] || container.dataset.textMapError || "";
    container.replaceChildren();
    const p = document.createElement("p");
    p.className = "sc-map-message";
    p.textContent = text;
    container.append(p);
  }

  /**
   * Creates a map in `container` (its skeleton shows meanwhile). Resolves with { map, maplibregl } once the style is
   * loaded and recoloured; rejects (and shows the container's data-text-no-webgl / data-text-map-error) otherwise.
   */
  async function create(container, { center = DAKAR, zoom = 13 } = {}) {
    container.classList.add("sc-map-chargement");
    if (!webgl()) {
      fail(container, "textNoWebgl");
      throw new Error("no-webgl");
    }
    let maplibregl;
    try {
      maplibregl = await load();
    } catch (error) {
      fail(container, "textMapError");
      throw error;
    }
    const style = document.querySelector("meta[name=sc-map-style]")?.content;
    const map = new maplibregl.Map({
      container,
      style,
      center,
      zoom,
      minZoom: 5,
      maxZoom: 18.5,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      maxPitch: 0,
      fadeDuration: 0,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      maxTileCacheSize: 60,
      refreshExpiredTiles: false,
      attributionControl: { compact: true },
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), 20000);
      map.once("load", () => {
        clearTimeout(timer);
        resolve();
      });
      map.on("error", (event) => {
        // Before the first load, a style error is fatal; later tile errors are ignored (the map keeps working).
        if (!map.loaded() && event?.error?.message && /style/i.test(event.error.message)) {
          clearTimeout(timer);
          reject(event.error);
        }
      });
    }).catch((error) => {
      map.remove();
      fail(container, "textMapError");
      throw error;
    });

    recolor(map);
    addSatellite(map);
    // Compact credit (« © OpenStreetMap » stays one tap away on the ⓘ): folded at start on small screens too.
    container.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
    container.classList.remove("sc-map-chargement");
    // Removed with its page (HTMX swaps, navigation): no WebGL context left behind.
    window.addEventListener("pagehide", () => map.remove(), { once: true });
    return { map, maplibregl };
  }

  /** « Plan / Satellite » button next to a map: toggles the aerial layer, remembers the choice on this phone. */
  function layerButton(map, button) {
    if (!button) return;
    const show = (aerial) => {
      map.setLayoutProperty("sc-satellite", "visibility", aerial ? "visible" : "none");
      button.querySelector("[data-map-layer-text]").textContent = aerial ? button.dataset.textPlan : button.dataset.textSatellite;
      button.setAttribute("aria-pressed", String(aerial));
      try {
        localStorage.setItem("sc-map-layer", aerial ? "satellite" : "plan");
      } catch {
        /* private mode */
      }
    };
    let remembered = null;
    try {
      remembered = localStorage.getItem("sc-map-layer");
    } catch {
      /* private mode */
    }
    show(remembered === "satellite");
    button.hidden = false;
    button.addEventListener("click", () => show(map.getLayoutProperty("sc-satellite", "visibility") !== "visible"));
  }

  const debounce = (fn, ms) => {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), ms);
    };
  };

  /** Metres between two [lng, lat] points. */
  const distance = (a, b) => {
    const rad = (d) => (d * Math.PI) / 180;
    const dLat = rad(b[1] - a[1]);
    const dLng = rad(b[0] - a[0]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
  };

  window.SeneMap = { DAKAR, create, load, layerButton, debounce, distance };
})();
