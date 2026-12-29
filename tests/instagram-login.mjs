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
  // Only in this temporary profile, opt in to observing incognito policy.
  // Restart after changing access: an unpacked extension can be unloaded.
  const privateProbe = process.argv.includes("--private");
  if (privateProbe) {
    const config = await current.ctx.newPage();
    await config.goto("chrome://extensions/?id=" + new URL(origin).hostname);
    await config.locator("#allow-incognito").click();
    await config.waitForTimeout(900);
    await current.ctx.close();
    current = await open();
  }
  const { ctx, page } = current;
  const privateWindow = privateProbe
    ? await page.evaluate(async () => {
        const allowed = await new Promise((resolve) =>
          chrome.extension.isAllowedIncognitoAccess(resolve),
        );
        if (!allowed)
          throw Error(
            "Permissão de observação indisponível no perfil de teste.",
          );
        return (
          await chrome.windows.create({
            incognito: true,
            focused: false,
            url: "about:blank",
          })
        )?.id;
      })
    : undefined;
  const verifyPrivate = async (active) => {
    if (!privateProbe) return;
    assert(Number.isInteger(privateWindow));
    const decisions = await page.evaluate(
      (pairs) =>
        Promise.all(
          pairs.map(
            async ([primaryUrl, secondaryUrl]) =>
              (
                await chrome.contentSettings.cookies.get({
                  incognito: true,
                  primaryUrl,
                  secondaryUrl,
                })
              ).setting,
          ),
        ),
      probes,
    );
    assert.deepEqual(decisions, expected(active));
  };
  await verifyPrivate(false);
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
  await verifyPrivate(true);
  const [lease] = await state(page);
  assert.deepEqual(Object.keys(lease).sort(), ["tabId", "until"]);
  assert(lease.until >= start + 300000 && lease.until <= Date.now() + 300000);
  await tab.goto(fb + "/login.php");
  await until(
    page,
    async () =>
      (await chrome.storage.local.get("instagramNoticeSeen"))
        .instagramNoticeSeen === true,
  );
  await login(unrelated);
  await check(page, true);
  await until(
    page,
    async () =>
      (await chrome.storage.session.get("instagramLogin")).instagramLogin
        ?.length === 2,
  );
  const [first, joined] = await state(page);
  assert.deepEqual(first, lease);
  assert.notEqual(joined.tabId, lease.tabId);
  assert.equal(joined.until, lease.until);
  await unrelated.goto("https://other.test/");
  await until(
    page,
    async () =>
      (await chrome.storage.session.get("instagramLogin")).instagramLogin
        ?.length === 1,
  );
  assert.deepEqual(await state(page), [lease]);
  await unrelated.close();
  await check(page, true);
  if (privateProbe) {
    const counts = await page.evaluate(async () => {
      const all = await chrome.tabs.query({});
      return [
        all.filter((t) => !t.incognito).length,
        all.filter((t) => t.incognito).length,
      ];
    });
    assert.deepEqual(counts, [2, 1]);
  } else assert.equal(ctx.pages().length, 2);
  console.log(
    "OK: clique e navegação na mesma aba, somente dois pares HTTPS, bloqueio geral mantido",
  );

  if (process.argv.includes("--real-time")) {
    assert(
      !privateProbe,
      "Execute --private separadamente do teste de cinco minutos.",
    );
    // No extension UI stays open. The worker may go idle for five minutes.
    await page.close();
    const wait = Math.max(0, lease.until - Date.now() - 3000);
    await tab.waitForTimeout(wait);
    const observer = await ctx.newPage();
    await observer.goto(origin + "index.html");
    assert.deepEqual(await state(observer), [lease]);
    await check(observer, true);
    await waitState(observer, false, 40000);
    assert(Date.now() >= lease.until);
    const observed = Date.now();
    console.log(
      "OK: limite real de cinco minutos (" + (observed - start) + " ms)",
    );
    console.log(
      "Verificação após o prazo programado (ms)",
      observed - lease.until,
    );
  } else {
    await tab.goto(ig + "/accounts/signup/");
    await until(page, async () => {
      const current = (await chrome.storage.session.get("instagramLogin"))
        .instagramLogin;
      return current?.[0]?.until <= Date.now() + 6000;
    });
    await tab.goto(ig + "/");
    await waitState(page, false, 12000);
    await verifyPrivate(false);
    if (privateProbe) {
      await page.evaluate((id) => chrome.windows.remove(id), privateWindow);
      console.log(
        "OK: escopo anônimo antes, durante e após uma tentativa comum em perfil de teste autorizado",
      );
    }
    console.log("OK: fechamento automático após o retorno ao Instagram");
    await login(tab, "/accounts/login/");
    await waitState(page, true);
    await tab.goto("https://other.test/");
    await waitState(page, false);
    await login(tab);
    await waitState(page, true);
    const [original] = await state(page);
    const sibling = await ctx.newPage();
    await login(sibling);
    await until(
      page,
      async () =>
        (await chrome.storage.session.get("instagramLogin")).instagramLogin
          ?.length === 2,
    );
    await tab.close();
    await until(
      page,
      async () =>
        (await chrome.storage.session.get("instagramLogin")).instagramLogin
          ?.length === 1,
    );
    await check(page, true);
    const [remaining] = await state(page);
    assert.notEqual(remaining.tabId, original.tabId);
    assert.equal(remaining.until, original.until);
    await sibling.close();
    await waitState(page, false);
    console.log(
      "OK: navegação para fora e fechamento da aba encerram a exceção",
    );

    const other = await ctx.newPage();
    for (const [label, active] of [
      ["Entrar com Facebook", true],
      ["Continuar com o Facebook", true],
      ["Continue with Facebook", true],
      ["Iniciar sesión con Facebook", true],
      ["Continuer avec Facebook", true],
      ["Compartilhar com Facebook", false],
      ["Entrar com Facebook agora", false],
      ["Facebook", false],
    ]) {
      await other.goto(ig + "/");
      await other
        .locator("#facebook span")
        .evaluate((node, label) => (node.textContent = label), label);
      await other.locator("#facebook span").click();
      await other.waitForURL(fb + "/oidc/?demo");
      if (active) await waitState(page, true);
      else {
        await other.waitForTimeout(200);
        await check(page, false);
      }
      await other.goto("https://other.test/");
      await waitState(page, false);
    }
    console.log(
      "OK: dois logins com prazo comum, rótulos em quatro idiomas e controles negativos",
    );
    await login(other);
    await waitState(page, true);
    const setMode = (mode) =>
      page.evaluate(async (m) => {
        const { prefs } = await chrome.storage.local.get("prefs");
        await chrome.storage.local.set({ prefs: { ...prefs, mode: m } });
      }, mode);
    for (const mode of ["strict", "aggressive"]) {
      await setMode(mode);
      await waitState(page, false);
      await login(other);
      await check(page, false);
    }
    await setMode("standard");
    await login(other);
    await waitState(page, true);
    await page.evaluate(async (name) => {
      const { instagramLogin } =
        await chrome.storage.session.get("instagramLogin");
      const when = Date.now() + 800;
      await chrome.storage.session.set({
        instagramLogin: [{ ...instagramLogin[0], until: when }],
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
