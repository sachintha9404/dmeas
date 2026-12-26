/* Light / dark switch. Remembers the choice in this browser. */
(function () {
  const html = document.documentElement;
  const btn = document.getElementById("theme-toggle");

  function updateButton() {
    const dark = html.dataset.theme === "dark";
    btn.querySelector(".theme-icon").textContent = dark ? "☀️" : "🌙";
    btn.querySelector(".theme-text").textContent = dark ? "Light mode" : "Dark mode";
    btn.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  }

  // Match the map to the theme, but leave Satellite view alone
  function updateMap() {
    const want = html.dataset.theme === "dark" ? "dark" : "osm";
    const active = document.querySelector("#map-style-switcher button.active");
    if (active && active.dataset.layer !== "satellite" && active.dataset.layer !== want) {
      document.querySelector(`#map-style-switcher [data-layer="${want}"]`).click();
    }
  }

  btn.addEventListener("click", () => {
    html.dataset.theme = html.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("dmeas-theme", html.dataset.theme); } catch (e) {}
    updateButton();
    updateMap();
  });

  updateButton();
  window.addEventListener("load", updateMap);
})();
