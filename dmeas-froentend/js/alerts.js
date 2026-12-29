/**
 * DMEAS — Broadcast Alert & Test Notification Controller (frontend/js/alerts.js)
 */
(function (root) {
  "use strict";

  const AUTH_STORAGE_KEY = "earlyalert_auth_state_v1";
  const byId = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getApiConfig() {
    const cfg = root.EarlyAlertApp?.SETTINGS?.read?.() || {};
    const rawBase = cfg.serverBaseUrl || "http://localhost:5000/api";
    return {
      simulatorEnabled: Boolean(cfg.simulatorEnabled),
      baseUrl: String(rawBase).replace(/\/+$/, ""),
    };
  }

  function getAuthToken() {
    const svc = root.EarlyAlertApp?.SERVICE;
    const fromService =
      svc?.readSession?.()?.token ||
      svc?.getSession?.()?.token ||
      svc?.currentOperator?.()?.token;
    if (fromService) return fromService;

    try {
      const saved = JSON.parse(
        localStorage.getItem(AUTH_STORAGE_KEY) || "null",
      );
      return saved?.token || null;
    } catch {
      return null;
    }
  }

  function notify(msg, kind = "info") {
    root.EarlyAlertApp?.CONTROLLER?.notify?.(msg, kind);
  }

  function openLoginModal() {
    const modal = byId("settings-modal");
    if (!modal) return;
    const authTab = modal.querySelector('[data-modal-tab="auth"]');
    if (authTab) authTab.click();
    modal.classList.add("open");
    const emailEl = byId("auth-email");
    if (emailEl && !emailEl.value.trim()) {
      emailEl.focus();
    } else {
      byId("auth-password")?.focus();
    }
  }

  function setBanner(elId, kind, html) {
    const el = byId(elId);
    if (!el) return;
    if (!html) {
      el.className = "alert-banner hidden";
      el.innerHTML = "";
      return;
    }
    el.className = `alert-banner ${kind}`;
    el.innerHTML = html;
  }

  function renderModeBadge() {
    const badge = byId("alert-mode-badge");
    const text = byId("alert-mode-text");
    if (!badge || !text) return;

    const { simulatorEnabled } = getApiConfig();
    if (simulatorEnabled) {
      badge.classList.add("is-sim");
      text.textContent = "Demo Simulator";
    } else {
      badge.classList.remove("is-sim");
      text.textContent = "Live API";
    }
  }

  async function postWithJwt(path, bodyObj) {
    const { baseUrl } = getApiConfig();
    const token = getAuthToken();

    if (!token) {
      const err = new Error("NO_TOKEN");
      err.code = "NO_TOKEN";
      throw err;
    }

    const res = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(bodyObj),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || data.error || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function showAuthError(bannerId, err) {
    if (err.code === "NO_TOKEN" || err.status === 401) {
      setBanner(
        bannerId,
        "error",
        "Please sign in as an OFFICER or ADMIN first." +
          '<button type="button" class="alert-inline-btn" data-open-login="1">Open Login</button>',
      );
      byId(bannerId)
        ?.querySelector('[data-open-login="1"]')
        ?.addEventListener("click", openLoginModal);
      return;
    }
    if (err.status === 403) {
      setBanner(
        bannerId,
        "error",
        "Access denied: only OFFICER or ADMIN accounts can send alerts.",
      );
      return;
    }
    setBanner(
      bannerId,
      "error",
      `Request failed: ${escapeHtml(err.message || "Server error")}`,
    );
  }

  async function handleBroadcastAlert() {
    setBanner("alert-status-banner", "", "");

    const disasterId = Number(byId("disp-disaster-id")?.value);
    const alertMessage = (byId("alert-message")?.value || "").trim();
    const safetyInstructions = (byId("alert-safety")?.value || "").trim();
    const rawRadius = Number(byId("alert-radius")?.value);
    const radiusKm =
      Number.isFinite(rawRadius) && rawRadius > 0 ? rawRadius : 15;
    const channel = String(byId("alert-channel")?.value || "ALL").toUpperCase();

    if (!Number.isInteger(disasterId) || disasterId < 1) {
      setBanner(
        "alert-status-banner",
        "error",
        "Enter a valid Target Disaster ID (1 or higher) above.",
      );
      return;
    }
    if (!alertMessage) {
      setBanner(
        "alert-status-banner",
        "error",
        "Enter an alert message before broadcasting.",
      );
      byId("alert-message")?.focus();
      return;
    }

    const { simulatorEnabled } = getApiConfig();
    if (simulatorEnabled) {
      setBanner(
        "alert-status-banner",
        "info",
        `<strong>Demo Simulator:</strong> Simulated ${escapeHtml(channel)} alert for Disaster #${disasterId} (${radiusKm} km). Turn Demo Simulator OFF to save in MySQL and trigger real backend notifications.`,
      );
      notify(`Simulated ${channel} alert for Disaster #${disasterId}.`, "info");
      return;
    }

    const btn = byId("btn-broadcast-alert");
    const originalText = btn ? btn.textContent : "Broadcast Alert";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Broadcasting...";
    }

    try {
      const data = await postWithJwt("/alerts", {
        disaster_id: disasterId,
        alert_message: alertMessage,
        safety_instructions: safetyInstructions || null,
        channel,
        radius_km: radiusKm,
      });

      let deliveryHtml = "";
      if (data.delivery) {
        const d = data.delivery;
        const modeTag = d.dry_run ? "DRY_RUN" : "LIVE";
        deliveryHtml =
          `<div class="alert-delivery-line">` +
          `[${modeTag}] SMS: ${d.sms?.sent ?? 0}/${d.sms?.attempted ?? 0} sent (${d.sms?.failed ?? 0} failed) · ` +
          `Email: ${d.email?.sent ?? 0}/${d.email?.attempted ?? 0} sent (${d.email?.failed ?? 0} failed)` +
          `</div>`;
      } else if (channel === "IN_APP") {
        deliveryHtml =
          '<div class="alert-delivery-line">Saved as IN_APP only (no SMS/Email queued).</div>';
      }

      setBanner(
        "alert-status-banner",
        "success",
        `Alert <strong>#${escapeHtml(data.alert_id)}</strong> created (${escapeHtml(data.channel || channel)}, ${escapeHtml(data.radius_km || radiusKm)} km).${deliveryHtml}`,
      );
      notify(`Alert #${data.alert_id} broadcast (${channel}).`, "success");
    } catch (err) {
      showAuthError("alert-status-banner", err);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = originalText;
      }
    }
  }

  function clearAlertForm() {
    if (byId("alert-message")) byId("alert-message").value = "";
    if (byId("alert-safety")) byId("alert-safety").value = "";
    if (byId("alert-radius")) byId("alert-radius").value = "15";
    if (byId("alert-channel")) byId("alert-channel").value = "ALL";
    setBanner("alert-status-banner", "", "");
  }

  async function handleTestNotification() {
    setBanner("test-notify-banner", "", "");

    const channel = String(
      byId("test-notify-channel")?.value || "ALL",
    ).toUpperCase();
    const phone = (byId("test-notify-phone")?.value || "").trim();
    const email = (byId("test-notify-email")?.value || "").trim();
    const message = (byId("test-notify-message")?.value || "").trim();

    if (channel === "SMS" && !phone) {
      setBanner(
        "test-notify-banner",
        "error",
        "Enter a phone number for SMS testing.",
      );
      return;
    }
    if (channel === "EMAIL" && !email) {
      setBanner(
        "test-notify-banner",
        "error",
        "Enter an email address for Email testing.",
      );
      return;
    }
    if (channel === "ALL" && !phone && !email) {
      setBanner(
        "test-notify-banner",
        "error",
        "Enter a phone number and/or email address.",
      );
      return;
    }

    const { simulatorEnabled } = getApiConfig();
    if (simulatorEnabled) {
      setBanner(
        "test-notify-banner",
        "info",
        `<strong>Demo Simulator:</strong> Would test ${escapeHtml(channel)} notification. Turn Demo Simulator OFF to call /api/alerts/test-notification.`,
      );
      return;
    }

    const btn = byId("btn-send-test-notify");
    const originalText = btn ? btn.textContent : "Send Test Notification";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Sending test...";
    }

    try {
      const payload = { channel };
      if (phone) payload.phone = phone;
      if (email) payload.email = email;
      if (message) payload.message = message;

      const data = await postWithJwt("/alerts/test-notification", payload);
      const parts = [];
      if (data.result?.sms) {
        parts.push(
          `SMS: ${escapeHtml(data.result.sms.status)} (${escapeHtml(data.result.sms.provider)})`,
        );
      }
      if (data.result?.email) {
        parts.push(
          `Email: ${escapeHtml(data.result.email.status)} (${escapeHtml(data.result.email.provider)})`,
        );
      }

      setBanner(
        "test-notify-banner",
        "success",
        `Test finished.<div class="alert-delivery-line">${parts.join(" · ") || "OK"}</div>`,
      );
      notify("Test notification request completed.", "success");
    } catch (err) {
      showAuthError("test-notify-banner", err);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = originalText;
      }
    }
  }

  function init() {
    renderModeBadge();

    byId("btn-broadcast-alert")?.addEventListener(
      "click",
      handleBroadcastAlert,
    );
    byId("btn-clear-alert")?.addEventListener("click", clearAlertForm);
    byId("btn-send-test-notify")?.addEventListener(
      "click",
      handleTestNotification,
    );

    document
      .querySelectorAll(
        '[data-drawer="dispatch"], [data-tab="dispatch"], #btn-save-api-cfg, #btn-reset-api-cfg, #mode-pill',
      )
      .forEach((el) => {
        el.addEventListener("click", () => setTimeout(renderModeBadge, 50));
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);
