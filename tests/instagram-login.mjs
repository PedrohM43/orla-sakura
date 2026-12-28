// The real browser applies the rules in a throwaway profile. No request,
// cookie, access token or Instagram account is needed to inspect this policy.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { browser, origin } from "./browser.mjs";
import { until } from "./until.mjs";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "orla-login-"));
const fb = "https://www.facebook.com";
const ig = "https://www.instagram.com";
const probes = [
  [fb, ig],
  [ig, fb],
  [fb, "https://other.test"],
  ["https://other.test", ig],
  ["https://m.facebook.com", ig],
  [fb, "https://instagram.com"],
  [fb, ig + ":8443"],
  [fb + ":8443", ig],
  [fb, "http://www.instagram.com"],
  ["http://www.facebook.com", ig],
  [ig, ig],
  [fb, fb],
];
const expected = (active) =>
  probes.map(([a, b], i) => (a === b || (active && i < 2) ? "allow" : "block"));
async function check(page, active) {
  const result = await page.evaluate(async (pairs) => {
    const cookies = chrome.contentSettings.cookies;
    const decisions = await Promise.all(
      pairs.map(
        async ([primaryUrl, secondaryUrl]) =>
          (await cookies.get({ primaryUrl, secondaryUrl })).setting,
      ),
    );
    return {
      decisions,
      global: (await chrome.privacy.websites.thirdPartyCookiesAllowed.get({}))
        .value,
      armed: !!(await chrome.alarms.get("orla-instagram-expire")),
      cleanup: !!(await chrome.storage.local.get("instagramLoginCleanup"))
        .instagramLoginCleanup,
    };
  }, probes);
  assert.deepEqual(result, {
    decisions: expected(active),
    global: false,
    armed: active,
    cleanup: active,
  });
}
async function open() {
  const profile = await browser({
    root,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
  });
  const { page } = profile;
  await page.waitForURL(origin + "index.html");
  await until(
    page,
    async () =>
      (await chrome.storage.session.get("started")).started &&
      (await chrome.storage.local.get("policyError")).policyError === "" &&
      !(await chrome.storage.local.get("instagramLoginCleanup"))
        .instagramLoginCleanup,
  );
  return profile;
}
// Synthetic, network-isolated pages with just a button. No account or real
// login links. Use matching origins so the actual extension sees every click.
async function fixture(ctx) {
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    const login = u.origin === ig && u.pathname === "/accounts/login/";
    const label = login ? "Log in with Facebook" : "Entrar com o Facebook";
    const body = `<!doctype html><meta charset="utf-8">
      <div role="button" tabindex="0" id="facebook"><span>${label}</span></div>
      <button id="other">Continuar</button>
      <script>
        document.querySelector("#facebook").onclick = () => {
          if (location.hash !== "#stay") setTimeout(() => location.assign("${fb}/oidc/?demo"), 100)
        }
        document.querySelector("#other").onclick = () => location.assign("${fb}/oidc/");
      </script>`;
    return route.fulfill({ contentType: "text/html; charset=utf-8", body });
  });
}
const alarm = "orla-instagram-expire";
const state = (page) =>
  page.evaluate(
    async () =>
      (await chrome.storage.session.get("instagramLogin")).instagramLogin,
  );
