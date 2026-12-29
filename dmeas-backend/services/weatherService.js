// dmeas-backend/services/weatherService.js
// Unified live weather: WeatherAPI.com primary + Open-Meteo keyless fallback

const CITY_COORDS = {
  Gampaha: { lat: 7.0917, lng: 79.9997 },
  Colombo: { lat: 6.9267, lng: 79.8606 },
  Kalutara: { lat: 6.5869, lng: 79.9603 },
  Kandy: { lat: 7.2931, lng: 80.635 },
  Ratnapura: { lat: 6.6667, lng: 80.4003 },
  Galle: { lat: 6.0328, lng: 80.2156 },
};

const DEFAULT_DISTRICTS = ["Kalutara", "Colombo", "Kandy", "Ratnapura"];

const WMO_LABELS = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Heavy drizzle",
  61: "Light rain",
  63: "Moderate rain",
  65: "Heavy rain",
  80: "Light rain showers",
  81: "Rain showers",
  82: "Heavy rain showers",
  95: "Thunderstorm",
  96: "Thunderstorm with slight hail",
  97: "Heavy thunderstorm",
  99: "Thunderstorm with heavy hail",
};

const CACHE_TTL_PRIMARY_MS = 2 * 60 * 1000;
const CACHE_TTL_FALLBACK_MS = 5 * 60 * 1000;
const cache = new Map();

function mapScene(conditionText = "", wmoCode = null) {
  const c = String(conditionText).toLowerCase();
  if (wmoCode >= 95 || /thunder|storm|lightning|squall/.test(c)) return "storm";
  if (
    (wmoCode >= 51 && wmoCode <= 67) ||
    (wmoCode >= 80 && wmoCode <= 82) ||
    /rain|shower|drizzle|torrential/.test(c)
  ) {
    return "rain";
  }
  if (wmoCode === 45 || wmoCode === 48 || /fog|mist|haze/.test(c)) return "fog";
  if (
    wmoCode === 1 ||
    wmoCode === 2 ||
    /partly|mostly cloudy|scattered/.test(c)
  ) {
    return "partly-cloudy";
  }
  if (wmoCode === 3 || /overcast|cloud/.test(c)) return "cloudy";
  return "clear";
}

function computeRisk(rainMm = 0, rainProb = 0, windKmh = 0, scene = "clear") {
  let score = 0;
  if (scene === "storm" || rainMm >= 10) score += 50;
  else if (rainMm >= 4 || scene === "rain") score += 28;
  else if (rainMm >= 1) score += 16;

  score += Math.round((Number(rainProb) || 0) * 0.25);
  if (windKmh >= 40) score += 25;
  else if (windKmh >= 25) score += 12;

  score = Math.min(100, Math.max(0, score));
  const level =
    score >= 75
      ? "DANGEROUS"
      : score >= 50
        ? "ELEVATED"
        : score >= 25
          ? "MODERATE"
          : "LOW";

  return { score, level };
}

function buildAdvice(level, scene) {
  if (level === "DANGEROUS") {
    return "Severe weather risk detected. Avoid low-lying flood zones and stay indoors.";
  }
  if (scene === "storm") {
    return "Thunderstorm activity nearby. Unplug sensitive devices and limit open-area travel.";
  }
  if (level === "ELEVATED" || scene === "rain") {
    return "Wet roads and reduced visibility possible. Monitor local drainage and landslide alerts.";
  }
  if (scene === "fog") {
    return "Reduced visibility across hills and roads. Use low-beam headlights when traveling.";
  }
  return "Conditions are stable. Continue monitoring hourly telemetry updates.";
}

