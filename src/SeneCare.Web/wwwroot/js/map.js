// « Mon logement » map (sign-up and « Ajouter un logement »), on SeneMap. A pin fixed in the middle, the way ride
// apps do it: the person moves the map under the pin, the position is the centre of the map. « Utiliser ma
// position », an address search, and the approximate address of the point (editable). MapLibre is loaded only
// when the map becomes visible (the sign-up shows it at step 3).
(() => {
  "use strict";

  document.addEventListener("DOMContentLoaded", () => {
    const element = document.querySelector("[data-map]");
    if (!element || !window.SeneMap) return;
    const { create, layerButton, debounce, distance, DAKAR } = window.SeneMap;

    const lat = document.getElementById(element.dataset.latInput);
    const lng = document.getElementById(element.dataset.lngInput);
    const address = document.querySelector("[data-map-address]");
    const search = document.querySelector("[data-map-search]");
    const results = document.querySelector("[data-map-results]");
    const warning = document.querySelector("[data-map-warning]");
    const hint = document.querySelector("[data-map-hint]");
    const locate = document.querySelector("[data-map-locate]");

    let map = null;
    let placed = lat.value && lng.value ? [Number(lng.value), Number(lat.value)] : null;
    let area = null; // chosen neighborhood (app.js « sc:neighborhood »): centre + radius in km
    let areaName = "";
    let pendingPlace = false; // the next end of move sets the position (locate, search)
    let userMoving = false;
    let addressEdited = false;
    let editedAt = null;

    // ---- Position checks (the server refuses the same pins: AddPropertyHandler) ----
    const inSenegal = (p) => p[1] >= 12.2 && p[1] <= 16.8 && p[0] >= -17.7 && p[0] <= -11.2;
    const check = () => {
      if (!warning) return;
      const far = placed && (!inSenegal(placed) || (area && distance(placed, [area.lng, area.lat]) > area.radius * 1000));
      warning.textContent = far ? (area && inSenegal(placed) ? warning.dataset.textFar.replace("{0}", areaName) : warning.dataset.textAbroad) : "";
      warning.hidden = !far;
    };

    // ---- Address of the point (server: Nominatim, cached), unless the person typed their own here ----
    const reverse = debounce(async (point) => {
      if (!address || (addressEdited && editedAt && distance(point, editedAt) < 60)) return;
      try {
        const response = await fetch(`/api/geocode/inverse?lat=${point[1].toFixed(5)}&lng=${point[0].toFixed(5)}`, { headers: { Accept: "application/json" } });
        if (response.status !== 200) return;
        const answer = await response.json();
        if (answer?.label) {
          address.value = answer.label;
          addressEdited = false;
        }
      } catch {
        /* offline: the person can type it */
      }
    }, 500);
    address?.addEventListener("input", () => {
      addressEdited = true;
      editedAt = placed;
    });

    const place = (point) => {
      placed = point;
      lat.value = point[1].toFixed(6);
      lng.value = point[0].toFixed(6);
      lat.dispatchEvent(new Event("change", { bubbles: true }));
      if (hint) hint.hidden = true;
      check();
      reverse(point);
    };

    async function start() {
      if (map || element.offsetParent === null) return;
      const center = placed ?? (area ? [area.lng, area.lat] : DAKAR);
      try {
        ({ map } = await create(element, { center, zoom: placed ? 17 : area ? area.zoom || 15 : 13 }));
      } catch {
        return; // message shown in place of the map; « Utiliser ma position » still works
      }
      // The pin, fixed in the middle (its tip on the centre).
      const pin = document.createElement("div");
      pin.className = "sc-map-pin";
      pin.setAttribute("aria-hidden", "true");
      element.append(pin);
      layerButton(map, element.parentElement.querySelector("[data-map-layer]"));
      map.on("dragstart", () => (userMoving = true));
      map.on("zoomstart", (event) => event.originalEvent && (userMoving = true));
      map.on("moveend", () => {
        if (!userMoving && !pendingPlace) return;
        userMoving = false;
        pendingPlace = false;
        const c = map.getCenter();
        place([c.lng, c.lat]);
      });
      askPositionOnPhone();
    }

    document.addEventListener("sc:neighborhood", (event) => {
      areaName = event.detail?.name ?? "";
      area = event.detail?.area ?? null;
      check();
      // Open on the neighborhood, unless the pin is already in it (placed there on purpose).
      if (!area || !map) return;
      if (!placed || distance(placed, [area.lng, area.lat]) > area.radius * 1000) map.jumpTo({ center: [area.lng, area.lat], zoom: area.zoom || 15 });
    });

    // ---- « Utiliser ma position » ----
    const goTo = (point, zoom) => {
      if (map) {
        pendingPlace = true;
        map.flyTo({ center: point, zoom, speed: 1.6 });
      } else {
        place(point);
      }
    };
    locate?.addEventListener("click", () => {
      if (!navigator.geolocation) return;
      const label = locate.lastChild.textContent;
      locate.lastChild.textContent = locate.dataset.textLocating;
      navigator.geolocation.getCurrentPosition(
        (position) => {
          locate.lastChild.textContent = label;
          goTo([position.coords.longitude, position.coords.latitude], 18);
        },
        (error) => {
          locate.lastChild.textContent = label;
          // Say what to do: unblock the site, switch the phone's location on, or try again / move the map.
          const text = error.code === 1 ? locate.dataset.textBlocked
            : error.code === 2 ? locate.dataset.textOff
              : error.code === 3 ? locate.dataset.textTimeout
                : locate.dataset.textDenied;
          window.scToast?.(text ?? locate.dataset.textDenied, "erreur");
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
      );
    });

    // On a phone the person is usually at home: ask once as soon as the map shows. Not when the site is blocked
    // (the browser would not ask again, the person would only get an error).
    let asked = false;
    const askPositionOnPhone = async () => {
      if (asked || placed || !locate || !navigator.geolocation || !matchMedia("(pointer: coarse)").matches) return;
      if (element.offsetParent === null) return;
      asked = true;
      const state = await navigator.permissions?.query({ name: "geolocation" }).then((p) => p.state).catch(() => "prompt");
      if (state !== "denied") locate.click();
    };

    // ---- Address search (server: Nominatim, Senegal only), suggestions under the field ----
    const suggest = debounce(async () => {
      const text = search.value.trim();
      if (text.length < 3) {
        results.replaceChildren();
        return;
      }
      try {
        const response = await fetch(`/api/geocode?q=${encodeURIComponent(text)}`, { headers: { Accept: "application/json" } });
        const found = response.ok ? await response.json() : [];
        results.replaceChildren(
          ...found.map((r) => {
            const li = document.createElement("li");
            const button = document.createElement("button");
            button.type = "button";
            button.className = "sc-map-suggestion";
            button.textContent = r.label;
            button.addEventListener("click", () => {
              search.value = r.label;
              results.replaceChildren();
              goTo([r.lng, r.lat], 17);
            });
            li.append(button);
            return li;
          }),
        );
        if (!found.length && search.dataset.textNone) {
          const li = document.createElement("li");
          li.className = "px-3 py-2 text-sm text-charbon-doux";
          li.textContent = search.dataset.textNone;
          results.append(li);
        }
      } catch {
        results.replaceChildren();
      }
    }, 500);
    search?.addEventListener("input", suggest);
    search?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") event.preventDefault(); // never submits the sign-up form
    });

    // Inside the sign-up steps the map starts hidden: created once its step shows (lazy), resized after.
    document.addEventListener("sc:wizard-step", () => {
      if (element.offsetParent === null) return;
      if (map) map.resize();
      else start();
    });
    start();
  });
})();
