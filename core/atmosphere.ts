// Keep manual choices separate from the resolved scene. Weather never
// overwrites a chosen landscape, a custom wallpaper or a person's accent.
export type SceneMode = "fixed" | "time" | "weather" | "photo";
export type City = { name: string; area: string; lat: number; lon: number };
export type Day = {
  time: number;
  code: number;
  low: number;
  high: number;
  sunrise: number | null;
  sunset: number | null;
  rain: number | null;
};
export type Forecast = {
  updated: number;
  zone: string;
  degrees: number;
  code: number;
  daylight: boolean;
  days: Day[];
};
export type Weather = { city: City; forecast?: Forecast; failedAt?: number };
export const weatherInterval = 30 * 60_000;
export const usableInterval = 3 * 60 * 60_000;
export const retryInterval = 5 * 60_000;
export const palettes = {
  sakura: {
    label: "Sakura",
    base: "#100b18",
    soft: "#23192f",
    accent: "#9b52d3",
  },
  luar: { label: "Luar", base: "#090e20", soft: "#172544", accent: "#4562be" },
  solar: { label: "Céu", base: "#0c1729", soft: "#172d48", accent: "#1469b3" },
  garoa: {
    label: "Garoa",
    base: "#0d1921",
    soft: "#1a303e",
    accent: "#196981",
  },
  neon: { label: "Neon", base: "#140b23", soft: "#2d173d", accent: "#a53c99" },
  grafite: {
    label: "Grafite",
    base: "#101116",
    soft: "#24262f",
    accent: "#646580",
  },
};
export type Tone = keyof typeof palettes;
// The native frame keeps its base during a live weather transition. Only
// the highlights, controls, wallpaper and raised surfaces change with it.
export function menuBase(tone: Tone, automatic: boolean, black = false) {
  return black ? "#000000" : palettes[automatic ? "sakura" : tone].base;
}
export function toneFor(scene: number): Tone {
  return scene === 4
    ? "luar"
    : scene === 5
      ? "solar"
      : scene === 6
        ? "garoa"
        : scene === 7
          ? "neon"
          : scene === 8
            ? "grafite"
            : "sakura";
}
export const storm = (code: number) => code >= 95;
export const wet = (code: number) =>
  (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || storm(code);
export const snow = (code: number) =>
  (code >= 71 && code <= 77) || code === 85 || code === 86;
export function condition(code: number, day = true) {
  if (storm(code)) return "Trovoadas";
  if (snow(code)) return "Neve";
  if (wet(code))
    return code <= 57 ? "Garoa" : code >= 80 ? "Pancadas de chuva" : "Chuva";
  if (code === 45 || code === 48) return "Neblina";
  if (code === 3) return "Nublado";
  if (code === 2) return "Parcialmente nublado";
  return day ? "Ensolarado" : "Céu limpo";
}
function isNumber(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}
export function isCity(value: unknown): value is City {
  const city = value as City;
  return (
    !!city &&
    typeof city.name === "string" &&
    !!city.name &&
    city.name.length <= 120 &&
    typeof city.area === "string" &&
    city.area.length <= 200 &&
    isNumber(city.lat, -90, 90) &&
    isNumber(city.lon, -180, 180)
  );
}
export function cityResults(data: unknown) {
  const rows = (data as { results?: unknown })?.results;
  const result: City[] = [];
  if (!Array.isArray(rows)) return result;
  for (const item of rows.slice(0, 8)) {
    if (
      !item ||
      !isNumber(item.latitude, -90, 90) ||
      !isNumber(item.longitude, -180, 180)
    )
      continue;
    const area = [item.admin1, item.country]
      .filter((x) => typeof x === "string" && x !== item.name)
      .join(" · ");
    const city = {
      name: item.name,
      area,
      lat: Number(item.latitude.toFixed(2)),
      lon: Number(item.longitude.toFixed(2)),
    };
    if (isCity(city)) result.push(city);
  }
  return result;
}
export function parseForecast(data: unknown, now = Date.now()): Forecast {
  const response = data as Record<string, unknown>;
  const current = response?.current as Record<string, unknown>;
  const daily = response?.daily as Record<string, unknown[]>;
  const zone = response?.timezone;
  const field = (name: string, i: number, min: number, max: number) => {
    const v = daily?.[name]?.[i];
    if (!isNumber(v, min, max)) throw Error("Previsão incompleta.");
    return v;
  };
  if (
    !current ||
    !isNumber(current.temperature_2m, -100, 75) ||
    !isNumber(current.weather_code, 0, 99) ||
    (current.is_day !== 0 && current.is_day !== 1) ||
    typeof zone !== "string" ||
    !zone ||
    !Array.isArray(daily?.time) ||
    daily.time.length < 3
  )
    throw Error("Não foi possível ler a previsão.");
  new Intl.DateTimeFormat("pt-BR", { timeZone: zone });
  const days = daily.time.slice(0, 5).map((_, i) => {
    const stamp = (name: string) =>
      daily[name]?.[i] == null ? null : field(name, i, 1, 1e10) * 1000;
    return {
      time: field("time", i, 1, 1e10) * 1000,
      code: field("weather_code", i, 0, 99),
      low: Math.round(field("temperature_2m_min", i, -100, 75)),
      high: Math.round(field("temperature_2m_max", i, -100, 75)),
      sunrise: stamp("sunrise"),
      sunset: stamp("sunset"),
      rain:
        daily.precipitation_probability_max?.[i] == null
          ? null
          : field("precipitation_probability_max", i, 0, 100),
    };
  });
  return {
    updated: now,
    zone,
    days,
    code: current.weather_code,
    degrees: Math.round(current.temperature_2m),
    daylight: current.is_day === 1,
  };
}
export function recent(
  f: Forecast | undefined,
  now = Date.now(),
): f is Forecast {
  return (
    !!f &&
    now >= f.updated &&
    now - f.updated < usableInterval &&
    Array.isArray(f.days)
  );
}
export function daylightAt(f: Forecast, now: number) {
  const day = f.days.filter((d) => d.time <= now).at(-1);
  return day?.sunrise && day?.sunset
    ? now >= day.sunrise && now < day.sunset
    : f.daylight;
}
export function resolveScene(
  mode: SceneMode,
  manual: number,
  f?: Forecast,
  now = Date.now(),
) {
  if (mode === "fixed" || mode === "photo") return manual;
  if (mode === "weather" && recent(f, now)) {
    const day = daylightAt(f, now);
    if (wet(f.code)) return day ? 6 : 7;
    if (!day) return 4;
    if (f.code === 3 || f.code === 45 || f.code === 48 || snow(f.code))
      return 8;
    const today = f.days.filter((d) => d.time <= now).at(-1);
    if (today?.sunset && today.sunset - now <= 50 * 60_000) return 3;
    return 5;
  }
  const hour = new Date(now).getHours();
  return hour < 6 || hour >= 19 ? 4 : hour >= 17 || hour === 6 ? 3 : 5;
}
export function resolveTone(
  mode: SceneMode,
  scene: number,
  chosen: string,
): Tone {
  return chosen !== "auto" && Object.hasOwn(palettes, chosen)
    ? (chosen as Tone)
    : toneFor(mode === "photo" ? 3 : scene);
}
