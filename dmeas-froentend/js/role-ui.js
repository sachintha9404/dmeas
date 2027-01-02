(function (root) {
  "use strict";

  const byId = (id) => document.getElementById(id);

  let loadedKey = null;
  let inFlightKey = null;

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function parsePositiveInt(val) {
    const n = Number(val);
    return Number.isInteger(n) && n > 0 ? n : null;
  }

  function notify(msg, kind = "info") {
    if (typeof root.EarlyAlertApp?.CONTROLLER?.notify === "function") {
      root.EarlyAlertApp.CONTROLLER.notify(msg, kind);
    } else {
      alert(msg);
    }
  }

  function getUser() {
    const svc = root.EarlyAlertApp && root.EarlyAlertApp.SERVICE;
    if (!svc || typeof svc.currentOperator !== "function") return null;
    if (typeof svc.hasValidToken === "function" && !svc.hasValidToken()) {
      return null;
    }
    const u = svc.currentOperator();
    if (!u || u.signedOut) return null;
    return u;
  }

  function getRole() {
    const u = getUser();
    return u && u.role ? String(u.role).toUpperCase() : "GUEST";
  }

  function getSessionKey() {
    const u = getUser();
    const role = getRole();
    if (!u) return "GUEST";
    return `${role}:${u.user_id ?? ""}:${u.email ?? ""}`;
  }

  function isStaff(role = getRole()) {
    return role === "OFFICER" || role === "RESPONDER" || role === "ADMIN";
  }

  function isAllowed(allowedCsv, role = getRole()) {
    const list = String(allowedCsv || "")
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    return list.includes(role);
  }

  function extractList(raw, keys) {
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === "object") {
      for (const key of keys) {
        if (Array.isArray(raw[key])) return raw[key];
      }
    }
    return [];
  }

  function setAdminBanner(kind, text) {
    const el = byId("admin-status-banner");
    if (!el) return;
    if (!text) {
      el.className = "alert-banner hidden";
      el.textContent = "";
      return;
    }
    el.className = `alert-banner ${kind === "error" ? "error" : "success"}`;
    el.textContent = text;
    el.classList.remove("hidden");
  }

  function clearAdminDom() {
    const agList = byId("admin-agencies-list");
    if (agList) agList.innerHTML = "";
    const offList = byId("admin-officers-list");
    if (offList) offList.innerHTML = "";
    const adminAgSel = byId("admin-officer-agency");
    if (adminAgSel) {
      adminAgSel.innerHTML = '<option value="">Select Department...</option>';
    }
    const reassignSel = byId("reassign-officer-select");
    if (reassignSel) {
      reassignSel.innerHTML =
        '<option value="">Select officer to reassign...</option>';
    }
    setAdminBanner("", "");
  }

  function clearStaffDom() {
    root.EarlyAlertApp?.ALERTS?.clearAll?.();

    const dispSel = byId("disp-agency");
    if (dispSel) dispSel.innerHTML = "";
    const textEl = byId("disp-assigned-text");
    if (textEl) textEl.textContent = "Sign in as staff to view assignment";
    const noteEl = byId("disp-readonly-note");
    if (noteEl) {
      noteEl.textContent = "";
      noteEl.classList.add("role-hidden");
    }
    ["btn-dispatch-agency", "btn-update-status", "btn-broadcast-alert"].forEach(
      (btnId) => {
        const btn = byId(btnId);
        if (btn) btn.disabled = true;
      },
    );
  }

  async function refreshIncidentsCache() {
    const svc = root.EarlyAlertApp && root.EarlyAlertApp.SERVICE;
    if (!svc || typeof svc.fetchDisasters !== "function") return [];
    const list = await svc.fetchDisasters();
    root.EarlyAlertApp._incidents = list;
    return list;
  }

  function apply() {
    const role = getRole();

    document.querySelectorAll("[data-roles]").forEach((el) => {
      el.classList.toggle("role-hidden", !isAllowed(el.dataset.roles, role));
    });

    if (role !== "ADMIN") {
      clearAdminDom();
      const apiPane = byId("modal-pane-api");
      const authPane = byId("modal-pane-auth");
      if (apiPane && apiPane.style.display !== "none") {
        apiPane.style.display = "none";
        if (authPane) authPane.style.display = "block";
      }
      document.querySelectorAll(".modal-tab").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.modalTab === "auth");
      });
    }

    // If a signed-out user or civilian is still on a restricted tab, push back to Report
    const activeTabBtn = document.querySelector(".drawer-tab.active");
    if (activeTabBtn && activeTabBtn.classList.contains("role-hidden")) {
      const reportTab = document.querySelector(
        '.drawer-tab[data-tab="report"]',
      );
      if (reportTab) reportTab.click();
    }

    if (!isStaff(role)) {
      loadedKey = null;
      inFlightKey = null;
      clearStaffDom();
      return;
    }

    // Refresh agency/officer dropdowns once per distinct signed-in user session
    loadAgenciesAndOfficers(false);

    const currentDispId = byId("disp-disaster-id")?.value;
    syncDispatchOwnership(currentDispId);
  }

  async function loadAgenciesAndOfficers(force = false) {
    const svc = root.EarlyAlertApp && root.EarlyAlertApp.SERVICE;
    if (!svc) return;
    const role = getRole();
    if (!isStaff(role)) return;

    const sessionKey = getSessionKey();
    if (!force && (loadedKey === sessionKey || inFlightKey === sessionKey)) {
      return;
    }
    inFlightKey = sessionKey;
    let succeeded = true;

    try {
      const rawAgencies = await svc.fetchAgencies();
      // Abort DOM update if the user signed out/switched while awaiting
      if (getSessionKey() !== sessionKey) return;

      const agencies = extractList(rawAgencies, ["agencies", "data"]);
      const dispSel = byId("disp-agency");
      if (dispSel && agencies.length) {
        const prev = dispSel.value;
        dispSel.innerHTML = agencies
          .map(
            (a) =>
              `<option value="${esc(a.agency_id)}">${esc(a.agency_name)} (${esc(a.agency_type)} · ${esc(a.district)})</option>`,
          )
          .join("");
        if (prev && Array.from(dispSel.options).some((o) => o.value === prev)) {
          dispSel.value = prev;
        }
      }

      if (role === "ADMIN") {
        const adminAgSel = byId("admin-officer-agency");
        if (adminAgSel) {
          adminAgSel.innerHTML =
            '<option value="">Select Department...</option>' +
            agencies
              .map(
                (a) =>
                  `<option value="${esc(a.agency_id)}">${esc(a.agency_name)} (${esc(a.agency_type)} · ${esc(a.district)})</option>`,
              )
              .join("");
        }

        const agList = byId("admin-agencies-list");
        if (agList) {
          agList.innerHTML = agencies.length
            ? agencies
                .map(
                  (a) => `
                  <div class="admin-list-item">
                    <div><strong>${esc(a.agency_name)}</strong><small>${esc(a.agency_type)} · ${esc(a.district)} · Hotline ${esc(a.contact_hotline)}</small></div>
                    <span class="sev-badge ${Number(a.officer_count) > 0 ? "sev-LOW" : "sev-HIGH"}">${esc(a.officer_count ?? 0)} officer(s)</span>
                  </div>`,
                )
                .join("")
            : '<div class="empty-state" style="padding:10px;">No departments found.</div>';
        }
      }
    } catch (err) {
      succeeded = false;
      console.warn("[RoleUI] Could not load agencies:", err.message);
      if (role === "ADMIN") {
        const agList = byId("admin-agencies-list");
        if (agList) {
          agList.innerHTML = `<div class="empty-state" style="padding:10px;">Failed to load departments: ${esc(err.message)}</div>`;
        }
      }
    }

    if (role === "ADMIN" && getSessionKey() === sessionKey) {
      try {
        const rawOfficers = await svc.fetchOfficers();
        if (getSessionKey() !== sessionKey) return;

        const officers = extractList(rawOfficers, ["officers", "data"]);
        const reassignSel = byId("reassign-officer-select");
        if (reassignSel) {
          reassignSel.innerHTML =
            '<option value="">Select officer to reassign...</option>' +
            officers
              .map(
                (o) =>
                  `<option value="${esc(o.user_id)}">${esc(o.full_name)} — ${esc(o.agency_name || "Unassigned")} (${esc(o.active_cases ?? 0)} active)</option>`,
              )
              .join("");
        }

        const offList = byId("admin-officers-list");
        if (offList) {
          offList.innerHTML = officers.length
            ? officers
                .map(
                  (o) => `
                  <div class="admin-list-item">
                    <div><strong>${esc(o.full_name)}</strong><small>${esc(o.email)} · ${esc(o.agency_name || "No Dept")} (${esc(o.agency_type || "—")})</small></div>
                    <span style="font-family:var(--type-code);font-size:11px;">${esc(o.active_cases ?? 0)} active</span>
                  </div>`,
                )
                .join("")
            : '<div class="empty-state" style="padding:10px;">No officers registered yet.</div>';
        }
      } catch (err) {
        succeeded = false;
        console.warn("[RoleUI] Could not load officers:", err.message);
        const offList = byId("admin-officers-list");
        if (offList) {
          offList.innerHTML = `<div class="empty-state" style="padding:10px;">Failed to load officers: ${esc(err.message)}</div>`;
        }
      }
    }

    if (inFlightKey === sessionKey) inFlightKey = null;
    if (getSessionKey() === sessionKey) {
      loadedKey = succeeded ? sessionKey : null;
    }
  }

  function syncDispatchOwnership(disasterId) {
    const id = parsePositiveInt(disasterId);
    const list = root.EarlyAlertApp._incidents || [];
    const row = id ? list.find((d) => Number(d.id) === id) : null;
    const textEl = byId("disp-assigned-text");
    const noteEl = byId("disp-readonly-note");
    const actionIds = [
      "btn-dispatch-agency",
      "btn-update-status",
      "btn-broadcast-alert",
    ];
    const role = getRole();

    if (!row) {
      if (textEl) {
        textEl.textContent = id
          ? `Incident #${id} not found`
          : "Select an incident";
      }
      actionIds.forEach((btnId) => {
        const btn = byId(btnId);
        if (btn) btn.disabled = true;
      });
      if (noteEl) {
        if (isStaff(role)) {
          noteEl.textContent =
            "Select a valid incident to manage dispatch, status, or alerts.";
          noteEl.classList.remove("role-hidden");
        } else {
          noteEl.textContent = "";
          noteEl.classList.add("role-hidden");
        }
      }
      return;
    }

    if (textEl) {
      textEl.textContent = row.assigned_officer_name
        ? `${row.assigned_officer_name}${row.assigned_agency_name ? " · " + row.assigned_agency_name : ""}`
        : "Unassigned — Pending Officer";
    }

    const user = getUser();
    const userId = user ? parsePositiveInt(user.user_id) : null;
    const assignedId = parsePositiveInt(row.assigned_officer_id);
    const canManage =
      role === "ADMIN" ||
      (role === "OFFICER" &&
        Boolean(userId && assignedId && userId === assignedId));

    actionIds.forEach((btnId) => {
      const btn = byId(btnId);
      if (btn) btn.disabled = !canManage;
    });

    if (noteEl) {
      if (isStaff(role) && !canManage) {
        if (role === "RESPONDER") {
          noteEl.textContent =
            "Read-only: field responders cannot modify assignments, status, or alerts.";
        } else {
          noteEl.textContent = row.assigned_officer_name
            ? `Read-only: assigned to ${row.assigned_officer_name}. Only that officer or Admin can modify.`
            : "Read-only: waiting for Admin officer assignment.";
        }
        noteEl.classList.remove("role-hidden");
      } else {
        noteEl.textContent = "";
        noteEl.classList.add("role-hidden");
      }
    }
  }

  function bindEvents() {
    // Capture-phase guard blocks restricted interactive triggers directly
    document.addEventListener(
      "click",
      (evt) => {
        const target = evt.target.closest(
          "button[data-roles], a[data-roles], [data-drawer][data-roles], .drawer-tab[data-roles], .modal-tab[data-roles]",
        );
        if (!target) return;
        if (!isAllowed(target.dataset.roles)) {
          evt.preventDefault();
          evt.stopPropagation();
        }
      },
      true,
    );

    byId("disp-incident-picker")?.addEventListener("change", (evt) => {
      syncDispatchOwnership(evt.target.value);
    });
    byId("disp-disaster-id")?.addEventListener("change", (evt) => {
      syncDispatchOwnership(evt.target.value);
    });
    byId("disp-disaster-id")?.addEventListener("input", (evt) => {
      syncDispatchOwnership(evt.target.value);
    });

    byId("btn-admin-refresh")?.addEventListener("click", async () => {
      const btn = byId("btn-admin-refresh");
      if (btn) btn.disabled = true;
      try {
        await loadAgenciesAndOfficers(true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    byId("admin-officer-form")?.addEventListener("submit", async (evt) => {
      evt.preventDefault();
      const submitBtn = byId("btn-admin-create-officer");
      const full_name = (byId("off-full-name")?.value || "").trim();
      const email = (byId("off-email")?.value || "").trim();
      const phone_number = (byId("off-phone")?.value || "").trim();
      const password = byId("off-password")?.value || "";
      const district = (byId("off-district")?.value || "").trim();
      const agencySelect = byId("admin-officer-agency");
      const agency_id = parsePositiveInt(agencySelect?.value);

      if (!full_name || !email || !phone_number) {
        setAdminBanner(
          "error",
          "Full name, email, and phone number are required.",
        );
        return;
      }
      if (password.length < 8) {
        setAdminBanner(
          "error",
          "Temporary password must be at least 8 characters.",
        );
        return;
      }
      if (!agency_id) {
        setAdminBanner("error", "Please select a valid department.");
        return;
      }

      const selectedAgencyLabel =
        agencySelect?.options[agencySelect.selectedIndex]?.textContent || "";

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Registering...";
      }

      try {
        const res = await root.EarlyAlertApp.SERVICE.createOfficer({
          full_name,
          email,
          phone_number,
          password,
          district: district || undefined,
          agency_id,
        });
        const created = res && (res.officer || res.user || res.data || res);
        const createdName = created?.full_name || full_name;
        const createdAgency =
          created?.agency_name || selectedAgencyLabel || `Agency #${agency_id}`;

        setAdminBanner("success", `Created ${createdName} (${createdAgency}).`);
        byId("admin-officer-form")?.reset();
        await loadAgenciesAndOfficers(true);
      } catch (err) {
        setAdminBanner("error", err.message);
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Register Officer";
        }
      }
    });

    byId("btn-reassign-officer")?.addEventListener("click", async () => {
      const disasterId = parsePositiveInt(byId("disp-disaster-id")?.value);
      const officerId = parsePositiveInt(
        byId("reassign-officer-select")?.value,
      );
      if (!disasterId || !officerId) {
        notify("Select both a valid incident and an officer first.", "warning");
        return;
      }

      const btn = byId("btn-reassign-officer");
      if (btn) btn.disabled = true;

      try {
        const res = await root.EarlyAlertApp.SERVICE.assignOfficer(
          disasterId,
          officerId,
        );
        notify(res.message || "Officer reassigned.", "success");
        await refreshIncidentsCache();
        byId("btn-reload-feed")?.click();
        await loadAgenciesAndOfficers(true);
        syncDispatchOwnership(disasterId);
      } catch (err) {
        notify(`Reassign failed: ${err.message}`, "error");
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    byId("btn-delete-incident")?.addEventListener("click", async () => {
      const disasterId = parsePositiveInt(byId("disp-disaster-id")?.value);
      if (!disasterId) {
        notify("Select a valid incident to delete.", "warning");
        return;
      }
      if (!confirm(`Delete Incident #${disasterId} permanently?`)) return;

      const btn = byId("btn-delete-incident");
      if (btn) btn.disabled = true;

      try {
        const res = await root.EarlyAlertApp.SERVICE.deleteDisaster(disasterId);
        notify(res.message || `Incident #${disasterId} deleted.`, "success");

        let remaining = [];
        try {
          remaining = await refreshIncidentsCache();
        } catch (_) {
          remaining = (root.EarlyAlertApp._incidents || []).filter(
            (d) => Number(d.id) !== disasterId,
          );
          root.EarlyAlertApp._incidents = remaining;
        }

        const nextId = remaining.length ? remaining[0].id : "";
        const idInput = byId("disp-disaster-id");
        if (idInput) idInput.value = nextId ? String(nextId) : "";
        const reassignSel = byId("reassign-officer-select");
        if (reassignSel) reassignSel.value = "";

        syncDispatchOwnership(nextId);
        await loadAgenciesAndOfficers(true);
        byId("btn-reload-feed")?.click();
      } catch (err) {
        notify(`Delete failed: ${err.message}`, "error");
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  root.EarlyAlertApp = root.EarlyAlertApp || {};
  root.EarlyAlertApp.ROLE_UI = {
    getRole,
    isStaff,
    apply,
    loadAgenciesAndOfficers,
    syncDispatchOwnership,
  };

  document.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    apply();
  });
})(window);
