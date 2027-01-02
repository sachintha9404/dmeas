(function (root) {
  "use strict";

  const FALLBACK_HOTLINES = [
    {
      agency_name: "Sri Lanka Police Emergency",
      agency_type: "POLICE",
      contact_hotline: "119",
      district: "Islandwide",
    },
    {
      agency_name: "Fire & Rescue Department",
      agency_type: "FIRE_RESCUE",
      contact_hotline: "110",
      district: "Islandwide",
    },
    {
      agency_name: "Disaster Management Centre (DMC)",
      agency_type: "DMC",
      contact_hotline: "117",
      district: "Islandwide",
    },
    {
      agency_name: "Suwa Seriya Ambulance",
      agency_type: "HOSPITAL",
      contact_hotline: "1990",
      district: "Islandwide",
    },
  ];

  const SHORT_LABELS = {
    POLICE: "Police",
    FIRE_RESCUE: "Fire & Rescue",
    DMC: "DMC",
    HOSPITAL: "Ambulance",
    LOCAL_GOV: "Local Gov",
  };

  function inferType(item) {
    const raw = String(item.agency_type || item.type || "").toUpperCase();
    if (SHORT_LABELS[raw]) return raw;
    const text = String(item.agency_name || item.title || "").toLowerCase();
    if (text.includes("police")) return "POLICE";
    if (text.includes("fire")) return "FIRE_RESCUE";
    if (text.includes("dmc") || text.includes("disaster")) return "DMC";
    if (text.includes("medical") || text.includes("hospital") || text.includes("suwa")) {
      return "HOSPITAL";
    }
    return "DMC";
  }

  function normalizeList(source) {
    const items = Array.isArray(source) && source.length ? source : FALLBACK_HOTLINES;
    const seen = new Set();
    const out = [];

    for (const item of items) {
      const hotline = String(item.contact_hotline || "").trim();
      if (!hotline || seen.has(hotline)) continue;
      seen.add(hotline);

      const type = inferType(item);
      const name = String(item.agency_name || item.title || SHORT_LABELS[type] || "Emergency").trim();
      const shortLabel = SHORT_LABELS[type] || name;
      const district = String(item.district || item.team || "").trim();
      out.push({ name, shortLabel, hotline, type, district });
    }

    return out.length ? out : normalizeList(FALLBACK_HOTLINES);
  }

  function copyText(text, btn) {
    const markCopied = () => {
      const prev = btn.textContent;
      btn.textContent = "Copied";
      btn.classList.add("is-copied");
      setTimeout(() => {
        btn.textContent = prev || "Copy";
        btn.classList.remove("is-copied");
      }, 1200);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(markCopied).catch(() => {});
      return;
    }

    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      markCopied();
    } catch (_err) {}
    document.body.removeChild(ta);
  }

  function renderHotlines(customAgencies) {
    const bar = document.getElementById("emergency-hotlines-bar");
    if (!bar) return;

    const configured =
      customAgencies ||
      (root.EarlyAlertApp &&
        root.EarlyAlertApp.SETTINGS &&
        root.EarlyAlertApp.SETTINGS.RESPONSE_AGENCIES);

    const list = normalizeList(configured);
    bar.textContent = "";

    const label = document.createElement("span");
    label.className = "hotlines-label";
    label.textContent = "Emergency Hotlines:";
    bar.appendChild(label);

    const wrap = document.createElement("div");
    wrap.className = "hotlines-list";

    for (const h of list) {
      const item = document.createElement("span");
      item.className = "hotline-item";
      item.setAttribute("data-type", h.type);

      const link = document.createElement("a");
      link.className = "hotline-chip";
      link.href = "tel:" + h.hotline.replace(/[^\d+]/g, "");
      link.title = `Call ${h.name}${h.district ? ` (${h.district})` : ""} - ${h.hotline}`;

      const dot = document.createElement("span");
      dot.className = "hotline-dot";

      const num = document.createElement("span");
      num.className = "hotline-num";
      num.textContent = h.hotline;

      const name = document.createElement("span");
      name.className = "hotline-name";
      name.textContent = h.shortLabel;

      link.appendChild(dot);
      link.appendChild(num);
      link.appendChild(name);

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "hotline-copy-btn";
      copyBtn.textContent = "Copy";
      copyBtn.setAttribute("aria-label", `Copy ${h.shortLabel} hotline ${h.hotline}`);
      copyBtn.addEventListener("click", () => copyText(h.hotline, copyBtn));

      item.appendChild(link);
      item.appendChild(copyBtn);
      wrap.appendChild(item);
    }

    bar.appendChild(wrap);
  }

  root.EarlyAlertApp = root.EarlyAlertApp || {};
  root.EarlyAlertApp.HOTLINES = { render: renderHotlines };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => renderHotlines());
  } else {
    renderHotlines();
  }
})(window);