async function fetchFromWeatherAPI(cityName, apiKey) {
  const url =
    `https://api.weatherapi.com/v1/forecast.json?key=${encodeURIComponent(apiKey)}` +
    `&q=${encodeURIComponent(cityName)}&days=2&aqi=no&alerts=yes`;

  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new Error(data.error?.message || `WeatherAPI HTTP ${res.status}`);
  }

  const loc = data.location;
  const cur = data.current;
  const today = data.forecast.forecastday[0];
  const allHours = [
    ...(data.forecast.forecastday[0]?.hour || []),
    ...(data.forecast.forecastday[1]?.hour || []),
  ];

  const foundIdx = allHours.findIndex(
    (h) => h.time_epoch >= cur.last_updated_epoch,
  );
  const startIdx = foundIdx >= 0 ? foundIdx : Math.max(0, allHours.length - 6);

  const hourly = allHours.slice(startIdx, startIdx + 6).map((h) => {
    const cond = h.condition?.text || "Cloudy";
    const scene = mapScene(cond);
    const risk = computeRisk(h.precip_mm, h.chance_of_rain, h.wind_kph, scene);
    return {
      time: h.time.slice(11, 16),
      tempC: h.temp_c,
      feelsLikeC: h.feelslike_c,
      humidity: h.humidity,
      rainMm: h.precip_mm,
      rainProb: Number(h.chance_of_rain || 0),
      windKmh: h.wind_kph,
      condition: cond,
      scene,
      riskScore: risk.score,
      riskLevel: risk.level,
    };
  });

  const condition = cur.condition?.text || "Cloudy";
  const scene = mapScene(condition);
  const rainProb = hourly[0]?.rainProb ?? 0;
  const risk = computeRisk(cur.precip_mm, rainProb, cur.wind_kph, scene);

  return {
    location: `${loc.name}, ${loc.country}`,
    city: loc.name,
    lat: loc.lat,
    lng: loc.lon,
    updatedAt: cur.last_updated,
    fetchedAt: new Date().toISOString(),
    dataSource: "WeatherAPI (Live)",
    scene,
    advice: buildAdvice(risk.level, scene),
    current: {
      tempC: cur.temp_c,
      feelsLikeC: cur.feelslike_c,
      highC: today?.day?.maxtemp_c ?? cur.temp_c,
      lowC: today?.day?.mintemp_c ?? cur.temp_c,
      humidity: cur.humidity,
      windKmh: cur.wind_kph,
      pressureMb: cur.pressure_mb,
      uv: cur.uv,
      rainMm: cur.precip_mm,
      rainProb,
      isDay: cur.is_day === 1,
      condition,
      scene,
      riskScore: risk.score,
      riskLevel: risk.level,
    },
    hourly,
    alerts: data.alerts?.alert || [],
  };
}

async function resolveCoordsOpenMeteo(cityName) {
  const preset = Object.keys(CITY_COORDS).find(
    (k) =>
      k.toLowerCase() ===
      String(cityName || "")
        .trim()
        .toLowerCase(),
  );
  if (preset) return { name: preset, ...CITY_COORDS[preset] };

  const geoUrl = new URL("https://geocoding-api.open-meteo.com/v1/search");
  geoUrl.searchParams.set("name", cityName);
  geoUrl.searchParams.set("count", "1");
  geoUrl.searchParams.set("countryCode", "LK");
  geoUrl.searchParams.set("format", "json");

  const res = await fetch(geoUrl);
  if (!res.ok) throw new Error(`Geocoding HTTP ${res.status}`);
  const data = await res.json();
  if (!data.results?.length) throw new Error(`Location not found: ${cityName}`);

  return {
    name: data.results[0].name,
    lat: data.results[0].latitude,
    lng: data.results[0].longitude,
  };
}

