import { browser, ext, id, origin } from "./browser.mjs";
import { until } from "./until.mjs";
import { join, basename, dirname, resolve } from "node:path";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

export const ubo = resolve(process.env.ORLA_UBLOCK || join(ext, "ublock"));
export const engineID = JSON.parse(
  fs.readFileSync("extensions/ublock/identity.json"),
).id;
export const engineOrigin = "chrome-extension://" + engineID + "/";

// Toggling incognito unloads and reloads an unpacked extension. Closing
// the test browser during that transition can persist DISABLE_RELOAD.
// Observe only our disposable test settings. A command-line extension
// may remain inactive until the next launch, where the real UI and the
// incognito grant are checked below. Do not write to Chromium preferences.
async function waitForAccess(root, entry) {
  const until = performance.now() + 30000;
  const reloading = 1 << 2; // Chromium extensions/browser/disable_reason.h
  let stable = 0;
  while (performance.now() < until) {
    await delay(250);
    let ready = false;
    for (const name of ["Secure Preferences", "Preferences"]) {
      try {
        const data = JSON.parse(
          fs.readFileSync(join(root, "Default", name), "utf8"),
        );
        const ext = data.extensions?.settings?.[entry];
        if (!ext) continue;
        const reasons = ext.disable_reasons ?? [];
        const busy = Array.isArray(reasons)
          ? reasons.includes(reloading)
          : Boolean(reasons & reloading);
        ready = ext.incognito === true && !busy;
        break;
      } catch {
        /* Wait for an atomic preferences write. */
      }
    }
    stable = ready ? stable + 1 : 0;
    if (stable === 2) return;
  }
  throw Error(
    "Timed out waiting for the disposable profile to save incognito access.",
  );
}

export async function privateBrowser({
  full = false,
  args = [],
  enableFull = full,
  viaEscudo = false,
  onSetup,
  ...options
} = {}) {
  const parent = fs.realpathSync(tmpdir());
  const prefix = "orla-private-e2e-";
  const root = fs.mkdtempSync(join(parent, prefix));
  const launch = () =>
    browser({
      ...options,
      extension: full ? [ext, ubo].join(",") : ext,
      root,
      args,
    });
  let active;
  const close = async () => {
    await active?.ctx.close().catch(() => {});
    if (
      dirname(fs.realpathSync(root)) === parent &&
      basename(root).startsWith(prefix) &&
      !fs.lstatSync(root).isSymbolicLink()
    )
      fs.rmSync(root, {
        recursive: true,
        maxRetries: 5,
        retryDelay: 300,
        force: true,
      });
  };
  try {
    active = await launch();
    await active.page.waitForURL(origin + "index.html");
    let config;
    if (viaEscudo) {
      assert(enableFull);
      await active.page
        .getByRole("button", { name: "Nova janela anônima do Orla" })
        .click();
      const missing = active.page.getByRole("dialog", {
        name: "Janela anônima do Orla",
      });
      await missing.waitFor({ state: "visible" });
      assert.match(await missing.innerText(), /no Orla e no uBlock Origin/);
      await missing
        .getByRole("button", { name: "Fechar configuração anônima" })
        .click();
      // No UI polling should be needed to enable the complete engine.
      await until(
        active.page,
        async () =>
          (await chrome.declarativeNetRequest.getEnabledRulesets())
            .sort()
            .join(",") === "base,threat",
      );
      await active.page
        .getByRole("button", { name: "Bloqueador de anúncios", exact: true })
        .click();
      const configure = active.page.getByRole("button", {
        name: "Configurar guias anônimas",
        exact: true,
      });
      await configure.waitFor();
      await onSetup?.(active.page);
      await configure.click();
      await until(
        active.page,
        async (ids) => {
          const tabs = await chrome.tabs.query({});
          return ids.every((id) =>
            tabs.some((t) => t.url === "chrome://extensions/?id=" + id),
          );
        },
        [id, engineID],
      );
    } else config = await active.ctx.newPage();
    for (const entry of enableFull ? [engineID, id] : [id]) {
      const url = "chrome://extensions/?id=" + entry;
      if (viaEscudo) config = active.ctx.pages().find((p) => p.url() === url);
      else await config.goto(url);
      await config.bringToFront();
      const box = config.locator("#allow-incognito");
      await box.waitFor({ state: "visible" });
      if (!(await box.evaluate((el) => !!el.checked))) await box.click();
      await waitForAccess(root, entry);
    }
    await active.ctx.close();
    active = await launch();
    await active.page.waitForURL(origin + "index.html");
    await until(
      active.page,
      async () => !!(await chrome.storage.session.get("started")).started,
    );
    assert.equal(
      await active.page.evaluate(
        () =>
          new Promise((ok) => chrome.extension.isAllowedIncognitoAccess(ok)),
      ),
      true,
    );
    return { ...active, close };
  } catch (error) {
    if (active && !active.page.isClosed()) {
      console.error(
        "Última tela do perfil descartável",
        active.page.url().split("?")[0].slice(0, 95),
        await active.page.title().catch(() => ""),
      );
    }
    await close();
    throw error;
  }
}

export async function privateWindow(ctx, home, explicit = true) {
  const opened = ctx.waitForEvent("page", { timeout: 15000 });
  await home.evaluate(async (explicit) => {
    await chrome.windows.create({
      incognito: true,
      focused: false,
      ...(explicit ? { url: chrome.runtime.getURL("index.html") } : {}),
    });
  }, explicit);
  const page = await opened;
  await page.waitForURL(origin + "index.html**", { timeout: 20000 });
  assert.equal(
    await page.evaluate(() => chrome.extension.inIncognitoContext),
    true,
  );
  return page;
}
