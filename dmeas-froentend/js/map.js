/**
 * -------------------------------------------------------------------------- DMEAS — Interactive Tactical GIS Incident Map (Leaflet) --------------------------------------------------------------------------
 */
(function (root) {
  "use strict";

  const BASE_MAPS = {
    dark: {
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: "&copy; OpenStreetMap contributors · Dark SOC",
      darkFilter: true,
    },
    satellite: {
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      attribution: "Tiles &copy; Esri",
      darkFilter: false,
    },
    osm: {
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: "&copy; OpenStreetMap contributors",
      darkFilter: false,
    },
  };

  let leafletMap = null;
  let activeTileLayer = null;
  let markerGroup = null;
  let geofenceRing = null;
  let geofencePin = null;
  let selectedPin = null;
  let selectedCoords = null;
  let hooks = {};

  const safeStr = (val) =>
    String(val || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  function mount(options = {}) {
    hooks = options;
    if (typeof L === "undefined") return;
    leafletMap = L.map("gis-map", {
      center: [7.05, 80.15],
      zoom: 9,
      zoomControl: false,
    });
    L.control.zoom({ position: "topright" }).addTo(leafletMap);
    switchLayer("osm");
    markerGroup = L.layerGroup().addTo(leafletMap);

    leafletMap.on("click", (evt) => {
      const lat = Number(evt.latlng.lat.toFixed(6));
      const lng = Number(evt.latlng.lng.toFixed(6));
      markPickedCoords(lat, lng);
      if (hooks.onCoordsPicked) hooks.onCoordsPicked(lat, lng);
    });

    clearAlertZone();
  }

  function switchLayer(key) {
    if (!leafletMap || !BASE_MAPS[key]) return;
    if (activeTileLayer) leafletMap.removeLayer(activeTileLayer);
    const meta = BASE_MAPS[key];
    activeTileLayer = L.tileLayer(meta.url, {
      attribution: meta.attribution,
      maxZoom: 18,
    }).addTo(leafletMap);
    const mapBox = document.getElementById("gis-map");
    if (mapBox)
      mapBox.classList.toggle("dark-soc-tiles", Boolean(meta.darkFilter));
  }

  function drawAlertZone(lat, lng, zoneTitle, radiusKm = 15) {
    if (
      !leafletMap ||
      !Number.isFinite(Number(lat)) ||
      !Number.isFinite(Number(lng))
    )
      return;
    const nLat = Number(lat);
    const nLng = Number(lng);
    if (geofenceRing) leafletMap.removeLayer(geofenceRing);
    if (geofencePin) leafletMap.removeLayer(geofencePin);

    geofenceRing = L.circle([nLat, nLng], {
      radius: radiusKm * 1000,
      color: "#f43f5e",
      weight: 1.8,
      dashArray: "6 5",
      fillColor: "#f43f5e",
      fillOpacity: 0.14,
    }).addTo(leafletMap);

    const centerIcon = L.divIcon({
      className: "",
      html: '<div style="width:14px;height:14px;border-radius:50%;background:#38bdf8;border:2.5px solid #fff;box-shadow:0 0 16px #38bdf8;"></div>',
      iconSize: [14, 14],
      iconAnchor: [7, 7],
    });

    geofencePin = L.marker([nLat, nLng], { icon: centerIcon }).addTo(leafletMap)
      .bindPopup(`
      <div class="popup-card">
        <div class="popup-title">${Number(radiusKm)} km Alert Zone</div>
        <div class="popup-meta">${safeStr(zoneTitle)}<br/><span style="font-family:var(--type-code);font-size:10.5px;color:var(--accent-cyan);">${nLat.toFixed(4)}, ${nLng.toFixed(4)}</span></div>
      </div>
    `);

    const labelEl = document.getElementById("map-zone-label");
    if (labelEl) labelEl.textContent = zoneTitle;
  }

  function clearAlertZone() {
    if (leafletMap && geofenceRing) {
      leafletMap.removeLayer(geofenceRing);
      geofenceRing = null;
    }
    if (leafletMap && geofencePin) {
      leafletMap.removeLayer(geofencePin);
      geofencePin = null;
    }
    const labelEl = document.getElementById("map-zone-label");
    if (labelEl) labelEl.textContent = "No city selected";
  }

  function markPickedCoords(lat, lng) {
    if (!leafletMap) return;
    selectedCoords = { lat: Number(lat), lng: Number(lng) };
    if (selectedPin) leafletMap.removeLayer(selectedPin);

    const pinIcon = L.divIcon({
      className: "",
      html: '<div class="alert-pin picked"></div>',
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
    selectedPin = L.marker([selectedCoords.lat, selectedCoords.lng], {
      icon: pinIcon,
    }).addTo(leafletMap).bindPopup(`
      <div class="popup-card">
        <div class="popup-title">Picked Coordinates</div>
        <div class="popup-meta" style="font-family:var(--type-code);color:var(--accent-cyan);">${selectedCoords.lat.toFixed(6)}, ${selectedCoords.lng.toFixed(6)}</div>
        <div class="popup-actions"><button class="btn btn-cyan btn-xs" onclick="window.EarlyAlertApp.CONTROLLER.openReportAtPicked()">Report Incident Here</button></div>
      </div>
    `);

    const pill = document.getElementById("picked-coord-pill");
    const txt = document.getElementById("picked-coord-text");
    if (pill && txt) {
      txt.textContent = `${selectedCoords.lat.toFixed(5)}, ${selectedCoords.lng.toFixed(5)}`;
      pill.classList.remove("hidden");
    }
  }

  function resetPickedCoords() {
    selectedCoords = null;
    if (selectedPin && leafletMap) {
      leafletMap.removeLayer(selectedPin);
      selectedPin = null;
    }
    const pill = document.getElementById("picked-coord-pill");
    if (pill) pill.classList.add("hidden");
  }

  function readPickedCoords() {
    return selectedCoords;
  }

  function plotIncidents(rows) {
    if (!leafletMap || !markerGroup) return;
    markerGroup.clearLayers();
    rows.forEach((row) => {
      const lat = Number(row.latitude);
      const lng = Number(row.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const level = safeStr(row.severity || "MEDIUM");
      const idNum = Number(row.id) || 0;
      const pin = L.divIcon({
        className: "",
        html: `<div class="alert-pin sev-${level}"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      L.marker([lat, lng], { icon: pin })
        .bindPopup(
          `
        <div class="popup-card">
          <div class="popup-title">#${idNum} ${safeStr(row.title)}</div>
          <div class="popup-meta"><strong>${safeStr(row.category)}</strong> · <span style="color:var(--bad-text);">${level}</span><br/>${safeStr(row.location_name)}<br/>Status: <span style="font-family:var(--type-code);color:var(--ok-text);">${safeStr(row.status)}</span></div>
          <div class="popup-actions">
            <button class="btn btn-primary btn-xs" onclick="window.EarlyAlertApp.CONTROLLER.openForIncident('dispatch', ${idNum})">Dispatch</button>
            <button class="btn btn-ghost btn-xs" onclick="window.EarlyAlertApp.CONTROLLER.openForIncident('chat', ${idNum})">Chat</button>
          </div>
        </div>
      `,
        )
        .addTo(markerGroup);
    });
  }

  function panToPoint(lat, lng, zoom = 11) {
    if (
      leafletMap &&
      Number.isFinite(Number(lat)) &&
      Number.isFinite(Number(lng))
    ) {
      leafletMap.flyTo([Number(lat), Number(lng)], zoom, { duration: 0.75 });
    }
  }

  function resetView() {
    if (leafletMap) leafletMap.flyTo([7.25, 80.45], 8, { duration: 0.75 });
  }

  root.EarlyAlertApp = root.EarlyAlertApp || {};
  root.EarlyAlertApp.GIS_MAP = {
    mount,
    switchLayer,
    drawAlertZone,
    markPickedCoords,
    resetPickedCoords,
    readPickedCoords,
    plotIncidents,
    panToPoint,
    resetView,
  };
})(window);

root.EarlyAlertApp.GIS_MAP = {
  mount,
  switchLayer,
  drawAlertZone,
  clearAlertZone,
  markPickedCoords,
  resetPickedCoords,
  readPickedCoords,
  plotIncidents,
  panToPoint,
  resetView,
};
