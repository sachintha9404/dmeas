/**
 * -------------------------------------------------------------------------- DMEAS — Main Command Console Controller --------------------------------------------------------------------------
 */
(function (root) {
  "use strict";

  let disasterList = [];
  let feedFilter = "ALL";
  let searchTerm = "";
  let activeIncidentId = 1;

  const byId = (id) => document.getElementById(id);
  const cleanText = (val) =>
    String(val || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const shortClock = (iso) => {
    if (!iso) return "";
    const dt = new Date(iso);
    return Number.isNaN(dt.getTime())
      ? ""
      : dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  function getActiveRole() {
    if (root.EarlyAlertApp.ROLE_UI) {
      return root.EarlyAlertApp.ROLE_UI.getRole();
    }
    const svc = root.EarlyAlertApp.SERVICE;
    const user = svc.currentOperator();
    if (!svc.hasValidToken() || !user || user.signedOut) return "GUEST";
    return String(user.role || "GUEST").toUpperCase();
  }

  function notify(message, kind = "info") {
    const stack = byId("toast-stack");
    if (!stack) return;
    const node = document.createElement("div");
    node.className = `toast ${kind}`;
    node.textContent = message;
    stack.appendChild(node);
    setTimeout(() => {
      node.style.opacity = "0";
      node.style.transform = "translateY(8px)";
      node.style.transition = "all 0.25s ease";
      setTimeout(() => node.remove(), 260);
    }, 3600);
  }

  function runClock() {
    const el = byId("live-clock");
    const update = () => {
      if (el)
        el.textContent = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
    };
    update();
    setInterval(update, 1000);
  }

  function syncAuthIndicators() {
    const svc = root.EarlyAlertApp.SERVICE;
    const cfg = root.EarlyAlertApp.SETTINGS.read();
    const user = svc.currentOperator();
    const signedIn = svc.hasValidToken();

    const modePill = byId("mode-pill");
    const modeText = byId("mode-pill-text");
    if (modePill && modeText) {
      modePill.className = `pill ${cfg.simulatorEnabled ? "pill-demo" : "pill-live"}`;
      modeText.textContent = cfg.simulatorEnabled
        ? "Demo Simulator"
        : "Live Backend API";
    }

    const authPill = byId("auth-status-pill");
    const authText = byId("auth-status-text");
    if (authPill && authText) {
      authPill.className = `pill ${signedIn ? "pill-live" : "pill-guest"}`;
      authText.textContent = signedIn
        ? "Authenticated (JWT Active)"
        : "Not Authenticated";
    }

    if (user && signedIn) {
      const display = user.full_name || user.email || "Operator";
      const chunks = display.trim().split(/\s+/);
      byId("user-display-name").textContent = display;
      byId("user-display-role").textContent = user.role || "OFFICER";
      byId("user-avatar-initials").textContent = (
        (chunks[0]?.[0] || "") + (chunks[1]?.[0] || chunks[0]?.[1] || "")
      ).toUpperCase();
    } else {
      byId("user-display-name").textContent = "Sign In";
      byId("user-display-role").textContent = "GUEST";
      byId("user-avatar-initials").textContent = "?";
    }

    const banner = byId("jwt-active-banner");
    const title = byId("jwt-banner-title");
    const emailEl = byId("jwt-banner-email");
    const tokenEl = byId("jwt-token-preview");
    if (!banner || !title || !emailEl || !tokenEl) return;

    if (signedIn && user) {
      banner.style.borderColor = "rgba(16, 185, 129, 0.35)";
      banner.style.background = "rgba(16, 185, 129, 0.08)";
      title.style.color = "#6ee7b7";
      title.textContent = `Authenticated · ${user.role} (JWT Active)`;
      emailEl.textContent = user.email;
      tokenEl.textContent = `Bearer ${String(user.token).slice(0, 56)}...`;
    } else {
      banner.style.borderColor = "rgba(244, 63, 94, 0.35)";
      banner.style.background = "rgba(244, 63, 94, 0.08)";
      title.style.color = "#fda4af";
      title.textContent = "Signed Out (No Active JWT)";
      emailEl.textContent = "Login below";
      tokenEl.textContent = "No authorization token stored.";
    }

    if (root.EarlyAlertApp.ROLE_UI) root.EarlyAlertApp.ROLE_UI.apply();
  }

  async function syncAnalytics(showToast = false) {
    try {
      const kpi = await root.EarlyAlertApp.SERVICE.fetchAnalytics();
      byId("kpi-total").textContent = kpi.total ?? 0;
      byId("kpi-active").textContent = kpi.active ?? 0;
      byId("kpi-critical").textContent = kpi.critical ?? 0;
      byId("kpi-dispatched").textContent = kpi.dispatchedUnits ?? 0;

      const mix = kpi.breakdown || { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
      const peak = Math.max(mix.CRITICAL, mix.HIGH, mix.MEDIUM, mix.LOW, 1);
      const setBar = (id, count) => {
        const el = byId(id);
        if (el)
          el.style.height = `${Math.max(12, Math.round((count / peak) * 100))}%`;
      };
      setBar("bar-crit", mix.CRITICAL);
      setBar("bar-high", mix.HIGH);
      setBar("bar-med", mix.MEDIUM);
      setBar("bar-low", mix.LOW);

      const pct = kpi.responseReadiness ?? 0;
      byId("readiness-arc")?.setAttribute(
        "stroke-dashoffset",
        String(Math.round(132 - (132 * pct) / 100)),
      );
      byId("readiness-pct").textContent = `${pct}%`;

      if (showToast)
        notify(
          `KPIs synced: Total ${kpi.total} | Active ${kpi.active} | Critical ${kpi.critical}`,
          "success",
        );
    } catch (err) {
      if (showToast) notify(`Failed to refresh KPIs: ${err.message}`, "error");
    }
  }

  function resetAnalyticsDisplay() {
    ["kpi-total", "kpi-active", "kpi-critical", "kpi-dispatched"].forEach(
      (id) => {
        byId(id).textContent = "—";
      },
    );
    notify("KPI readout cleared. Click Refresh to reload.", "info");
  }

  async function reloadFeed(showToast = false) {
    try {
      disasterList = await root.EarlyAlertApp.SERVICE.fetchDisasters();
      if (
        disasterList.length &&
        !disasterList.some((d) => d.id === activeIncidentId)
      ) {
        activeIncidentId = disasterList[0].id;
      }
      renderFeed();
      fillIncidentDropdowns();
      root.EarlyAlertApp.GIS_MAP.plotIncidents(disasterList);
      await syncAnalytics(false);
      if (showToast)
        notify(`Loaded ${disasterList.length} live incident(s).`, "success");
    } catch (err) {
      notify(`Failed to load incidents: ${err.message}`, "error");
    }
  }

  function visibleIncidents() {
    return disasterList.filter((item) => {
      if (
        feedFilter === "HIGH_CRIT" &&
        !["HIGH", "CRITICAL"].includes(item.severity)
      )
        return false;
      if (feedFilter === "AUTO" && !item.isAutoWarning) return false;
      if (feedFilter === "ACTIVE" && item.status === "CLOSED") return false;
      if (searchTerm) {
        const hay =
          `${item.id} ${item.title} ${item.category} ${item.location_name} ${item.status} ${item.severity}`.toLowerCase();
        if (!hay.includes(searchTerm)) return false;
      }
      return true;
    });
  }

  function renderFeed() {
    const listEl = byId("incident-feed-list");
    const countEl = byId("feed-count-label");
    if (!listEl) return;

    const rows = visibleIncidents();
    root.EarlyAlertApp._incidents = disasterList;
    const svc = root.EarlyAlertApp.SERVICE;
    const curUser = svc.currentOperator();
    const signedIn = svc.hasValidToken();
    const curRole =
      signedIn && curUser && !curUser.signedOut
        ? String(curUser.role || "GUEST").toUpperCase()
        : "GUEST";
    const staffView =
      curRole === "OFFICER" || curRole === "RESPONDER" || curRole === "ADMIN";

    if (countEl)
      countEl.textContent = `${rows.length} incident${rows.length === 1 ? "" : "s"}`;
    if (!rows.length) {
      listEl.innerHTML =
        '<div class="empty-state">No incidents match the current view.<br/>Click <strong>Reload Feeds</strong> or <strong>Report Incident</strong>.</div>';
      return;
    }

    listEl.innerHTML = rows
      .map((row) => {
        const coords =
          Number.isFinite(row.latitude) && Number.isFinite(row.longitude)
            ? `(${row.latitude.toFixed(5)}, ${row.longitude.toFixed(5)})`
            : "";
        let mediaBlock = "";
        if (row.media_url) {
          const isVid = row.media_type === "video";
          mediaBlock = `
          <div class="incident-media-wrap" data-media-src="${cleanText(row.media_url)}" data-media-kind="${isVid ? "video" : "image"}" data-media-title="#${row.id} ${cleanText(row.title)}">
            ${isVid ? `<video src="${cleanText(row.media_url)}" muted></video><span class="media-zoom-badge">▶ Preview Video</span>` : `<img src="${cleanText(row.media_url)}" alt="Evidence for ${cleanText(row.title)}" loading="lazy" /><span class="media-zoom-badge">Expand Evidence</span>`}
          </div>`;
        }
        const canManageRow =
          curRole === "ADMIN" ||
          (staffView &&
            curUser &&
            Number(row.assigned_officer_id) === Number(curUser.user_id));

        return `
        <article class="incident-card ${row.id === activeIncidentId ? "selected" : ""}" data-row-id="${row.id}">
          <div class="incident-top">
            <div class="incident-title"><span class="incident-id">#${row.id}</span>${cleanText(row.title)}</div>
            <span class="sev-badge sev-${cleanText(row.severity)}">${cleanText(row.severity)}</span>
          </div>
          <div class="incident-meta">
            <strong>${cleanText(row.category)}</strong><span>·</span><span>${cleanText(row.location_name)}</span>
            <span style="font-family:var(--type-code);font-size:10.5px;color:var(--ink-dim);">${coords}</span>
            <span class="status-tag ${cleanText(row.status)}">${cleanText(row.status)}</span>
          </div>
          ${mediaBlock}
          <div class="incident-card-actions">
            <span style="font-size:11px;color:var(--ink-dim);font-family:var(--type-code);">
              ${row.assigned_officer_name ? `Officer: ${cleanText(row.assigned_officer_name)}${row.assigned_agency_name ? " (" + cleanText(row.assigned_agency_name) + ")" : ""}` : "Officer: Pending assignment"}${staffView ? ` · ${row.dispatches.length} unit(s)` : ""}
            </span>
            <div class="incident-card-btns">
              <button class="btn btn-ghost btn-xs" data-cmd="locate" data-id="${row.id}">Locate</button>
              ${canManageRow ? `<button class="btn btn-primary btn-xs" data-cmd="dispatch" data-id="${row.id}">Dispatch</button>` : ""}
              ${staffView ? `<button class="btn btn-cyan btn-xs" data-cmd="chat" data-id="${row.id}">Chat</button>` : ""}
            </div>
          </div>
        </article>`;
      })
      .join("");

    listEl.querySelectorAll(".incident-card").forEach((card) => {
      card.addEventListener("click", (evt) => {
        if (
          evt.target.closest("button") ||
          evt.target.closest(".incident-media-wrap")
        )
          return;
        focusIncident(Number(card.dataset.rowId), true);
      });
    });
    listEl.querySelectorAll(".incident-media-wrap").forEach((wrap) => {
      wrap.addEventListener("click", (evt) => {
        evt.stopPropagation();
        showLightbox(
          wrap.dataset.mediaSrc,
          wrap.dataset.mediaKind,
          wrap.dataset.mediaTitle,
        );
      });
    });
    listEl.querySelectorAll("button[data-cmd]").forEach((btn) => {
      btn.addEventListener("click", (evt) => {
        evt.stopPropagation();
        const id = Number(btn.dataset.id);
        if (btn.dataset.cmd === "locate") focusIncident(id, true);
        else openForIncident(btn.dataset.cmd, id);
      });
    });
  }

  function focusIncident(id, moveMap = false) {
    activeIncidentId = id;
    renderFeed();
    const row = disasterList.find((d) => d.id === id);
    if (!row) return;
    if (
      moveMap &&
      Number.isFinite(row.latitude) &&
      Number.isFinite(row.longitude)
    ) {
      root.EarlyAlertApp.GIS_MAP.panToPoint(row.latitude, row.longitude, 11);
    }
    syncDispatchPanel(id);
    root.EarlyAlertApp.ROLE_UI?.syncDispatchOwnership(id);
  }

  function populateSelects() {
    const cfg = root.EarlyAlertApp.SETTINGS;
    const fill = (id, list, chosen) => {
      const sel = byId(id);
      if (!sel) return;
      sel.innerHTML = list
        .map((item) => `<option value="${item}">${item}</option>`)
        .join("");
      if (chosen) sel.value = chosen;
    };
    fill("rep-type", cfg.REPORT_CATEGORIES, "FLOOD");
    fill("rep-severity", cfg.ALERT_LEVELS, "MEDIUM");
    fill("disp-status", cfg.INCIDENT_STATES, "UNDER_INVESTIGATION");

    const agencyOpts = cfg.RESPONSE_AGENCIES.map(
      (a) =>
        `<option value="${a.code}">${a.code} - ${cleanText(a.title)}</option>`,
    ).join("");
    ["disp-agency", "chat-agency"].forEach((id) => {
      const el = byId(id);
      if (el) el.innerHTML = agencyOpts;
    });
  }

  function fillIncidentDropdowns() {
    const opts = disasterList
      .map(
        (d) =>
          `<option value="${d.id}">#${d.id} — ${cleanText(d.title.slice(0, 44))}</option>`,
      )
      .join("");
    ["disp-incident-picker", "chat-incident-picker"].forEach((id) => {
      const sel = byId(id);
      if (!sel) return;
      sel.innerHTML = opts || '<option value="1">#1 — Default Channel</option>';
      if (disasterList.some((d) => d.id === activeIncidentId))
        sel.value = String(activeIncidentId);
    });
    syncDispatchPanel(
      Number(byId("disp-disaster-id")?.value) || activeIncidentId,
    );
  }

  function openDrawer(tab = "report") {
    byId("drawer-backdrop").classList.add("open");
    byId("command-drawer").classList.add("open");
    selectDrawerTab(tab);
  }

  function closeDrawer() {
    byId("drawer-backdrop").classList.remove("open");
    byId("command-drawer").classList.remove("open");
  }

  function selectDrawerTab(tab) {
    const r = getActiveRole();
    if (
      (tab === "dispatch" || tab === "chat") &&
      !["OFFICER", "RESPONDER", "ADMIN"].includes(r)
    )
      tab = "report";
    if (tab === "admin" && r !== "ADMIN") tab = "report";

    document
      .querySelectorAll(".drawer-tab")
      .forEach((btn) =>
        btn.classList.toggle("active", btn.dataset.tab === tab),
      );
    document
      .querySelectorAll(".drawer-pane")
      .forEach((pane) =>
        pane.classList.toggle("active", pane.id === `pane-${tab}`),
      );
    const labels = {
      admin: [
        "Manage Officers & Departments",
        "Register department officers & balance workload",
      ],
      report: [
        "Report New Incident (With Media)",
        "Click anywhere on the Live GIS Map to auto-fill coordinates",
      ],
      dispatch: [
        "Agency Dispatch & Status Control",
        "Assign response units & audit-log incident status",
      ],
      chat: [
        "Inter-Agency Coordination Chat",
        "Operational coordination channel across responding agencies",
      ],
    };
    const [heading, sub] = labels[tab] || labels.report;
    byId("drawer-heading").textContent = heading;
    byId("drawer-subheading").textContent = sub;

    if (tab === "dispatch")
      syncDispatchPanel(
        Number(byId("disp-disaster-id").value) || activeIncidentId,
      );
    if (tab === "chat") {
      const dot = byId("chat-rail-dot");
      if (dot) dot.style.display = "none";
      if (
        root.EarlyAlertApp.SERVICE.hasValidToken() ||
        root.EarlyAlertApp.SETTINGS.read().simulatorEnabled
      ) {
        refreshChat(false);
      } else {
        byId("chat-messages-list").innerHTML =
          '<div class="empty-state">Sign in first to load protected inter-agency messages.</div>';
      }
    }
  }

  function openForIncident(tab, id) {
    activeIncidentId = id;
    if (tab === "dispatch") {
      byId("disp-disaster-id").value = id;
      byId("disp-incident-picker").value = String(id);
    } else if (tab === "chat") {
      byId("chat-disaster-id").value = id;
      byId("chat-incident-picker").value = String(id);
    }
    openDrawer(tab);
  }

  function openReportAtPicked() {
    const pt = root.EarlyAlertApp.GIS_MAP.readPickedCoords();
    if (pt) {
      byId("rep-lat").value = pt.lat;
      byId("rep-lng").value = pt.lng;
    }
    openDrawer("report");
  }

  function syncDispatchPanel(id) {
    const row = disasterList.find((d) => d.id === Number(id));
    const titleEl = byId("disp-selected-title");
    const histEl = byId("dispatch-history-list");
    if (!row) {
      if (titleEl) titleEl.textContent = "Custom ID";
      if (histEl)
        histEl.innerHTML = `<div class="empty-state" style="padding:18px;">No local history for #${Number(id) || ""} yet.</div>`;
      root.EarlyAlertApp.ROLE_UI?.syncDispatchOwnership(id);
      return;
    }
    if (titleEl) titleEl.textContent = row.status;
    byId("disp-status").value = row.status;
    if (histEl) {
      const entries = [];
      row.dispatches.forEach((d) => {
        entries.push(
          `<div class="mini-log-item"><div class="mini-log-head"><span>Dispatch · ${cleanText(d.agency_name || d.agencyName)}</span><span class="mini-log-time">${shortClock(d.created_at || d.timestamp)}</span></div><div style="color:var(--ink-muted);">${cleanText(d.notes || d.instructions)}</div></div>`,
        );
      });
      row.auditLog
        .slice()
        .reverse()
        .forEach((a) => {
          entries.push(
            `<div class="mini-log-item"><div class="mini-log-head"><span>Status → <span style="color:var(--tone-teal);font-family:var(--type-code);">${cleanText(a.new_status || a.status)}</span></span><span class="mini-log-time">${shortClock(a.created_at || a.timestamp)}</span></div><div style="color:var(--ink-dim);font-size:11px;">Logged by ${cleanText(a.changed_by || a.by || "System")}</div></div>`,
          );
        });
      histEl.innerHTML = entries.length
        ? entries.join("")
        : `<div class="empty-state" style="padding:18px;">No units dispatched to #${row.id} yet.</div>`;
    }
    root.EarlyAlertApp.ROLE_UI?.syncDispatchOwnership(id);
  }

  async function refreshChat(showToast = false) {
    const id = Number(byId("chat-disaster-id").value);
    const box = byId("chat-messages-list");
    if (!box) return;
    if (!id) {
      box.innerHTML =
        '<div class="empty-state">Enter a Disaster ID to load coordination messages.</div>';
      return;
    }
    try {
      const msgs = await root.EarlyAlertApp.SERVICE.fetchMessages(id);
      const me = root.EarlyAlertApp.SERVICE.currentOperator();
      if (!msgs.length) {
        box.innerHTML = `<div class="empty-state">No coordination messages for Incident #${id} yet.<br/>Start a thread below.</div>`;
      } else {
        box.innerHTML = msgs
          .map((m) => {
            const isMine = me && m.sender_name === me.full_name;
            return `
            <div class="chat-bubble ${isMine ? "self" : ""}">
              <div class="chat-sender">
                <div><span class="chat-sender-name">${cleanText(m.sender_name)}</span><span class="chat-role-badge">${cleanText(m.sender_role)}${m.agency_name ? " · " + cleanText(m.agency_name) : ""}</span></div>
                <span class="mini-log-time">${shortClock(m.created_at)}</span>
              </div>
              <div class="chat-body">${cleanText(m.message_text)}</div>
            </div>`;
          })
          .join("");
        box.scrollTop = box.scrollHeight;
      }
      if (showToast) notify(`Loaded chat channel for Disaster #${id}.`, "info");
    } catch (err) {
      notify(`Chat error: ${err.message}`, "error");
    }
  }

  function openSettings(tab = "auth") {
    if (tab === "api" && getActiveRole() !== "ADMIN") tab = "auth";
    byId("settings-modal").classList.add("open");
    selectModalTab(tab);
    syncAuthIndicators();
    const cfg = root.EarlyAlertApp.SETTINGS.read();
    byId("cfg-demo-mode").checked = cfg.simulatorEnabled;
    byId("cfg-base-url").value = cfg.serverBaseUrl;
    byId("cfg-endpoints-json").value = JSON.stringify(cfg.routes, null, 2);
  }

  const EYE_CLOSED_SVG = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;
  const EYE_OPEN_SVG = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;

  function setPasswordVisible(visible) {
    const input = byId("auth-password");
    const btn = byId("btn-toggle-password");
    if (!input || !btn) return;
    input.type = visible ? "text" : "password";
    btn.innerHTML = visible ? EYE_OPEN_SVG : EYE_CLOSED_SVG;
    btn.setAttribute("aria-pressed", String(visible));
    btn.setAttribute("aria-label", visible ? "Hide password" : "Show password");
    btn.title = visible ? "Hide password" : "Show password";
  }

  function closeSettings() {
    setPasswordVisible(false);
    byId("settings-modal").classList.remove("open");
  }

  function selectModalTab(tab) {
    if (tab === "api" && getActiveRole() !== "ADMIN") tab = "auth";
    document
      .querySelectorAll(".modal-tab")
      .forEach((btn) =>
        btn.classList.toggle("active", btn.dataset.modalTab === tab),
      );
    byId("modal-pane-auth").style.display = tab === "auth" ? "block" : "none";
    byId("modal-pane-api").style.display = tab === "api" ? "block" : "none";
  }

  function showLightbox(src, kind, title) {
    byId("lightbox-caption").textContent = title || "Incident Evidence";
    byId("lightbox-media-slot").innerHTML =
      kind === "video"
        ? `<video class="lightbox-media" src="${cleanText(src)}" controls autoplay></video>`
        : `<img class="lightbox-media" src="${cleanText(src)}" alt="Incident Evidence" />`;
    byId("lightbox-modal").classList.add("open");
  }

  function hideLightbox() {
    byId("lightbox-modal").classList.remove("open");
    byId("lightbox-media-slot").innerHTML = "";
  }

  function attachListeners() {
    document.querySelectorAll(".rail-btn[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document
          .querySelectorAll(".rail-btn[data-nav]")
          .forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        byId(btn.dataset.nav)?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    });
    document
      .querySelectorAll("[data-drawer]")
      .forEach((btn) =>
        btn.addEventListener("click", () => openDrawer(btn.dataset.drawer)),
      );
    byId("rail-home")?.addEventListener("click", () =>
      window.scrollTo({ top: 0, behavior: "smooth" }),
    );
    byId("rail-api-btn")?.addEventListener("click", () => openSettings("api"));
    byId("rail-auth-btn")?.addEventListener("click", () =>
      openSettings("auth"),
    );
    byId("mode-pill")?.addEventListener("click", () => openSettings("api"));
    byId("auth-status-pill")?.addEventListener("click", () =>
      openSettings("auth"),
    );
    byId("user-profile-btn")?.addEventListener("click", () =>
      openSettings("auth"),
    );

    byId("global-search-input")?.addEventListener("input", (evt) => {
      searchTerm = evt.target.value.trim().toLowerCase();
      renderFeed();
    });

    byId("global-search-input")?.addEventListener("keydown", (evt) => {
      if (evt.key === "Enter" && searchTerm) {
        const matchedKey = Object.keys(
          root.EarlyAlertApp.SEED_DATA.REGIONS,
        ).find((c) => c.includes(searchTerm));
        root.EarlyAlertApp.METEO.checkWeather(
          matchedKey || evt.target.value.trim(),
          true,
          true,
        );
      }
    });

    document.querySelectorAll("#map-style-switcher button").forEach((btn) => {
      btn.addEventListener("click", () => {
        document
          .querySelectorAll("#map-style-switcher button")
          .forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        root.EarlyAlertApp.GIS_MAP.switchLayer(btn.dataset.layer);
      });
    });
    byId("btn-recenter-map")?.addEventListener("click", () =>
      root.EarlyAlertApp.GIS_MAP.resetView(),
    );
    byId("btn-refresh-kpis")?.addEventListener("click", () =>
      syncAnalytics(true),
    );
    byId("btn-clear-kpis")?.addEventListener("click", resetAnalyticsDisplay);
    byId("btn-report-at-picked")?.addEventListener("click", openReportAtPicked);
    byId("btn-clear-picked-map")?.addEventListener("click", () => {
      root.EarlyAlertApp.GIS_MAP.resetPickedCoords();
      byId("rep-lat").value = "";
      byId("rep-lng").value = "";
    });

    byId("btn-reload-feed")?.addEventListener("click", () => reloadFeed(true));
    byId("btn-clear-feed")?.addEventListener("click", () => {
      byId("incident-feed-list").innerHTML =
        '<div class="empty-state">Feed view cleared. Click <strong>Reload Feeds</strong> to restore live incidents.</div>';
      byId("feed-count-label").textContent = "0 shown";
    });
    document
      .querySelectorAll("#feed-filter-pills .filter-pill")
      .forEach((pill) => {
        pill.addEventListener("click", () => {
          document
            .querySelectorAll("#feed-filter-pills .filter-pill")
            .forEach((p) => p.classList.remove("active"));
          pill.classList.add("active");
          feedFilter = pill.dataset.filter;
          renderFeed();
        });
      });

    byId("btn-check-weather")?.addEventListener("click", () =>
      root.EarlyAlertApp.METEO.checkWeather(
        byId("weather-location-input").value,
        true,
      ),
    );

    byId("weather-location-input")?.addEventListener("input", (evt) => {
      if (!evt.target.value.trim()) {
        root.EarlyAlertApp.GIS_MAP.clearAlertZone();
      }
    });

    byId("btn-clear-weather")?.addEventListener("click", () =>
      root.EarlyAlertApp.METEO.clearForecast(),
    );
    document
      .querySelectorAll("#weather-city-chips .city-chip")
      .forEach((chip) =>
        chip.addEventListener("click", () =>
          root.EarlyAlertApp.METEO.checkWeather(chip.dataset.city, true),
        ),
      );

    byId("btn-run-ew-scan")?.addEventListener("click", async () => {
      const btn = byId("btn-run-ew-scan");
      btn.disabled = true;
      const prev = btn.innerHTML;
      btn.textContent = "Scanning River Basins & Slopes...";
      try {
        const res = await root.EarlyAlertApp.SERVICE.triggerEarlyWarningScan();
        notify(res.message, res.newWarnings ? "warning" : "success");
        await reloadFeed(false);
        if (res.createdIncident) focusIncident(res.createdIncident.id, true);
      } catch (err) {
        notify(`Early-Warning Scan failed: ${err.message}`, "error");
      } finally {
        btn.disabled = false;
        btn.innerHTML = prev;
      }
    });
    byId("btn-check-nearby")?.addEventListener("click", () =>
      root.EarlyAlertApp.METEO.scanNearbyAlerts(),
    );
    byId("btn-clear-nearby")?.addEventListener("click", () =>
      root.EarlyAlertApp.METEO.clearNearbyBox(),
    );

    byId("drawer-backdrop")?.addEventListener("click", closeDrawer);
    byId("btn-close-drawer")?.addEventListener("click", closeDrawer);
    document
      .querySelectorAll(".drawer-tab")
      .forEach((tab) =>
        tab.addEventListener("click", () => selectDrawerTab(tab.dataset.tab)),
      );

    byId("btn-pick-from-map")?.addEventListener("click", () => {
      closeDrawer();
      byId("map-section").scrollIntoView({ behavior: "smooth" });
      notify(
        "Click anywhere on the Live GIS Map to pick incident coordinates.",
        "info",
      );
    });
    byId("btn-clear-picked-form")?.addEventListener("click", () => {
      root.EarlyAlertApp.GIS_MAP.resetPickedCoords();
      byId("rep-lat").value = "";
      byId("rep-lng").value = "";
      notify("Picked coordinates cleared.", "info");
    });

    byId("rep-media")?.addEventListener("change", (evt) => {
      const file = evt.target.files?.[0];
      const nameEl = byId("upload-file-name");
      const preview = byId("upload-preview");
      if (!file) {
        nameEl.textContent = "No file chosen · PNG, JPG, MP4 supported";
        preview.style.display = "none";
        preview.innerHTML = "";
        return;
      }
      nameEl.textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
      const objectUrl = URL.createObjectURL(file);
      preview.style.display = "block";
      preview.innerHTML = file.type.startsWith("video/")
        ? `<video src="${objectUrl}" controls muted></video>`
        : `<img src="${objectUrl}" alt="Evidence preview" />`;
    });

    byId("btn-clear-report")?.addEventListener("click", () => {
      byId("pane-report").reset();
      byId("upload-file-name").textContent =
        "No file chosen · PNG, JPG, MP4 supported";
      byId("upload-preview").style.display = "none";
      byId("upload-preview").innerHTML = "";
      notify("Report form cleared.", "info");
    });

    byId("pane-report")?.addEventListener("submit", async (evt) => {
      evt.preventDefault();
      const submitBtn = byId("btn-submit-report");
      submitBtn.disabled = true;
      try {
        const created = await root.EarlyAlertApp.SERVICE.createDisaster({
          title: byId("rep-title").value,
          category: byId("rep-type").value,
          severity: byId("rep-severity").value,
          location_name: byId("rep-location").value,
          latitude: byId("rep-lat").value,
          longitude: byId("rep-lng").value,
          description: byId("rep-desc").value,
          mediaFile: byId("rep-media").files?.[0] || null,
        });
        notify(`Incident #${created.id} submitted successfully!`, "success");
        byId("pane-report").reset();
        byId("upload-file-name").textContent =
          "No file chosen · PNG, JPG, MP4 supported";
        byId("upload-preview").style.display = "none";
        root.EarlyAlertApp.GIS_MAP.resetPickedCoords();
        await reloadFeed(false);
        focusIncident(created.id, true);
        closeDrawer();
      } catch (err) {
        notify(`Report submission failed: ${err.message}`, "error");
      } finally {
        submitBtn.disabled = false;
      }
    });

    byId("disp-incident-picker")?.addEventListener("change", (evt) => {
      byId("disp-disaster-id").value = evt.target.value;
      syncDispatchPanel(Number(evt.target.value));
    });
    byId("disp-disaster-id")?.addEventListener("input", (evt) =>
      syncDispatchPanel(Number(evt.target.value)),
    );

    byId("btn-dispatch-agency")?.addEventListener("click", async () => {
      const id = byId("disp-disaster-id").value;
      try {
        const res = await root.EarlyAlertApp.SERVICE.assignAgencyUnit(
          id,
          byId("disp-agency").value,
          byId("disp-instructions").value,
        );
        notify(
          `Dispatched ${res.dispatch.agency_name} to Incident #${id}.`,
          "success",
        );
        byId("disp-instructions").value = "";
        await reloadFeed(false);
        syncDispatchPanel(Number(id));
      } catch (err) {
        notify(`Dispatch failed: ${err.message}`, "error");
      }
    });

    byId("btn-update-status")?.addEventListener("click", async () => {
      const id = byId("disp-disaster-id").value;
      const nextStatus = byId("disp-status").value;
      try {
        await root.EarlyAlertApp.SERVICE.changeDisasterStatus(id, nextStatus);
        notify(`Incident #${id} status updated to ${nextStatus}.`, "success");
        await reloadFeed(false);
        syncDispatchPanel(Number(id));
      } catch (err) {
        notify(`Status update failed: ${err.message}`, "error");
      }
    });

    byId("chat-incident-picker")?.addEventListener("change", (evt) => {
      byId("chat-disaster-id").value = evt.target.value;
      refreshChat(false);
    });
    byId("btn-load-chat")?.addEventListener("click", () => refreshChat(true));
    byId("btn-clear-chat")?.addEventListener("click", () => {
      byId("chat-messages-list").innerHTML =
        '<div class="empty-state">Chat view cleared. Click <strong>Load</strong> to restore messages.</div>';
    });
    byId("chat-form")?.addEventListener("submit", async (evt) => {
      evt.preventDefault();
      const input = byId("chat-message-input");
      if (!input.value.trim()) return;
      try {
        const curUser = root.EarlyAlertApp.SERVICE.currentOperator();
        const agencyCode =
          byId("chat-agency")?.value || (curUser && curUser.agency_id) || "";
        await root.EarlyAlertApp.SERVICE.postMessage(
          byId("chat-disaster-id").value,
          agencyCode,
          input.value,
        );
        input.value = "";
        await refreshChat(false);
      } catch (err) {
        notify(`Failed to send message: ${err.message}`, "error");
      }
    });

    byId("btn-close-settings")?.addEventListener("click", closeSettings);
    byId("settings-modal")?.addEventListener("click", (evt) => {
      if (evt.target === byId("settings-modal")) closeSettings();
    });
    document
      .querySelectorAll(".modal-tab")
      .forEach((btn) =>
        btn.addEventListener("click", () =>
          selectModalTab(btn.dataset.modalTab),
        ),
      );

    byId("btn-toggle-password")?.addEventListener("click", () => {
      const input = byId("auth-password");
      if (!input) return;
      setPasswordVisible(input.type === "password");
      input.focus();
    });

    byId("btn-auth-login")?.addEventListener("click", async () => {
      try {
        const user = await root.EarlyAlertApp.SERVICE.signIn(
          byId("auth-email").value,
          byId("auth-password").value,
        );
        syncAuthIndicators();
        await reloadFeed(false);
        if (root.EarlyAlertApp.ROLE_UI) {
          await root.EarlyAlertApp.ROLE_UI.loadAgenciesAndOfficers(true);
        }
        notify(
          `Signed in as ${user.full_name} (${user.role}). JWT Active.`,
          "success",
        );
      } catch (err) {
        notify(`Login failed: ${err.message}`, "error");
      }
    });
    byId("btn-auth-register")?.addEventListener("click", async () => {
      try {
        const res = await root.EarlyAlertApp.SERVICE.signUp({
          full_name: byId("auth-name").value,
          email: byId("auth-email").value,
          password: byId("auth-password").value,
          role: byId("auth-role").value,
        });
        syncAuthIndicators();
        notify(
          res.needsLogin
            ? `Account created for ${res.session.email}. Please sign in with your password.`
            : `Registered & signed in as ${res.session.full_name} (${res.session.role}).`,
          res.needsLogin ? "info" : "success",
        );
      } catch (err) {
        notify(`Registration failed: ${err.message}`, "error");
      }
    });
    byId("btn-auth-logout")?.addEventListener("click", async () => {
      await root.EarlyAlertApp.SERVICE.signOut();
      syncAuthIndicators();
      renderFeed();
      const chatBox = byId("chat-messages-list");
      if (chatBox) {
        chatBox.innerHTML =
          '<div class="empty-state">Sign in first to load protected inter-agency messages.</div>';
      }
      notify("Signed out. JWT cleared.", "warning");
    });

    byId("btn-save-api-cfg")?.addEventListener("click", () => {
      try {
        const parsedRoutes = JSON.parse(byId("cfg-endpoints-json").value);
        root.EarlyAlertApp.SETTINGS.write({
          simulatorEnabled: byId("cfg-demo-mode").checked,
          serverBaseUrl: byId("cfg-base-url").value.trim(),
          routes: parsedRoutes,
        });
        syncAuthIndicators();
        notify("Backend API configuration saved.", "success");
        closeSettings();
        reloadFeed(false);
        root.EarlyAlertApp.METEO.checkWeather(
          byId("weather-location-input").value || "Gampaha",
          false,
        );
      } catch (err) {
        notify(`Invalid Endpoints JSON: ${err.message}`, "error");
      }
    });
    byId("btn-reset-api-cfg")?.addEventListener("click", () => {
      const defaults = root.EarlyAlertApp.SETTINGS.restoreDefaults();
      byId("cfg-demo-mode").checked = defaults.simulatorEnabled;
      byId("cfg-base-url").value = defaults.serverBaseUrl;
      byId("cfg-endpoints-json").value = JSON.stringify(
        defaults.routes,
        null,
        2,
      );
      syncAuthIndicators();
      notify("API configuration reset to defaults.", "info");
    });

    byId("btn-close-lightbox")?.addEventListener("click", hideLightbox);
    byId("lightbox-modal")?.addEventListener("click", (evt) => {
      if (evt.target === byId("lightbox-modal")) hideLightbox();
    });
    document.addEventListener("keydown", (evt) => {
      if (evt.key === "Escape") {
        hideLightbox();
        closeSettings();
        closeDrawer();
      }
    });
  }

  async function initConsole() {
    runClock();
    populateSelects();
    syncAuthIndicators();
    attachListeners();

    root.EarlyAlertApp.GIS_MAP.mount({
      onCoordsPicked(lat, lng) {
        byId("rep-lat").value = lat;
        byId("rep-lng").value = lng;
        notify(
          `Coordinates picked: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          "info",
        );
      },
    });

    await reloadFeed(false);
    await root.EarlyAlertApp.METEO.checkWeather("Gampaha", false, false);

    const initRole = getActiveRole();
    const isInitStaff = ["OFFICER", "RESPONDER", "ADMIN"].includes(initRole);
    if (
      isInitStaff &&
      (root.EarlyAlertApp.SERVICE.hasValidToken() ||
        root.EarlyAlertApp.SETTINGS.read().simulatorEnabled)
    ) {
      await refreshChat(false);
    }
  }

  root.EarlyAlertApp = root.EarlyAlertApp || {};
  root.EarlyAlertApp.CONTROLLER = {
    notify,
    openDrawer,
    openForIncident,
    openReportAtPicked,
  };

  document.addEventListener("DOMContentLoaded", initConsole);
})(window);
