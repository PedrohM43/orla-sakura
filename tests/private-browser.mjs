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
      await delay(1350);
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
