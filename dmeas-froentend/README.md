# DMEAS — Disaster Management & Early Alert Command Console (Frontend)

Zero-build-step **Plain HTML, CSS & JavaScript** tactical dark glassmorphic frontend for the **Disaster Management & Early Command System (DMEAS)**.

## Quick Preview
Open `index.html` directly in any modern browser, or run any local static server (e.g. `npx serve .` or `python -m http.server 5500`).

By default, the console runs in **Built-in Demo Simulator Mode** so you can explore every backend workflow right away:
- **Live GIS Incident Map** (Dark SOC / Satellite / Terrain layers, 15 km monitoring radar ring, click-anywhere coordinate picker, pulsing severity markers)
- **Live Command KPIs** (Total / Active / Critical, severity breakdown bars, readiness radial gauge, Refresh / Clear)
- **Atmospheric Weather & Early-Warning Hero** (Dynamic storm/cloud backdrop, glowing 6-hour temperature spline forecast, hazard risk index curve, Automated Early-Warning Scan, 15 km Nearby Public Alerts)
- **Live Incidents Feed** (Filters, search, inline media evidence + fullscreen lightbox, Reload / Clear View)
- **Slide-Over Command Drawer**:
  - **Report New Incident (With Media)** (Synced with map coordinate clicks & image/video preview)
  - **Agency Dispatch & Status Control** (Agency assignment, dispatch instructions, audit-logged lifecycle status updates)
  - **Inter-Agency Coordination Chat** (Per-incident channel with role badges)
- **Officer Authentication (JWT)** (Login, Register, Logout)

## Connecting to Your Real Backend
1. Click the **`Demo Simulator`** pill in the top bar (or the gear icon on the left rail) to open **Backend API Settings**.
2. Toggle **Built-in Demo Simulator Mode** to **OFF**.
3. Enter your teammate's **Backend API Base URL** (e.g. `http://localhost:8080/api`) and adjust any route paths in the **Endpoint Routes JSON** if needed — or edit defaults permanently in `js/config.js`.
4. All live requests automatically attach `Authorization: Bearer <jwt_token>` once authenticated.
