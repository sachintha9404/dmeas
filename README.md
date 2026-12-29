# DMEAS — Disaster Management & Early Alert Command Console

Zero-build-step **HTML, CSS & JavaScript** command console for the **Disaster Management & Emergency Alert System (DMEAS)**, connected to a **Node.js / Express 5** backend, **MariaDB** database (`dmeas_db`), live weather services, and SMS/email alert providers.

---

## Features

- **Live GIS Incident Map (Leaflet)** — Switches between **Street** (OpenStreetMap, default), **Night** (Dark SOC CSS-filtered OSM), and **Satellite** (Esri World Imagery), centered on `[7.05, 80.15]` with a recenter view at `[7.25, 80.45]`, 15 km dashed alert radius ring, pulsing severity pins, and click-anywhere coordinate picker.
- **Command KPIs & Analytics** — Summary counts, severity breakdowns, and live refresh backed by `/api/analytics`.
- **Weather & Automated Early-Warning Hero** — Live forecasts via **WeatherAPI.com** (with **Open-Meteo** keyless fallback), district summaries (`Kalutara`, `Colombo`, `Kandy`, `Ratnapura`), dynamic weather backdrops, 6-hour forecast curve, automated basin scan trigger (`POST /api/weather/scan`), and 15 km nearby public alert checks.
- **Live Incident Feed & Global Search** — Status/severity filters, live keyword filtering (`input` listener on `#global-search-input`), Enter-to-check weather lookup, inline media previews, and fullscreen lightbox modal.
- **Slide-Over Command Drawer**
  - **Report New Incident** — Synced with map coordinate clicks and `multipart/form-data` media uploads (`JPEG`, `PNG`, `GIF`, `MP4`, `MOV`, `AVI`) served from `/uploads`.
  - **Agency Dispatch & Status Control** — Assigns response agencies (`1`–`4`) and writes audit-logged status transitions to `status_logs`.
  - **Inter-Agency Coordination Chat** — Per-incident messaging restricted to `OFFICER`, `RESPONDER`, and `ADMIN` roles.
- **Broadcast Alerts & Test Notifications (`js/alerts.js`)** — Multi-channel (`IN_APP`, `SMS`, `EMAIL`, `ALL`) alerts with 15 km targeting, `DRY_RUN` simulation mode, live SMS (`textlk`), Gmail SMTP (`gmail_smtp`), and a single-recipient test notification panel.
- **Authentication & Registration (`js/register.js`)** — JWT login/logout/registration with inline field validation, password strength meter, and role selection (`CIVILIAN`, `RESPONDER`, `OFFICER`, `ADMIN`).
- **Light / Dark Theme & Runtime Settings** — System-aware light/dark toggle persisted under `dmeas-theme` (`js/theme-init.js`, `js/theme.js`), plus in-app settings to switch between **Live Backend API** and **Built-in Demo Simulator Mode** (`earlyalert_runtime_cfg_v1`).

---

## Tech Stack

| Layer                       | Technologies                                                                               |
| :-------------------------- | :----------------------------------------------------------------------------------------- |
| **Frontend**                | Plain HTML5, CSS3, Vanilla JavaScript (ES6+), Leaflet GIS                                  |
| **Backend**                 | Node.js, Express `^5.3.0`, `cors`, `dotenv`, `multer` `^2.5.0`                             |
| **Database**                | MariaDB 10.4.32 / MySQL (`mysql2` `^3.26.1`, InnoDB, `utf8mb4`)                            |
| **Auth & Security**         | `jsonwebtoken` `^9.0.3` (1-day JWT), `bcryptjs` `^3.0.3`                                   |
| **Notifications & Weather** | `nodemailer` `^11.3.0` (Gmail SMTP), Text.lk SMS API, WeatherAPI.com + Open-Meteo fallback |

---

## Project Structure