async function fetchFromOpenMeteo(cityName, fallbackReason = null) {
  const { name, lat, lng } = await resolveCoordsOpenMeteo(cityName);
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lng));
  url.searchParams.set(
    "current",
    "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,pressure_msl,weather_code,wind_speed_10m,is_day",
  );
  url.searchParams.set(
    "hourly",
    "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m",
  );
  url.searchParams.set(
    "daily",
    "temperature_2m_max,temperature_2m_min,uv_index_max",
  );
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("forecast_days", "2");

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const data = await res.json();

  const cur = data.current;
  const hourPrefix = cur.time.slice(0, 13);
  const foundIdx = data.hourly.time.findIndex(
    (t) => t.slice(0, 13) >= hourPrefix,
  );
  const startIdx = foundIdx >= 0 ? foundIdx : 0;

  const hourly = data.hourly.time.slice(startIdx, startIdx + 6).map((t, i) => {
    const idx = startIdx + i;
    const code = data.hourly.weather_code[idx];
    const cond = WMO_LABELS[code] || "Cloudy";
    const scene = mapScene(cond, code);
    const rainMm = data.hourly.precipitation[idx] ?? 0;
    const rainProb = data.hourly.precipitation_probability[idx] ?? 0;
    const windKmh = data.hourly.wind_speed_10m[idx] ?? 0;
    const risk = computeRisk(rainMm, rainProb, windKmh, scene);

    return {
      time: t.slice(11, 16),
      tempC: data.hourly.temperature_2m[idx],
      feelsLikeC: data.hourly.apparent_temperature[idx],
      humidity: data.hourly.relative_humidity_2m[idx],
      rainMm,
      rainProb,
      windKmh,
      condition: cond,
      scene,
      riskScore: risk.score,
      riskLevel: risk.level,
    };
  });

  const condition = WMO_LABELS[cur.weather_code] || "Cloudy";
  const scene = mapScene(condition, cur.weather_code);
  const rainProb = hourly[0]?.rainProb ?? 0;
  const risk = computeRisk(
    cur.precipitation ?? 0,
    rainProb,
    cur.wind_speed_10m ?? 0,
    scene,
  );

  return {
    location: `${name}, Sri Lanka`,
    city: name,
    lat,
    lng,
    updatedAt: cur.time.replace("T", " "),
    fetchedAt: new Date().toISOString(),
    dataSource: fallbackReason ? "Open-Meteo (Fallback)" : "Open-Meteo (Live)",
    fallbackReason,
    scene,
    advice: buildAdvice(risk.level, scene),
    current: {
      tempC: cur.temperature_2m,
      feelsLikeC: cur.apparent_temperature,
      highC: data.daily.temperature_2m_max[0],
      lowC: data.daily.temperature_2m_min[0],
      humidity: cur.relative_humidity_2m,
      windKmh: cur.wind_speed_10m,
      pressureMb: cur.pressure_msl,
      uv: data.daily.uv_index_max?.[0] ?? null,
      rainMm: cur.precipitation,
      rainProb,
      isDay: cur.is_day === 1,
      condition,
      scene,
      riskScore: risk.score,
      riskLevel: risk.level,
    },
    hourly,
    alerts: [],
  };
}

async function getWeatherForCity(cityName = "Gampaha") {
  const cleanCity = String(cityName || "Gampaha").trim() || "Gampaha";
  const key = cleanCity.toLowerCase();
  const cached = cache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.payload;
  }

  const apiKey = (process.env.WEATHER_API_KEY || "").trim();
  let payload;

  if (apiKey) {
    try {
      payload = await fetchFromWeatherAPI(cleanCity, apiKey);
      cache.set(key, { payload, expiresAt: Date.now() + CACHE_TTL_PRIMARY_MS });
      return payload;
    } catch (err) {
      console.warn(
        `[WeatherService] WeatherAPI failed for "${cleanCity}": ${err.message}. Falling back to Open-Meteo.`,
      );
      payload = await fetchFromOpenMeteo(cleanCity, err.message);
      cache.set(key, {
        payload,
        expiresAt: Date.now() + CACHE_TTL_FALLBACK_MS,
      });
      return payload;
    }
  }

  payload = await fetchFromOpenMeteo(
    cleanCity,
    "WEATHER_API_KEY not configured",
  );
  cache.set(key, { payload, expiresAt: Date.now() + CACHE_TTL_FALLBACK_MS });
  return payload;
}

async function getDistrictSummaries(names = DEFAULT_DISTRICTS) {
  const settled = await Promise.allSettled(
    names.map((city) => getWeatherForCity(city)),
  );
  return settled
    .filter((item) => item.status === "fulfilled")
    .map((item) => item.value);
}

module.exports = {
  getWeatherForCity,
  getDistrictSummaries,
  CITY_COORDS,
  DEFAULT_DISTRICTS,
};
