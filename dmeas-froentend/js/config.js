/**
 * -------------------------------------------------------------------------- DMEAS — Centralized Runtime Settings and Backend Route Map (dmeas-backend) --------------------------------------------------------------------------
 */
(function (root) {
  "use strict";

  const CONFIG_STORAGE_KEY = "earlyalert_runtime_cfg_v3";

  const BASE_SETTINGS = {
    simulatorEnabled: false,
    serverBaseUrl: "https://dmeas-1.onrender.com/api",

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
      title: "Sri Lanka Police Emergency",
      shortLabel: "SL Police",
      team: "Emergency Dispatch (119) — Colombo",
    },
    {
      code: 2,
      title: "Fire & Rescue Department",
      shortLabel: "Fire Dept",
      team: "Fire & Rescue Unit (110) — Colombo",
    },
    {
      code: 3,
      title: "Disaster Management Centre (DMC)",
      shortLabel: "DMC",
      team: "Disaster Relief Ops (117) — Gampaha",
    },
    {
      code: 4,
      title: "National Hospital Ambulance Service",
      shortLabel: "1990 EMS",
      team: "Emergency Medical Unit (1990) — Kandy",
    },
  ];

  const REPORT_CATEGORIES = [
    "FLOOD",
    "LANDSLIDE",
    "FIRE",
    "STORM",
    "INDUSTRIAL",
    "ROAD_EMERGENCY",
  ];
  const ALERT_LEVELS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
  const INCIDENT_STATES = [
    "REPORTED",
    "UNDER_INVESTIGATION",
    "DISPATCHED",
    "AREA_EVACUATED",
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
