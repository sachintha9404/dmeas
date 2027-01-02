/**
 * DMEAS — Registration Modal Controller (frontend/js/register.js)
 */
(function (root) {
  "use strict";

  const EYE_CLOSED_SVG =
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>' +
    '<line x1="1" y1="1" x2="23" y2="23"></line>' +
    "</svg>";

  const EYE_OPEN_SVG =
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>' +
    '<circle cx="12" cy="12" r="3"></circle>' +
    "</svg>";

  const PUBLIC_ROLE = "CIVILIAN";
  const ROLE_HINTS = {
    CIVILIAN:
      "Public accounts can report incidents, check live weather, and view nearby 15 km alerts. Department officers are registered by the system Admin.",
  };

  let redirectTimer = null;
  let pendingSessionReload = false;

  const byId = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function clearPendingRedirect() {
    if (redirectTimer) {
      clearTimeout(redirectTimer);
      redirectTimer = null;
    }
  }

  function setPasswordVisible(inputEl, btnEl, visible) {
    if (!inputEl || !btnEl) return;
    inputEl.type = visible ? "text" : "password";
    btnEl.innerHTML = visible ? EYE_OPEN_SVG : EYE_CLOSED_SVG;
    btnEl.setAttribute("aria-pressed", String(visible));
    const label = visible ? "Hide password" : "Show password";
    btnEl.setAttribute("aria-label", label);
    btnEl.title = label;
  }

  function resetRegPasswordVisibility() {
    setPasswordVisible(
      byId("reg-password"),
      byId("btn-toggle-reg-password"),
      false,
    );
    setPasswordVisible(
      byId("reg-confirm-password"),
      byId("btn-toggle-reg-confirm"),
      false,
    );
  }

  function bindPasswordToggle(inputId, btnId) {
    const inputEl = byId(inputId);
    const btnEl = byId(btnId);
    if (!inputEl || !btnEl) return;

    setPasswordVisible(inputEl, btnEl, false);
    btnEl.addEventListener("click", () => {
      setPasswordVisible(inputEl, btnEl, inputEl.type === "password");
      inputEl.focus();
    });
  }

  function setBanner(kind, messageHtml) {
    const banner = byId("reg-status-banner");
    if (!banner) return;
    if (!messageHtml) {
      banner.className = "reg-banner hidden";
      banner.innerHTML = "";
      return;
    }
    banner.className = `reg-banner ${kind}`;
    banner.innerHTML = messageHtml;
  }

  function setFieldError(inputId, errId, message) {
    const inputEl = byId(inputId);
    const errEl = byId(errId);
    if (inputEl) inputEl.classList.toggle("is-invalid", Boolean(message));
    if (errEl) errEl.textContent = message || "";
  }

  function clearAllErrors() {
    setFieldError("reg-full-name", "err-full-name", "");
    setFieldError("reg-email", "err-email", "");
    setFieldError("reg-phone", "err-phone", "");
    setFieldError("reg-password", "err-password", "");
    setFieldError("reg-confirm-password", "err-confirm-password", "");
    setBanner("", "");
  }

  function evaluateStrength(password) {
    if (!password) return { width: "0%", cls: "", label: "" };
    let score = 0;
    if (password.length >= 6) score += 1;
    if (password.length >= 10) score += 1;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
    if (/\d/.test(password)) score += 1;
    if (/[^A-Za-z0-9]/.test(password)) score += 1;

    if (score <= 2) return { width: "33%", cls: "weak", label: "Weak" };
    if (score <= 3) return { width: "66%", cls: "fair", label: "Fair" };
    return { width: "100%", cls: "strong", label: "Strong" };
  }

  function updateStrengthUI() {
    const fill = byId("pw-strength-fill");
    const label = byId("pw-strength-label");
    const pw = byId("reg-password")?.value || "";
    const result = evaluateStrength(pw);

    if (fill) {
      fill.style.width = result.width;
      fill.className = `pw-strength-fill ${result.cls}`.trim();
    }
    if (label) {
      label.textContent = result.label;
    }
  }

  function lockRoleSelection() {
    const roleSelect = byId("reg-role");
    if (roleSelect && roleSelect.value !== PUBLIC_ROLE) {
      roleSelect.value = PUBLIC_ROLE;
    }
    const hint = byId("reg-role-hint");
    if (hint) hint.textContent = ROLE_HINTS.CIVILIAN;
  }

  function renderModeBadge() {
    const badge = byId("reg-mode-badge");
    const text = byId("reg-mode-text");
    if (!badge || !text) return;

    const cfg = root.EarlyAlertApp?.SETTINGS?.read?.();
    if (!cfg) {
      text.textContent = "Config missing";
      return;
    }
    if (cfg.simulatorEnabled) {
      badge.classList.add("is-sim");
      text.textContent = "Demo Simulator";
    } else {
      badge.classList.remove("is-sim");
      text.textContent = "Live API";
    }
  }

  function resetSubmitButton() {
    const submitBtn = byId("btn-reg-submit");
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Create Account";
    }
  }

  function clearForm() {
    clearPendingRedirect();
    pendingSessionReload = false;
    byId("register-form")?.reset();
    clearAllErrors();
    lockRoleSelection();
    updateStrengthUI();
    resetRegPasswordVisibility();
    resetSubmitButton();
  }

  function openRegisterModal() {
    clearPendingRedirect();
    pendingSessionReload = false;
    const closeSettingsBtn = byId("btn-close-settings");
    if (closeSettingsBtn) {
      closeSettingsBtn.click();
    } else {
      byId("settings-modal")?.classList.remove("open");
    }

    renderModeBadge();
    lockRoleSelection();
    updateStrengthUI();
    clearAllErrors();
    resetRegPasswordVisibility();
    resetSubmitButton();

    const modal = byId("register-modal");
    if (modal) {
      modal.classList.add("open");
      byId("reg-full-name")?.focus();
    }
  }

  function closeRegisterModal() {
    clearPendingRedirect();
    byId("register-modal")?.classList.remove("open");
    resetRegPasswordVisibility();
    setBanner("", "");
    resetSubmitButton();

    if (pendingSessionReload) {
      pendingSessionReload = false;
      root.EarlyAlertApp?.ROLE_UI?.apply?.();
      window.location.reload();
    }
  }

  function openLoginModal(prefillEmail = "") {
    // Switching explicitly to Login skips auto-reload so the modal stays open
    pendingSessionReload = false;
    clearPendingRedirect();
    byId("register-modal")?.classList.remove("open");
    resetRegPasswordVisibility();
    setBanner("", "");
    resetSubmitButton();
    root.EarlyAlertApp?.ROLE_UI?.apply?.();

    const settingsModal = byId("settings-modal");
    if (!settingsModal) return;

    const authTab = settingsModal.querySelector('[data-modal-tab="auth"]');
    if (authTab) authTab.click();
    settingsModal.classList.add("open");

    const emailEl = byId("auth-email");
    const passEl = byId("auth-password");
    if (prefillEmail && emailEl) {
      emailEl.value = prefillEmail;
    }
    if (passEl) {
      passEl.value = "";
      passEl.focus();
    } else {
      emailEl?.focus();
    }
  }

  function isValidPhone(value) {
    if (!value) return true;
    if (!/^\+?[\d\s()-]+$/.test(value)) return false;
    const digits = value.replace(/\D/g, "");
    return digits.length >= 7 && digits.length <= 15;
  }

  function validateForm() {
    clearAllErrors();
    const full_name = (byId("reg-full-name")?.value || "").trim();
    const email = (byId("reg-email")?.value || "").trim();
    const phone_number = (byId("reg-phone")?.value || "").trim();
    const role = PUBLIC_ROLE;
    const password = byId("reg-password")?.value || "";
    const confirmPassword = byId("reg-confirm-password")?.value || "";

    let valid = true;

    if (full_name.length < 2) {
      setFieldError("reg-full-name", "err-full-name", "Enter your full name.");
      valid = false;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFieldError("reg-email", "err-email", "Enter a valid email address.");
      valid = false;
    }

    if (!isValidPhone(phone_number)) {
      setFieldError(
        "reg-phone",
        "err-phone",
        "Enter a valid phone number (7–15 digits).",
      );
      valid = false;
    }

    if (password.length < 6) {
      setFieldError(
        "reg-password",
        "err-password",
        "Password must be at least 6 characters.",
      );
      valid = false;
    }

    if (confirmPassword !== password) {
      setFieldError(
        "reg-confirm-password",
        "err-confirm-password",
        "Passwords do not match.",
      );
      valid = false;
    }

    return valid ? { full_name, email, phone_number, role, password } : null;
  }

  async function handleSubmit(evt) {
    evt.preventDefault();
    clearPendingRedirect();

    const payload = validateForm();
    if (!payload) {
      setBanner(
        "error",
        "Please fix the highlighted fields before submitting.",
      );
      return;
    }

    if (!root.EarlyAlertApp?.SERVICE?.signUp) {
      setBanner("error", "API module (js/api.js) is not loaded.");
      return;
    }

    const submitBtn = byId("btn-reg-submit");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Creating account...";
    }

    try {
      const result = await root.EarlyAlertApp.SERVICE.signUp(payload);

      if (result && !result.needsLogin) {
        pendingSessionReload = true;
        root.EarlyAlertApp?.ROLE_UI?.apply?.();

        setBanner(
          "success",
          `Account created for <strong>${escapeHtml(result.session.full_name)}</strong> (${escapeHtml(result.session.role)}). Refreshing console...` +
            '<button type="button" class="reg-inline-action" id="btn-reg-reload-now">Refresh now</button>',
        );
        byId("btn-reg-reload-now")?.addEventListener("click", () => {
          pendingSessionReload = false;
          window.location.reload();
        });
        root.EarlyAlertApp?.CONTROLLER?.notify?.(
          `Registered and signed in as ${result.session.full_name}.`,
          "success",
        );
        redirectTimer = setTimeout(() => {
          pendingSessionReload = false;
          window.location.reload();
        }, 1200);
      } else {
        setBanner(
          "success",
          `Account created for <strong>${escapeHtml(payload.email)}</strong>. Switching to Login...` +
            '<button type="button" class="reg-inline-action" id="btn-reg-login-now">Go to Login</button>',
        );
        byId("btn-reg-login-now")?.addEventListener("click", () => {
          openLoginModal(payload.email);
        });
        root.EarlyAlertApp?.CONTROLLER?.notify?.(
          "Account created. Sign in with your new password.",
          "success",
        );
        redirectTimer = setTimeout(() => {
          openLoginModal(payload.email);
        }, 1200);
      }
    } catch (err) {
      setBanner(
        "error",
        `Registration failed: ${escapeHtml(err.message || "Unexpected server error")}`,
      );
      resetSubmitButton();
    }
  }

  function init() {
    renderModeBadge();
    lockRoleSelection();
    updateStrengthUI();

    bindPasswordToggle("reg-password", "btn-toggle-reg-password");
    bindPasswordToggle("reg-confirm-password", "btn-toggle-reg-confirm");

    byId("btn-open-register")?.addEventListener("click", openRegisterModal);
    byId("btn-close-register")?.addEventListener("click", closeRegisterModal);
    byId("btn-reg-back-login")?.addEventListener("click", () =>
      openLoginModal(),
    );
    byId("btn-reg-signin-link")?.addEventListener("click", () =>
      openLoginModal(),
    );
    byId("btn-reg-clear")?.addEventListener("click", clearForm);
    byId("register-form")?.addEventListener("submit", handleSubmit);

    // Click backdrop to close
    byId("register-modal")?.addEventListener("click", (evt) => {
      if (evt.target.id === "register-modal") {
        closeRegisterModal();
      }
    });

    // Escape key to close
    document.addEventListener("keydown", (evt) => {
      if (
        evt.key === "Escape" &&
        byId("register-modal")?.classList.contains("open")
      ) {
        closeRegisterModal();
      }
    });

    // Live field validation, locked role, & strength meter
    byId("reg-role")?.addEventListener("change", lockRoleSelection);
    byId("reg-full-name")?.addEventListener("input", () =>
      setFieldError("reg-full-name", "err-full-name", ""),
    );
    byId("reg-email")?.addEventListener("input", () =>
      setFieldError("reg-email", "err-email", ""),
    );
    byId("reg-phone")?.addEventListener("input", () =>
      setFieldError("reg-phone", "err-phone", ""),
    );
    byId("reg-password")?.addEventListener("input", () => {
      setFieldError("reg-password", "err-password", "");
      updateStrengthUI();
      const confirmVal = byId("reg-confirm-password")?.value || "";
      if (confirmVal) {
        setFieldError(
          "reg-confirm-password",
          "err-confirm-password",
          confirmVal === (byId("reg-password")?.value || "")
            ? ""
            : "Passwords do not match.",
        );
      }
    });
    byId("reg-confirm-password")?.addEventListener("input", () => {
      const pwVal = byId("reg-password")?.value || "";
      const confirmVal = byId("reg-confirm-password")?.value || "";
      setFieldError(
        "reg-confirm-password",
        "err-confirm-password",
        !confirmVal || confirmVal === pwVal ? "" : "Passwords do not match.",
      );
    });
  }

  root.EarlyAlertApp = root.EarlyAlertApp || {};
  root.EarlyAlertApp.REGISTER = {
    open: openRegisterModal,
    close: closeRegisterModal,
    openLogin: openLoginModal,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);
