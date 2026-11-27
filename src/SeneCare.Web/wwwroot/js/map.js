// « Mes logements » map: tap to place the house, or use the phone's position. Leaflet + OpenStreetMap.
(() => {
  "use strict";

  const DAKAR = [14.7167, -17.4677];

  document.addEventListener("DOMContentLoaded", () => {
    const element = document.querySelector("[data-map]");
    if (!element || !window.L) return;

    const lat = document.getElementById(element.dataset.latInput);
    const lng = document.getElementById(element.dataset.lngInput);
    const start = lat.value && lng.value ? [Number(lat.value), Number(lng.value)] : null;

    const map = L.map(element, { zoomControl: true }).setView(start ?? DAKAR, start ? 17 : 12);
    const plan = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "© OpenStreetMap",
    });
    // Aerial view (Esri World Imagery, free with the credit): streets often have no name, the roof is easy to spot.
    // Heavier on data than the plan, so the plan stays the default; the choice is remembered on this phone.
    const satellite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19,
      maxNativeZoom: 18,
      attribution: "Imagerie © Esri",
    });
    const layerButton = element.parentElement.querySelector("[data-map-layer]");
    const remembered = (() => { try { return localStorage.getItem("sc-map-layer"); } catch { return null; } })();
    const show = (aerial) => {
      map.removeLayer(aerial ? plan : satellite);
      (aerial ? satellite : plan).addTo(map);
      if (layerButton) {
        layerButton.querySelector("[data-map-layer-text]").textContent =
          aerial ? layerButton.dataset.textPlan : layerButton.dataset.textSatellite;
        layerButton.setAttribute("aria-pressed", String(aerial));
      }
      try { localStorage.setItem("sc-map-layer", aerial ? "satellite" : "plan"); } catch { /* private mode */ }
    };
    show(remembered === "satellite");
    if (layerButton) {
      layerButton.hidden = false;
      L.DomEvent.disableClickPropagation(layerButton);
      layerButton.addEventListener("click", () => show(!map.hasLayer(satellite)));
    }

    let marker = start ? L.marker(start).addTo(map) : null;

    // The chosen neighborhood (app.js « sc:neighborhood »): where the map opens, and how far from it a pin may be.
    // The server refuses the same pins (AddPropertyHandler); here the person learns it at once.
    let area = null;
    let areaName = "";
    const warning = document.querySelector("[data-map-warning]");
    const inSenegal = (p) => p.lat >= 12.2 && p.lat <= 16.8 && p.lng >= -17.7 && p.lng <= -11.2;
    const check = () => {
      if (!warning) return;
      const point = marker?.getLatLng();
      const far = point && (!inSenegal(point) || (area && map.distance(point, [area.lat, area.lng]) > area.radius * 1000));
      warning.textContent = far
        ? (area && inSenegal(point) ? warning.dataset.textFar.replace("{0}", areaName) : warning.dataset.textAbroad)
        : "";
      warning.hidden = !far;
    };

    const place = (point, zoom) => {
      lat.value = point.lat.toFixed(6);
      lng.value = point.lng.toFixed(6);
      if (marker) marker.setLatLng(point);
      else marker = L.marker(point).addTo(map);
      if (zoom) map.setView(point, zoom);
      check();
    };

    document.addEventListener("sc:neighborhood", (event) => {
      areaName = event.detail?.name ?? "";
      area = event.detail?.area ?? null;
      if (!area) { check(); return; }
      // Open on the neighborhood, unless the pin is already in it (it was placed there on purpose).
      const pin = marker?.getLatLng();
      const pinInside = pin && map.distance(pin, [area.lat, area.lng]) <= area.radius * 1000;
      if (!pinInside) map.setView([area.lat, area.lng], area.zoom || 15);
      check();
    });

    map.on("click", (event) => place(event.latlng));

    const locate = document.querySelector("[data-map-locate]");

    // On a phone the person is usually at home: ask for the position as soon as the map shows (the browser
    // asks for the permission), once. On a computer the button stays the way to do it. Not when the site is
    // already blocked: the browser would not ask again, the person would only get an error.
    let asked = false;
    const askPositionOnPhone = async () => {
      if (asked || marker || !locate || !navigator.geolocation || !matchMedia("(pointer: coarse)").matches) return;
      if (element.offsetParent === null) return;
      asked = true;
      const state = await navigator.permissions?.query({ name: "geolocation" }).then((p) => p.state).catch(() => "prompt");
      if (state !== "denied") locate.click();
    };

    // Inside the sign-up steps the map starts hidden: resize and recentre it once it is shown.
    document.addEventListener("sc:wizard-step", () => {
      if (element.offsetParent === null) return;
      map.invalidateSize();
      if (!marker) map.setView(area ? [area.lat, area.lng] : DAKAR, area ? area.zoom || 15 : 12);
      askPositionOnPhone();
    });
    setTimeout(askPositionOnPhone, 0);

    locate?.addEventListener("click", () => {
      if (!navigator.geolocation) return;
      const label = locate.lastChild.textContent;
      locate.lastChild.textContent = locate.dataset.textLocating;
      navigator.geolocation.getCurrentPosition(
        (position) => {
          locate.lastChild.textContent = label;
          place({ lat: position.coords.latitude, lng: position.coords.longitude }, 18);
        },
        (error) => {
          locate.lastChild.textContent = label;
          // Say what to do: unblock the site, switch the phone's location on, or try again / touch the map.
          const text = error.code === 1 ? locate.dataset.textBlocked
            : error.code === 2 ? locate.dataset.textOff
              : error.code === 3 ? locate.dataset.textTimeout
                : locate.dataset.textDenied;
          window.scToast?.(text ?? locate.dataset.textDenied, "erreur");
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
      );
    });
  });
})();
