/**
 * DMEAS — Broadcast Alert & Test Notification Controller (frontend/js/alerts.js)
 */
(function (root) {
  "use strict";

  const VALID_ALERT_CHANNELS = ["ALL", "SMS", "EMAIL", "IN_APP"];
  const VALID_TEST_CHANNELS = ["ALL", "SMS", "EMAIL"];

  const byId = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isSimMode() {
    return Boolean(root.EarlyAlertApp?.SETTINGS?.read?.()?.simulatorEnabled);
  }

  function getUser() {
    const svc = root.EarlyAlertApp?.SERVICE;
    if (!svc || typeof svc.currentOperator !== "function") return null;
    if (typeof svc.hasValidToken === "function" && !svc.hasValidToken()) {
      return null;
    }
    const u = svc.currentOperator();
    return u && !u.signedOut ? u : null;
  }

  function getRole() {
    const u = getUser();
    return u && u.role ? String(u.role).toUpperCase() : "GUEST";
  }

  function isValidPhone(value) {
    if (!value) return false;
    if (!/^\+?[\d\s()-]+$/.test(value)) return false;
    const digits = value.replace(/\D/g, "");
    return digits.length >= 7 && digits.length <= 15;
  }

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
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
    const passEl = byId("auth-password");
    if (emailEl && !emailEl.value.trim()) {
      emailEl.focus();
    } else {
      passEl?.focus();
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

    if (isSimMode()) {
      badge.classList.add("is-sim");
      text.textContent = "Demo Simulator";
    } else {
      badge.classList.remove("is-sim");
      text.textContent = "Live API";
    }
  }

  function showAuthError(bannerId, err) {
    const msg = String(err?.message || "Server error");
    const status = Number(err?.status || 0);
    if (err?.code === "NO_TOKEN" || status === 401 || /\b401\b/.test(msg)) {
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
    if (status === 403 || /\b403\b|forbidden|access denied/i.test(msg)) {
      setBanner(
        bannerId,
        "error",
        "Access denied: only authorized OFFICER or ADMIN accounts can send alerts.",
      );
      return;
    }
    setBanner(bannerId, "error", `Request failed: ${escapeHtml(msg)}`);
  }

  function restoreBroadcastButtonState(btn, originalText) {
    if (!btn) return;
    btn.textContent = originalText;
    // Defer re-enablement to ROLE_UI so ownership/role locks are never overwritten
    if (
      typeof root.EarlyAlertApp?.ROLE_UI?.syncDispatchOwnership === "function"
    ) {
      root.EarlyAlertApp.ROLE_UI.syncDispatchOwnership(
        byId("disp-disaster-id")?.value,
      );
    } else {
      const role = getRole();
      btn.disabled = role !== "OFFICER" && role !== "ADMIN";
    }
  }

  async function handleBroadcastAlert() {
    setBanner("alert-status-banner", "", "");

    const role = getRole();
    if (!getUser() || (role !== "OFFICER" && role !== "ADMIN")) {
      showAuthError("alert-status-banner", { code: "NO_TOKEN" });
      return;
    }

    const disasterId = Number(byId("disp-disaster-id")?.value);
    const alertMessage = (byId("alert-message")?.value || "").trim();
    const safetyInstructions = (byId("alert-safety")?.value || "").trim();
    const rawRadius = Number(byId("alert-radius")?.value);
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
    if (!Number.isFinite(rawRadius) || rawRadius < 1 || rawRadius > 500) {
      setBanner(
        "alert-status-banner",
        "error",
        "Enter a valid alert radius between 1 and 500 km.",
      );
      byId("alert-radius")?.focus();
      return;
    }
    if (!VALID_ALERT_CHANNELS.includes(channel)) {
      setBanner(
        "alert-status-banner",
        "error",
        "Select a valid alert channel (ALL, SMS, EMAIL, or IN_APP).",
      );
      return;
    }

    const svc = root.EarlyAlertApp?.SERVICE;
    if (!svc?.broadcastAlert) {
      setBanner(
        "alert-status-banner",
        "error",
        "API module (js/api.js) is missing broadcastAlert().",
      );
      return;
    }

    const btn = byId("btn-broadcast-alert");
    const originalText = btn ? btn.textContent : "Broadcast Alert";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Broadcasting...";
    }

    try {
      const data = await svc.broadcastAlert({
        disaster_id: disasterId,
        alert_message: alertMessage,
        safety_instructions: safetyInstructions || null,
        channel,
        radius_km: rawRadius,
      });

      if (data.simulated) {
        setBanner(
          "alert-status-banner",
          "info",
          `<strong>Demo Simulator:</strong> Simulated ${escapeHtml(channel)} alert for Disaster #${escapeHtml(disasterId)} (${escapeHtml(rawRadius)} km). Turn Demo Simulator OFF to save in MySQL and trigger real backend notifications.`,
        );
        notify(
          `Simulated ${channel} alert for Disaster #${disasterId}.`,
          "info",
        );
        return;
      }

      let deliveryHtml = "";
      if (data.delivery) {
        const d = data.delivery;
        const modeTag = d.dry_run ? "DRY_RUN" : "LIVE";
        deliveryHtml =
          `<div class="alert-delivery-line">` +
          `[${escapeHtml(modeTag)}] SMS: ${escapeHtml(d.sms?.sent ?? 0)}/${escapeHtml(d.sms?.attempted ?? 0)} sent (${escapeHtml(d.sms?.failed ?? 0)} failed) · ` +
          `Email: ${escapeHtml(d.email?.sent ?? 0)}/${escapeHtml(d.email?.attempted ?? 0)} sent (${escapeHtml(d.email?.failed ?? 0)} failed)` +
          `</div>`;
      } else if (channel === "IN_APP") {
        deliveryHtml =
          '<div class="alert-delivery-line">Saved as IN_APP only (no SMS/Email queued).</div>';
      }

      setBanner(
        "alert-status-banner",
        "success",
        `Alert <strong>#${escapeHtml(data.alert_id)}</strong> created (${escapeHtml(data.channel || channel)}, ${escapeHtml(data.radius_km || rawRadius)} km).${deliveryHtml}`,
      );
      notify(`Alert #${data.alert_id} broadcast (${channel}).`, "success");
    } catch (err) {
      showAuthError("alert-status-banner", err);
    } finally {
      restoreBroadcastButtonState(btn, originalText);
    }
  }

  function clearAlertForm() {
    if (byId("alert-message")) byId("alert-message").value = "";
    if (byId("alert-safety")) byId("alert-safety").value = "";
    if (byId("alert-radius")) byId("alert-radius").value = "15";
    if (byId("alert-channel")) byId("alert-channel").value = "ALL";
    setBanner("alert-status-banner", "", "");
  }

  function clearTestNotifyForm() {
    if (byId("test-notify-phone")) byId("test-notify-phone").value = "";
    if (byId("test-notify-email")) byId("test-notify-email").value = "";
    if (byId("test-notify-message")) byId("test-notify-message").value = "";
    setBanner("test-notify-banner", "", "");
  }

  function clearAll() {
    clearAlertForm();
    clearTestNotifyForm();
    renderModeBadge();
  }

  async function handleTestNotification() {
    setBanner("test-notify-banner", "", "");

    const role = getRole();
    if (!getUser() || role !== "ADMIN") {
      showAuthError("test-notify-banner", { status: getUser() ? 403 : 401 });
      return;
    }

    const channel = String(
      byId("test-notify-channel")?.value || "ALL",
    ).toUpperCase();
    const phone = (byId("test-notify-phone")?.value || "").trim();
    const email = (byId("test-notify-email")?.value || "").trim();
    const message = (byId("test-notify-message")?.value || "").trim();

    if (!VALID_TEST_CHANNELS.includes(channel)) {
      setBanner(
        "test-notify-banner",
        "error",
        "Select a valid test channel (ALL, SMS, or EMAIL).",
      );
      return;
    }
    if (channel === "SMS" && !isValidPhone(phone)) {
      setBanner(
        "test-notify-banner",
        "error",
        "Enter a valid phone number (7–15 digits) for SMS testing.",
      );
      return;
    }
    if (channel === "EMAIL" && !isValidEmail(email)) {
      setBanner(
        "test-notify-banner",
        "error",
        "Enter a valid email address for Email testing.",
      );
      return;
    }
    if (channel === "ALL") {
      if (!phone && !email) {
        setBanner(
          "test-notify-banner",
          "error",
          "Enter a phone number and/or email address.",
        );
        return;
      }
      if (phone && !isValidPhone(phone)) {
        setBanner(
          "test-notify-banner",
          "error",
          "Enter a valid phone number (7–15 digits).",
        );
        return;
      }
      if (email && !isValidEmail(email)) {
        setBanner(
          "test-notify-banner",
          "error",
          "Enter a valid email address.",
        );
        return;
      }
    }

    const svc = root.EarlyAlertApp?.SERVICE;
    if (!svc?.sendTestNotification) {
      setBanner(
        "test-notify-banner",
        "error",
        "API module (js/api.js) is missing sendTestNotification().",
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
      const data = await svc.sendTestNotification({
        channel,
        phone,
        email,
        message,
      });

      if (data.simulated) {
        setBanner(
          "test-notify-banner",
          "info",
          `<strong>Demo Simulator:</strong> Would test ${escapeHtml(channel)} notification. Turn Demo Simulator OFF to call /api/alerts/test-notification.`,
        );
        return;
      }

      const parts = [];
      if (data.result?.sms) {
        parts.push(
          `SMS: ${escapeHtml(data.result.sms.status || "UNKNOWN")} (${escapeHtml(data.result.sms.provider || "—")})`,
        );
      }
      if (data.result?.email) {
        parts.push(
          `Email: ${escapeHtml(data.result.email.status || "UNKNOWN")} (${escapeHtml(data.result.email.provider || "—")})`,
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

    // Keep Live API / Demo Simulator badge synced when drawer opens or settings change
    document
      .querySelectorAll(
        '[data-drawer="dispatch"], [data-tab="dispatch"], #btn-save-api-cfg, #btn-reset-api-cfg, #mode-pill',
      )
      .forEach((el) => {
        el.addEventListener("click", () => setTimeout(renderModeBadge, 50));
      });
  }

  root.EarlyAlertApp = root.EarlyAlertApp || {};
  root.EarlyAlertApp.ALERTS = {
    renderModeBadge,
    clearAlertForm,
    clearTestNotifyForm,
    clearAll,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);
