import test from "node:test";
import assert from "node:assert/strict";
import {
  cityResults,
  condition,
  daylightAt,
  parseForecast,
  recent,
  resolveScene,
  resolveTone,
  usableInterval,
} from "../core/atmosphere";
import { defaults, scenes } from "../core/settings";

const midday = new Date(2026, 6, 13, 12, 0, 0, 0).getTime();
const hour = 3600_000;
function forecast(code: number = 0) {
  const days = [0, 1, 2, 3, 4];
  return {
    current: { temperature_2m: 21.6, weather_code: code, is_day: 1 },
    timezone: "America/Sao_Paulo",
    daily: {
      time: days.map((d) => (midday + (24 * d - 12) * hour) / 1000),
      weather_code: days.map(() => code),
      temperature_2m_min: days.map(() => 11.8),
      temperature_2m_max: days.map(() => 24.2),
      sunrise: days.map((d) => (midday + (24 * d - 6) * hour) / 1000),
      sunset: days.map((d) => (midday + (24 * d + 6) * hour) / 1000),
      precipitation_probability_max: days.map(() => 63),
    },
  };
}
test("mantém a preferência manual, a imagem local e os índices de versões anteriores", () => {
  assert.equal(defaults.sceneMode, "fixed");
  assert.equal(scenes[3].label, "Sakura");
  assert.equal(scenes[4].label, "Luar");
  const rain = parseForecast(forecast(61), midday);
  for (const mode of ["fixed", "photo"] as const) {
    for (const i of scenes.keys())
      assert.equal(resolveScene(mode, i, rain, midday), i);
  }
  assert.equal(resolveTone("photo", 5, "auto"), "sakura");
  assert.equal(resolveTone("weather", 6, "auto"), "garoa");
  assert.equal(resolveTone("weather", 7, "grafite"), "grafite");
});
test("as cenas acompanham a cidade e mudam na hora exata do pôr do sol", () => {
  for (const code of [0, 1, 51, 61, 67, 80, 82, 95, 99]) {
    const wet = code >= 51;
    const evening = midday + 6 * hour;
    const obs = parseForecast(forecast(code), evening - hour);
    assert.equal(daylightAt(obs, evening - 1), true);
    assert.equal(daylightAt(obs, evening), false);
    for (const [when, index] of [
      [evening - hour, wet ? 6 : 5],
      [evening - 45 * 60000, wet ? 6 : 3],
      [evening, wet ? 7 : 4],
    ]) {
      assert.equal(resolveScene("weather", 0, obs, when), index);
    }
    const morning = parseForecast(forecast(code), midday - 7 * hour);
    assert.equal(
      resolveScene("weather", 3, morning, midday - 6 * hour),
      wet ? 6 : 5,
    );
  }
  assert.equal(condition(95), "Trovoadas");
  for (const code of [3, 45, 48, 73])
    assert.equal(
      resolveScene("weather", 3, parseForecast(forecast(code), midday), midday),
      8,
    );
  assert.equal(condition(0, false), "Céu limpo");
});
test("previsão antiga e indisponibilidade retornam ao relógio local", () => {
  const old = parseForecast(forecast(61), midday - usableInterval);
  assert.equal(recent(old, midday), false);
  assert.equal(resolveScene("weather", 3, old, midday), 5);
  assert.equal(resolveScene("time", 0, undefined, midday + 5 * hour), 3);
  assert.equal(resolveScene("time", 0, undefined, midday + 8 * hour), 4);
  assert.equal(resolveScene("weather", 0, undefined, midday - 10 * hour), 4);
  assert.equal(resolveScene("time", 0, undefined, midday - 5 * hour), 5);
});
test("o geocodificador limita a precisão, e dados incompletos não viram clima válido", () => {
  const result = cityResults({
    results: [
      null,
      { name: "Fora", latitude: 91, longitude: 0 },
      {
        name: "Fortaleza",
        admin1: "Ceará",
        country: "Brasil",
        latitude: -3.73186,
        longitude: -38.52667,
        extra: "descartar",
      },
    ],
  });
  assert.deepEqual(result, [
    { name: "Fortaleza", area: "Ceará · Brasil", lat: -3.73, lon: -38.53 },
  ]);
  const good = parseForecast(forecast());
  assert.equal(good.degrees, 22);
  assert.equal(good.days.length, 5);
  assert.equal(good.days[0].rain, 63);
  const bad = forecast();
  bad.daily.temperature_2m_min[2] = NaN;
  for (const item of [
    null,
    {},
    bad,
    { ...forecast(), timezone: "/" },
    { ...forecast(), current: { ...forecast().current, is_day: null } },
  ])
    assert.throws(() => parseForecast(item));
});
