/**
 * --------------------------------------------------------------------------
 * DMEAS — Centralized Runtime Settings and Backend Route Map (dmeas-backend)
 * --------------------------------------------------------------------------
 */
(function (root) {
  "use strict";

  const CONFIG_STORAGE_KEY = "earlyalert_runtime_cfg_v4";

  function isLocalHost() {
    if (!root.location) return false;
    if (root.location.protocol === "file:") return true;
    const host = String(root.location.hostname || "").toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "[::1]"
    ) {
      return true;
    }
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    return false;
  }

  function isPlainObject(val) {
    return Boolean(val && typeof val === "object" && !Array.isArray(val));
  }

  const BASE_SETTINGS = {
    simulatorEnabled: false,
    serverBaseUrl: isLocalHost()
      ? "http://localhost:5000/api"
      : "https://dmeas-1.onrender.com/api",
    routes: {
      signIn: "/auth/login",
      signUp: "/auth/register",
      profile: "/auth/profile",
      analytics: "/analytics",
      weather: "/weather",
      // Append ?demo=true in Admin API Settings only when testing demo scan mode
      weatherScan: "/weather/scan",
      alerts: "/alerts",
      disasters: "/disasters",
      assignOfficer: "/disasters/:id/assign",
      deleteDisaster: "/disasters/:id",
      dispatches: "/dispatches",
      dispatchStatus: "/dispatches/:id/status",
      messages: "/messages",
      messagesByDisaster: "/messages/:disasterId",
      agencies: "/admin/agencies",
      officers: "/admin/officers",
      alerts: "/alerts",
      testNotification: "/alerts/test-notification",
    },
  };

  // Fallback list aligned 1:1 with dmeas_db.agencies (overridden live via GET /api/admin/agencies)
  const RESPONSE_AGENCIES = [
    {
      code: 1,
      title: "Sri Lanka Police Emergency",
      shortLabel: "SL Police",
      agencyType: "POLICE",
      district: "Colombo",
      contact_hotline: "119",
      team: "Colombo · Traffic & Road Emergency",
    },
    {
      code: 2,
      title: "Fire & Rescue Department",
      shortLabel: "Fire Dept",
      agencyType: "FIRE_RESCUE",
      district: "Colombo",
      contact_hotline: "110",
      team: "Colombo · Fire & Industrial HazMat",
    },
    {
      code: 3,
      title: "Disaster Management Centre (DMC)",
      shortLabel: "DMC",
      agencyType: "DMC",
      district: "Gampaha",
      contact_hotline: "117",
      team: "Gampaha · Flood, Landslide & Storm Ops",
    },
    {
      code: 4,
      title: "National Hospital Ambulance Service",
      shortLabel: "Hospital EMS",
      agencyType: "HOSPITAL",
      district: "Kandy",
      contact_hotline: "1990",
      team: "Kandy · Emergency Medical Support",
    },
  ];

  // Matches dmeas_db.disasters.category ENUM & departmentRouting.js
  const REPORT_CATEGORIES = [
    "FLOOD",
    "LANDSLIDE",
    "FIRE",
    "STORM",
    "INDUSTRIAL",
    "ROAD_EMERGENCY",
  ];

  const ALERT_LEVELS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

  // Matches dmeas_db.disasters.current_status ENUM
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
      const parsed = JSON.parse(
        localStorage.getItem(CONFIG_STORAGE_KEY) || "{}",
      );
      const cached = isPlainObject(parsed) ? parsed : {};
      const cachedRoutes = isPlainObject(cached.routes) ? cached.routes : {};
      return {
        simulatorEnabled:
          typeof cached.simulatorEnabled === "boolean"
            ? cached.simulatorEnabled
            : BASE_SETTINGS.simulatorEnabled,
        serverBaseUrl:
          typeof cached.serverBaseUrl === "string" &&
          cached.serverBaseUrl.trim()
            ? cached.serverBaseUrl.trim().replace(/\/+$/, "")
            : BASE_SETTINGS.serverBaseUrl,
        routes: Object.assign({}, BASE_SETTINGS.routes, cachedRoutes),
      };
    } catch (_) {
      return JSON.parse(JSON.stringify(BASE_SETTINGS));
    }
  }

  function writeSettings(patch) {
    const current = readSettings();
    const safePatch = isPlainObject(patch) ? patch : {};
    const merged = {
      simulatorEnabled:
        typeof safePatch.simulatorEnabled === "boolean"
          ? safePatch.simulatorEnabled
          : current.simulatorEnabled,
      serverBaseUrl:
        typeof safePatch.serverBaseUrl === "string" &&
        safePatch.serverBaseUrl.trim()
          ? safePatch.serverBaseUrl.trim().replace(/\/+$/, "")
          : current.serverBaseUrl,
      routes: Object.assign(
        {},
        BASE_SETTINGS.routes,
        current.routes,
        isPlainObject(safePatch.routes) ? safePatch.routes : {},
      ),
    };
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(merged));
    } catch (_) {
      // Ignore storage quota / privacy mode failures
    }
    return merged;
  }

  function restoreDefaults() {
    try {
      localStorage.removeItem(CONFIG_STORAGE_KEY);
    } catch (_) {
      // Ignore restricted storage errors
    }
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