```text
dmeas-froentend/
├── index.html
├── README.md
├── assets/
│   ├── flood-evidence.jpg
│   └── weather-*.jpg            # clear, cloudy, fog, partly-cloudy, rain, storm
├── css/
│   ├── tokens.css               # Design tokens & variables
│   ├── theme.css                # Light / dark theme rules
│   ├── layout.css               # Shell & panel layout
│   ├── components.css           # Cards, badges, incident feed, modals
│   ├── weather-hero.css         # Weather hero & forecast curve
│   ├── alerts.css               # Broadcast & test notification styles
│   ├── register.css             # Registration modal & strength meter
│   ├── mobile.css               # Responsive layout (<= 768px)
│   └── upgrades.css             # Visual enhancements
└── js/
    ├── theme-init.js            # Early theme bootstrap (prevents flash)
    ├── theme.js                 # Light / dark switcher & map sync
    ├── config.js                # Default API URL, routes, agencies & ENUM lists
    ├── mock-data.js             # Demo simulator regions & sample incidents
    ├── api.js                   # Live fetch wrapper + simulator fallback
    ├── map.js                   # Leaflet map, layers, pins & 15 km zone
    ├── weather.js               # Weather hero & early-warning scan controls
    ├── alerts.js                # Broadcast alerts & single test notifications
    ├── register.js              # Registration modal validation & submit
    └── app.js                   # Main console controller

dmeas-backend/
├── server.js                    # Express app entry point (port 5000)
├── package.json
├── .env.example
├── test-notify.js               # Manual notification test script
├── test_api.http                # HTTP client request collection
├── config/                      # db.js, multerConfig.js
├── middleware/                  # authMiddleware.js (JWT + RBAC)
├── routes/                      # auth, disasters, dispatches, alerts, weather, messages, analytics
├── controllers/                 # Matching controller modules
├── services/                    # weatherService.js, weatherMonitor.js, notificationService.js
└── uploads/                     # Uploaded incident photos/videos
```

---

## Getting Started

### 1. Import the Database

1. Start **MariaDB / MySQL** (e.g., via XAMPP).
2. Create a database named `dmeas_db` and import `dmeas_db.sql` via phpMyAdmin or CLI:

   ```bash
   mysql -u root -p dmeas_db < dmeas_db.sql
   ```

   This creates 8 tables: `agencies`, `alerts`, `disasters`, `dispatches`, `messages`, `notification_logs`, `status_logs`, and `users`.

### 2. Configure & Start the Backend (`dmeas-backend`)

```bash
cd dmeas-backend
npm install
cp .env.example .env
npm start
```

Server starts at `http://localhost:5000` (health check: `GET /`) and launches the background weather monitor (default interval: `30` minutes, override with `WEATHER_SCAN_INTERVAL_MIN`). For auto-reload during development, run `npx nodemon server.js`.

Key `.env` variables (copy from `.env.example`):

| Variable                                                        | Default / Notes                                                                                              |
| :-------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| `PORT`                                                          | `5000`                                                                                                       |
| `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`                  | `localhost`, `root`, _(password)_, `dmeas_db`                                                                |
| `JWT_SECRET`                                                    | Secret string used to sign JWT tokens                                                                        |
| `WEATHER_API_KEY`                                               | Optional WeatherAPI.com key (Open-Meteo fallback works keyless)                                              |
| `NOTIFICATION_DRY_RUN`                                          | `true` for safe simulation; set `false` for live SMS/email sends                                             |
| `SMS_PROVIDER`, `TEXTLK_API_TOKEN`, `TEXTLK_SENDER_ID`          | `textlk`, API token, `TextLKDemo`                                                                            |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | `smtp.gmail.com`, `465`, Gmail address, **Google App Password** (required if 2FA is enabled), sender address |

### 3. Run the Frontend (`dmeas-froentend`)

Serve the folder with any static server (or open `index.html` directly):

```bash
cd dmeas-froentend
python -m http.server 5500
# or: npx serve .
```

Then open `http://localhost:5500` in your browser.

---

## Live Backend API vs. Demo Simulator Mode

By default (`js/config.js` → `simulatorEnabled: false`), the console starts in **Live Backend API Mode** pointing to `http://localhost:5000/api`.

- **Switch to Demo Simulator Mode (offline preview):** Click the **`Live Backend API`** pill in the top bar (or the gear icon on the left rail), toggle **Built-in Demo Simulator Mode ON**, and click **Save & Apply**.
- **Change API base URL or routes:** Update **Backend API Base URL** and **Endpoint Routes JSON** in settings, or edit `BASE_SETTINGS` permanently in `js/config.js`.
- All authenticated requests automatically include `Authorization: Bearer <jwt_token>`.

---

## API Endpoints Overview

