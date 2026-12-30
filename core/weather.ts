import {
  cityResults,
  isCity,
  parseForecast,
  retryInterval,
  weatherInterval,
  type City,
  type Weather,
} from "./atmosphere";

export const weatherKey = "orlaWeather";
const lock = "orla-forecast";
const provider = "https://api.open-meteo.com/v1/forecast";
const geocoder = "https://geocoding-api.open-meteo.com/v1/search";
async function request(
  base: typeof provider | typeof geocoder,
  values: Record<string, string>,
  signal?: AbortSignal,
) {
  const url = new URL(base);
  url.search = new URLSearchParams(values).toString();
  const deadline = AbortSignal.timeout(9000);
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([deadline, signal]) : deadline,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) throw Error("Serviço de previsão indisponível.");
  return response.json();
}
export async function searchCities(query: string, signal?: AbortSignal) {
  const name = query.trim();
  if (name.length < 2 || name.length > 80)
    throw Error("Confira o nome da cidade.");
  return cityResults(
    await request(
      geocoder,
      { name, language: "pt", format: "json", count: "6" },
      signal,
    ),
  );
}
export async function readWeather(): Promise<Weather | undefined> {
  const data = (await chrome.storage.local.get(weatherKey))[weatherKey] as
    Weather | undefined;
  if (data && isCity(data.city)) return data;
}
export async function selectCity(city?: City) {
  if (city && !isCity(city)) throw Error("Cidade indisponível.");
  await navigator.locks.request("orla-city", async () => {
    if (city) await chrome.storage.local.set({ [weatherKey]: { city } });
    else await chrome.storage.local.remove(weatherKey);
  });
}
// All visible windows share one cache. Re-check the city after the request
// so disabling weather or selecting a new location always wins.
export async function updateWeather(force = false) {
  return navigator.locks.request(lock, async () => {
    const current = await readWeather();
    if (!current) return;
    const now = Date.now();
    const age = now - (current.forecast?.updated || 0);
    const sinceError = now - (current.failedAt || 0);
    if (
      !force &&
      ((age >= 0 && age < weatherInterval) ||
        (sinceError >= 0 && sinceError < retryInterval))
    )
      return;
    const { city } = current;
    let next: Weather;
    try {
      const data = await request(provider, {
        latitude: String(city.lat),
        longitude: String(city.lon),
        timezone: "auto",
        timeformat: "unixtime",
        current: "temperature_2m,weather_code,is_day",
        daily:
          "weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max,sunrise,sunset",
        forecast_days: "5",
      });
      next = { city, forecast: parseForecast(data) };
    } catch {
      next = { ...current, failedAt: Date.now() };
    }
    await navigator.locks.request("orla-city", async () => {
      const latest = await readWeather();
      if (JSON.stringify(latest?.city) === JSON.stringify(city))
        await chrome.storage.local.set({ [weatherKey]: next });
    });
    return next;
  });
}
