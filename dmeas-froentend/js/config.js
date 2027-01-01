/**
 * --------------------------------------------------------------------------
 * DMEAS — Centralized Runtime Settings and Backend Route Map (dmeas-backend)
 * --------------------------------------------------------------------------
 */
(function (root) {
  "use strict";

  const CONFIG_STORAGE_KEY = "earlyalert_runtime_cfg_v4";

  const HOST = (root.location && root.location.hostname) || "";
  const IS_LOCAL_HOST = HOST === "localhost" || HOST === "127.0.0.1";

  const BASE_SETTINGS = {
    simulatorEnabled: false,
    serverBaseUrl: IS_LOCAL_HOST
      ? "http://localhost:5000/api"
      : "https://dmeas-1.onrender.com/api", // Replace if your new Render backend URL changed
    routes: {
      signIn: "/auth/login",
      signUp: "/auth/register",
      analytics: "/analytics",
      weather: "/weather",
      weatherScan: "/weather/scan?demo=true",
      alerts: "/alerts",
      disasters: "/disasters",
      dispatches: "/dispatches",
      dispatchStatus: "/dispatches/:id/status",
      messages: "/messages",
      messagesByDisaster: "/messages/:disasterId",
    },
  };

  const RESPONSE_AGENCIES = [
    {
      code: 1,
      title: "Disaster Management Centre (DMC)",
      shortLabel: "DMC",
      team: "Rapid Boat & Rescue Ops",
    },
    {
      code: 2,
      title: "Sri Lanka Police",
      shortLabel: "SL Police",
      team: "Traffic & Road Closure Unit",
    },
    {
      code: 3,
      title: "Sri Lanka Army Search & Rescue",
      shortLabel: "SL Army",
      team: "Heavy Rescue Brigade",
    },
    {
      code: 4,
      title: "Sri Lanka Navy Flood Relief",
      shortLabel: "SL Navy",
      team: "Amphibious Relief Craft",
    },
    {
      code: 5,
      title: "Fire & Rescue Department",
      shortLabel: "Fire Dept",
      team: "HazMat & Extraction",
    },
    {
      code: 6,
      title: "Suwa Seriya (1990) Ambulance Service",
      shortLabel: "1990 EMS",
      team: "Emergency Medical Unit",
    },
    {
      code: 7,
      title: "National Building Research Organisation (NBRO)",
      shortLabel: "NBRO",
      team: "Landslide Geotech Team",
    },
  ];

  const REPORT_CATEGORIES = [
    "FLOOD",
    "LANDSLIDE",
    "CYCLONE",
    "FIRE",
    "EARTHQUAKE",
    "TSUNAMI",
    "DROUGHT",
    "OTHER",
  ];
  const ALERT_LEVELS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
  const INCIDENT_STATES = [
    "REPORTED",
    "UNDER_INVESTIGATION",
    "DISPATCHED",
    "UNDER_CONTROL",
    "CLOSED",
  ];

  function readSettings() {
    try {
      const cached = JSON.parse(
        localStorage.getItem(CONFIG_STORAGE_KEY) || "{}",
      );
      return {
        simulatorEnabled:
          typeof cached.simulatorEnabled === "boolean"
            ? cached.simulatorEnabled
            : BASE_SETTINGS.simulatorEnabled,
        serverBaseUrl: cached.serverBaseUrl || BASE_SETTINGS.serverBaseUrl,
        routes: Object.assign({}, BASE_SETTINGS.routes, cached.routes || {}),
      };
    } catch (_) {
      return JSON.parse(JSON.stringify(BASE_SETTINGS));
    }
  }

  function writeSettings(patch) {
    const merged = Object.assign({}, readSettings(), patch);
    if (patch && patch.routes) {
      merged.routes = Object.assign({}, BASE_SETTINGS.routes, patch.routes);
    }
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(merged));
    return merged;
  }

  function restoreDefaults() {
    localStorage.removeItem(CONFIG_STORAGE_KEY);
    return readSettings();
  }

  function getServerOrigin() {
    return readSettings()
      .serverBaseUrl.replace(/\/api\/?$/i, "")
      .replace(/\/+$/, "");
  }

  root.EarlyAlertApp = root.EarlyAlertApp || {};
  root.EarlyAlertApp.SETTINGS = {
    BASE_SETTINGS,
    RESPONSE_AGENCIES,
    REPORT_CATEGORIES,
    ALERT_LEVELS,
    INCIDENT_STATES,
    read: readSettings,
    write: writeSettings,
    restoreDefaults,
    getServerOrigin,
  };
})(window);