| Endpoint                        |     Method      | Access                          | Purpose                                                                   |
| :------------------------------ | :-------------: | :------------------------------ | :------------------------------------------------------------------------ |
| `/`                             |      `GET`      | Public                          | API health check                                                          |
| `/api/auth/register`            |     `POST`      | Public                          | Register user (`full_name`, `email`, `password`, `phone_number` required) |
| `/api/auth/login`               |     `POST`      | Public                          | Sign in & receive JWT                                                     |
| `/api/auth/profile`             |      `GET`      | JWT                             | Fetch logged-in user profile                                              |
| `/api/disasters`                |      `GET`      | Public                          | List incidents (supports `?status=` and `?category=`)                     |
| `/api/disasters/:id`            |      `GET`      | Public                          | Get single incident details                                               |
| `/api/disasters`                |     `POST`      | JWT                             | Report incident (`multipart/form-data`, optional `media` file)            |
| `/api/disasters/:id/status`     |     `PATCH`     | `OFFICER`, `RESPONDER`, `ADMIN` | Update lifecycle status                                                   |
| `/api/disasters/:id`            |    `DELETE`     | Public _(add auth before prod)_ | Delete incident & linked alerts                                           |
| `/api/dispatches`               |     `POST`      | `OFFICER`, `ADMIN`              | Dispatch agency unit & set status to `DISPATCHED`                         |
| `/api/dispatches/:id/status`    | `PATCH` / `PUT` | `OFFICER`, `ADMIN`              | Update status via dispatch controller                                     |
| `/api/alerts`                   |      `GET`      | Public                          | Get active public alerts                                                  |
| `/api/alerts`                   |     `POST`      | `OFFICER`, `ADMIN`              | Broadcast alert (`IN_APP`, `SMS`, `EMAIL`, `ALL`)                         |
| `/api/alerts/test-notification` |     `POST`      | `OFFICER`, `ADMIN`              | Send single test SMS or email                                             |
| `/api/weather?city=Gampaha`     |      `GET`      | Public                          | City forecast & current weather                                           |
| `/api/weather/districts`        |      `GET`      | Public                          | District summaries (`Kalutara`, `Colombo`, `Kandy`, `Ratnapura`)          |
| `/api/weather/scan`             |     `POST`      | Public                          | Trigger early-warning scan (supports `?demo=true`)                        |
| `/api/weather/warnings/:id`     |    `DELETE`     | Public _(add auth before prod)_ | Delete automated warning & linked alerts/logs                             |
| `/api/messages/:disasterId`     |      `GET`      | `OFFICER`, `RESPONDER`, `ADMIN` | Load incident chat messages                                               |
| `/api/messages`                 |     `POST`      | `OFFICER`, `RESPONDER`, `ADMIN` | Send inter-agency message                                                 |
| `/api/analytics`                |      `GET`      | Public                          | Dashboard KPI & chart stats                                               |
| `/uploads/<filename>`           |      `GET`      | Public                          | Serve uploaded incident media                                             |

---

## Database Schema Alignment (`dmeas_db.sql`)

Keep frontend dropdowns in `js/config.js` synced with these exact database values:

- **Seeded Agencies (`agencies.agency_id`):**
  1. `Sri Lanka Police Emergency` (`POLICE`, `119`, Colombo)
  2. `Fire & Rescue Department` (`FIRE_RESCUE`, `110`, Colombo)
  3. `Disaster Management Centre (DMC)` (`DMC`, `117`, Gampaha)
  4. `National Hospital Ambulance Service` (`HOSPITAL`, `1990`, Kandy)
- **`disasters.category`:** `FLOOD`, `LANDSLIDE`, `FIRE`, `STORM`, `INDUSTRIAL`, `ROAD_EMERGENCY`
- **`disasters.severity`:** `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`
- **`disasters.current_status`:** `REPORTED`, `UNDER_INVESTIGATION`, `DISPATCHED`, `AREA_EVACUATED`, `UNDER_CONTROL`, `CLOSED`
- **`users.role`:** `CIVILIAN`, `RESPONDER`, `OFFICER`, `ADMIN`
- **`users.phone_number`:** `NOT NULL` (required for registration)

---

## Testing & Submission Notes

- Use `NOTIFICATION_DRY_RUN=true` while testing alerts to log `DRY_RUN` entries in `notification_logs` without consuming SMS credits.
- Backend request samples live in `dmeas-backend/test_api.http` and notification tests in `dmeas-backend/test-notify.js`.
- Seeded demo accounts in `dmeas_db.sql` must contain valid 60-character `$2b$10$...` bcrypt password hashes (replace any placeholder before testing login).
- **Security checklist before submitting or pushing to Git:** exclude `dmeas-backend/.env` and `dmeas-backend/node_modules/`, and mask real email addresses, phone numbers, and full password hashes in report screenshots or exported documentation.