async function waitState(page, active, timeout = 6000) {
  await until(
    page,
    async (enabled) => {
      const session = (await chrome.storage.session.get("instagramLogin"))
        .instagramLogin;
      const cleanup = (await chrome.storage.local.get("instagramLoginCleanup"))
        .instagramLoginCleanup;
      const scheduled = await chrome.alarms.get("orla-instagram-expire");
      return enabled
        ? !!session && cleanup && !!scheduled
        : !session && !cleanup && !scheduled;
    },
    active,
    { timeout },
  );
  await check(page, active);
}
async function login(tab, path = "/") {
  await tab.bringToFront();
  await tab.goto(ig + path);
  const time = Date.now();
  await tab.locator("#facebook span").click();
  await tab.waitForURL(fb + "/oidc/?demo");
  return time;
}
let current;
try {
  current = await open();
  const { ctx, page } = current;
  await fixture(ctx);
  const tab = await ctx.newPage();
  await check(page, false);
  await tab.goto(fb + "/oidc/");
  await check(page, false);
  await tab.goto("https://other.test/");
  await tab.evaluate((site) => {
    const frame = document.createElement("iframe");
    frame.src = site;
    document.body.appendChild(frame);
  }, ig);
  await Promise.all([
    tab.waitForEvent("framenavigated", (f) => f.url() === fb + "/oidc/?demo"),
    tab.frameLocator("iframe").locator("#facebook").click(),
  ]);
  await tab.goto(fb + "/oidc/");
  await check(page, false);
  await tab.goto(ig + "/");
  await tab.locator("#other").click();
  await tab.waitForURL(fb + "/oidc/");
  await check(page, false);
  await tab.goto(ig + "/");
  await tab.locator("#facebook").evaluate((el) => el.click());
  await tab.waitForURL(fb + "/oidc/?demo");
  await check(page, false);
  for (const url of [
    "https://other.test/",
    ig + ":8443/",
    ig + "/explore/",
    "https://www.instagram.com.other.test/",
  ]) {
    await tab.goto(url);
    await tab.locator("#facebook").click();
    await tab.waitForURL(fb + "/oidc/?demo");
    await check(page, false);
  }
  await tab.goto(ig + "/#stay");
  await tab.locator("#facebook").click();
  await check(page, false);
  const unrelated = await ctx.newPage();
  await unrelated.goto(fb + "/oidc/");
  await check(page, false);
  await tab.goto(fb + "/");
  await tab.goto(fb + "/oidc/");
  await check(page, false);
  console.log(
    "OK: visita comum, script, botão diferente, origem, porta, rota e aba errada não ativam nada",
  );

  const start = await login(tab);
  await waitState(page, true);
  const lease = await state(page);
  assert.deepEqual(Object.keys(lease).sort(), ["tabId", "until"]);
  assert(lease.until >= start + 300000 && lease.until <= Date.now() + 300000);
  await tab.goto(fb + "/login.php");
  await login(unrelated);
  await check(page, true);
  assert.deepEqual(await state(page), lease);
  await unrelated.goto("https://other.test/");
  assert.deepEqual(await state(page), lease);
  await unrelated.close();
  await check(page, true);
  assert.equal(ctx.pages().length, 2);
  console.log(
    "OK: clique e navegação na mesma aba, somente dois pares HTTPS, bloqueio geral mantido",
  );

  if (process.argv.includes("--real-time")) {
    // No extension UI stays open. The worker may go idle for five minutes.
    await page.close();
    const wait = Math.max(0, lease.until - Date.now() - 3000);
    await tab.waitForTimeout(wait);
    const observer = await ctx.newPage();
    await observer.goto(origin + "index.html");
    assert.deepEqual(await state(observer), lease);
    await check(observer, true);
    await waitState(observer, false, 40000);
    assert(Date.now() >= lease.until);
    console.log(
      "OK: limite real de cinco minutos (" + (Date.now() - start) + " ms)",
    );
  } else {
    await tab.goto(ig + "/accounts/signup/");
    await until(page, async () => {
      const current = (await chrome.storage.session.get("instagramLogin"))
        .instagramLogin;
      return current && current.until <= Date.now() + 6000;
    });
    await tab.goto(ig + "/");
    await waitState(page, false, 12000);
    console.log("OK: fechamento automático após o retorno ao Instagram");
    await login(tab, "/accounts/login/");
    await waitState(page, true);
    await tab.goto("https://other.test/");
    await waitState(page, false);
    await login(tab);
    await waitState(page, true);
    await tab.close();
    await waitState(page, false);
    console.log(
      "OK: navegação para fora e fechamento da aba encerram a exceção",
    );

    const other = await ctx.newPage();
    await login(other);
    await waitState(page, true);
    const setMode = (mode) =>
      page.evaluate(async (m) => {
        const { prefs } = await chrome.storage.local.get("prefs");
        await chrome.storage.local.set({ prefs: { ...prefs, mode: m } });
      }, mode);
    await setMode("strict");
    await waitState(page, false);
    await login(other);
    await check(page, false);
    await setMode("standard");
    await login(other);
    await waitState(page, true);
    await page.evaluate(async (name) => {
      const { instagramLogin } =
        await chrome.storage.session.get("instagramLogin");
      const when = Date.now() + 800;
      await chrome.storage.session.set({
        instagramLogin: { ...instagramLogin, until: when },
      });
      await chrome.alarms.create(name, { when });
    }, alarm);
    await waitState(page, false);
    console.log("OK: modos de proteção e alarme de expiração");
    await login(other);
    await waitState(page, true);
    await ctx.close();
    current = await open();
    await waitState(current.page, false);
    console.log("OK: reinício sem reativar a exceção");
  }
} finally {
  await current?.ctx.close();
  const real = fs.realpathSync(root);
  if (
    path.dirname(real) === fs.realpathSync(os.tmpdir()) &&
    /^orla-login-[a-z0-9]{6}$/i.test(path.basename(real))
  )
    fs.rmSync(real, { recursive: true, maxRetries: 5, retryDelay: 250 });
}
