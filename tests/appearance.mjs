// Deterministic weather, privacy and photo import checks in a throwaway profile.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { browser } from "./browser.mjs";
const output = process.env.ORLA_EVIDENCE || "artifacts/appearance";
fs.mkdirSync(output, { recursive: true });
const { page, ctx } = await browser();
const btn = (name) => page.getByRole("button", { name, exact: true }).last();
const click = (name) => btn(name).click();
const shot = async (name) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({
    path: path.join(output, name + ".png"),
    animations: "disabled",
  });
};
const search = page.getByLabel("Nome da cidade");
const place = "Curitiba";
const calls = [];
let sky = 0,
  offline = false;
const day = Date.UTC(2026, 11, 29, 3) / 1000;
const at = async (h) =>
  page.clock.setFixedTime(new Date((day + h * 3600) * 1000));
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  page.setDefaultTimeout(10000);
  await ctx.route(
    /^https:\/\/(geocoding-api|api)\.open-meteo\.com\//,
    async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      calls.push(url);
      assert.equal(req.method(), "GET");
      assert(!req.headers()["cookie"] && !req.headers()["referer"]);
      if (url.pathname === "/v1/search") {
        assert.equal(url.searchParams.get("name"), place);
        return route.fulfill({
          json: {
            results: [
              {
                name: place,
                admin1: "Paraná",
                country: "Brasil",
                latitude: -25.4284,
                longitude: -49.2733,
              },
            ],
          },
        });
      }
      assert.equal(url.hostname, "api.open-meteo.com");
      assert.equal(url.pathname, "/v1/forecast");
      assert.equal(url.searchParams.get("latitude"), "-25.43");
      assert.equal(url.searchParams.get("longitude"), "-49.27");
      if (offline) return route.fulfill({ status: 503 });
      const days = [0, 1, 2, 3, 4].map((i) => day + i * 86400);
      return route.fulfill({
        json: {
          timezone: "America/Sao_Paulo",
          current: {
            weather_code: sky,
            temperature_2m: sky ? 17.1 : 25.9,
            is_day: 1,
          },
          daily: {
            time: days,
            weather_code: [sky, 2, 61, 95, 0],
            temperature_2m_min: [14, 12, 10, 11, 13],
            temperature_2m_max: [26, 23, 22, 19, 24],
            sunrise: days.map((x) => x + 3600 * 6),
            sunset: days.map((x) => x + 3600 * 19),
            precipitation_probability_max: [5, 15, 84, 92, 2],
          },
        },
      });
    },
  );
  await page.locator(".app-rail").waitFor();
  await at(11);
  await click("Editar tema");
  assert.equal(
    await page
      .locator(".app-rail")
      .evaluate((e) => getComputedStyle(e).backgroundColor),
    await page
      .locator("dialog")
      .evaluate((e) => getComputedStyle(e).backgroundColor),
  );
  await click("Céu");
  await page.locator('[data-tone="solar"]').waitFor();
  assert.equal(
    await page
      .locator(".app-rail")
      .evaluate((e) => getComputedStyle(e).backgroundColor),
    "rgb(12, 23, 41)",
  );
  await page.getByRole("switch", { name: "Combinar com o fundo" }).click();
  await click("Horário");
  await page.locator(".scenery.scene5").waitFor();
  await click("Clima");
  await search.fill(place);
  await page.waitForTimeout(230);
  assert.equal(calls.length, 0, "typing a city must not contact the geocoder");
  await click("Buscar cidade");
  await page.locator(".city-result").first().click();
  await page.locator(".day-forecast").first().waitFor();
  assert.equal(await page.locator(".day-forecast").count(), 5);
  assert.equal(calls.length, 2);
  assert.equal(
    await page
      .locator(".sky-editor .degrees")
      .innerText()
      .then((x) => x.includes("26°")),
    true,
  );
  await shot("previsao-exemplo");
  await click("Fechar");
  await shot("sol");
  await page.reload();
  await page.locator(".scenery.scene5").waitFor();
  await page.locator(".weather-chip b").waitFor();
  assert.equal(calls.length, 2, "a reload uses the saved forecast");
  for (const [hour, weather, scene, name] of [
    [12, 3, 8, "nublado"],
    [13, 61, 6, "chuva-dia"],
    [18.5, 0, 3, "entardecer"],
    [21, 0, 4, "noite"],
    [22, 95, 7, "chuva-noite"],
  ]) {
    await at(hour);
    sky = weather;
    await click("Previsão do tempo");
    const n = calls.length;
    await click("Atualizar previsão");
    await page.waitForFunction(
      ({ hour, day, sky }) =>
        chrome.storage.local
          .get("orlaWeather")
          .then(
            ({ orlaWeather: w }) =>
              w?.forecast?.updated === (day + hour * 3600) * 1000 &&
              w.forecast.code === sky,
          ),
      { hour, day, sky },
    );
    await page.locator(".scenery.scene" + scene).waitFor();
    assert.equal(calls.length, n + 1);
    await click("Fechar");
    await shot(name);
  }
  offline = true;
  await click("Previsão do tempo");
  await click("Atualizar previsão");
  await page.getByText(/Exibindo a última previsão/).waitFor();
  assert.equal(await page.locator(".day-forecast").count(), 5);
  await click("Desativar previsão e apagar cidade");
  await search.waitFor();
  assert.equal(
    await page.evaluate(async () =>
      Object.hasOwn(
        await chrome.storage.local.get("orlaWeather"),
        "orlaWeather",
      ),
    ),
    false,
  );
  const total = calls.length;
  await click("Fechar");
  await click("Trocar papel de parede");
  await shot("galeria");
  const input = page.locator(".wall-editor input[type=file]");
  await input.setInputFiles({
    name: "unsafe.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("<svg/>"),
  });
  await page.locator(".wall-editor [role=alert]").waitFor();
  await input.setInputFiles(
    fileURLToPath(new URL("../assets/solar.png", import.meta.url)),
  );
  await page.locator(".custom-wall").waitFor();
  await click("Fechar");
  await page.reload();
  await page.locator(".custom-wall .scenery").waitFor();
  assert.match(
    await page.locator(".scenery").evaluate((e) => e.style.backgroundImage),
    /^url\("blob:chrome-extension:/,
  );
  const prefs = await page.evaluate(async () =>
    JSON.stringify((await chrome.storage.local.get("prefs")).prefs),
  );
  assert.ok(
    !prefs.includes("base64") &&
      !prefs.includes("solar.png") &&
      !prefs.includes(place),
  );
  await click("Editar tema");
  await click("Horário");
  await page.locator(".custom-wall").waitFor({ state: "detached" });
  await click("Manual");
  await page.locator(".custom-wall").waitFor();
  await click("Fechar");
  await click("Trocar papel de parede");
  await click("Remover minha imagem");
  await page.locator(".custom-wall").waitFor({ state: "detached" });
  await click("Sakura");
  await click("Fechar");
  for (const [width, height] of [
    [390, 460],
    [480, 610],
    [800, 550],
    [950, 990],
    [1366, 768],
    [1920, 980],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(110);
    const boxes = await page.evaluate(() =>
      [...document.querySelectorAll("header button,footer button")]
        .filter((e) => e.offsetWidth)
        .map((e) => {
          const r = e.getBoundingClientRect();
          return [
            r.left,
            r.right,
            r.top,
            r.bottom,
            e.getAttribute("aria-label") || e.title || e.innerText,
          ];
        }),
    );
    for (const [i, b] of boxes.entries()) {
      assert(
        b[0] >= 0 && b[1] <= width + 1 && b[3] <= height + 1,
        JSON.stringify([width, b]),
      );
      for (const a of boxes.slice(0, i))
        assert(
          a[1] <= b[0] + 1 ||
            b[1] <= a[0] + 1 ||
            a[3] <= b[2] + 1 ||
            b[3] <= a[2] + 1,
          JSON.stringify([width, a, b]),
        );
    }
    for (const name of [
      "Editar tema",
      "Trocar papel de parede",
      "Previsão do tempo",
      "Personalizar",
    ])
      assert(await btn(name).isVisible(), name + " " + width);
    if (width === 390) await shot("compacta");
  }
  assert.equal(calls.length, total);
  assert.deepEqual(errors, []);
  console.log(
    "OK fundos por horário e clima, 5 dias, troca de cor, funcionamento offline, privacidade, imagem local e 6 tamanhos.",
  );
} catch (error) {
  await shot("falha");
  throw error;
} finally {
  await ctx.close();
}
