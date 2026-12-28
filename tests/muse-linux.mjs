// Real native messaging and GTK prompt, disposable profile on Xvfb only.
// The fake key is accepted locally; this test never requests a completion.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { browser, origin, ext } from "./browser.mjs";
import { until } from "./until.mjs";

assert.equal(process.platform, "linux");
assert.equal(process.env.ORLA_TEST_XVFB, "1");
const display = process.env.DISPLAY?.match(/^:(\d+)$/)?.[1];
assert(display);
const pid = fs.readFileSync("/tmp/.X" + display + "-lock", "utf8").trim();
assert.equal(fs.readFileSync("/proc/" + pid + "/comm", "utf8").trim(), "Xvfb");
assert.equal(fs.statSync("/proc/" + pid).uid, process.getuid());
const root = fs.mkdtempSync(path.join(os.tmpdir(), "orla-linux-muse-"));
const profile = path.join(root, ".config/orla/pessoal");
const helper =
  path.basename(ext) === "extension"
    ? path.resolve(ext, "../orla-muse")
    : path.resolve("target/release/orla-muse");
const hostFile = path.join(profile, "NativeMessagingHosts/org.orla.muse.json");
const activate = (mode) =>
  execFileSync(helper, [mode], {
    env: { ...process.env, HOME: root },
    timeout: 10000,
  });
const xdo = (...args) =>
  execFileSync("xdotool", args, {
    encoding: "utf8",
    timeout: 7000,
    stdio: ["ignore", "pipe", "ignore"],
  });
const expectWindow = async () => {
  for (let i = 0; i < 120; i++) {
    try {
      const win = xdo(
        "search",
        "--onlyvisible",
        "--name",
        "^Orla · Muse Spark$",
      )
        .trim()
        .split("\n")[0];
      const owner = Number(xdo("getwindowpid", win).trim());
      if (
        owner > 0 &&
        fs.realpathSync("/proc/" + owner + "/exe") === fs.realpathSync(helper)
      )
        return win;
    } catch {}
    await delay(175);
  }
  throw Error("A janela GTK do auxiliar não apareceu");
};
const result = {
  helperSHA256: createHash("sha256")
    .update(fs.readFileSync(helper))
    .digest("hex"),
  cloudRequestsByTest: 0,
};
let ctx, page;
try {
  activate("--ativar");
  const configured = JSON.parse(fs.readFileSync(hostFile));
  assert.deepEqual(configured.allowed_origins, [origin]);
  assert.equal(configured.path, helper);
  result.activation = true;
  ({ ctx, page } = await browser({ headed: true, root: profile }));
  await page.waitForURL(origin + "index.html", { timeout: 60000 });
  await until(
    page,
    async () =>
      (await chrome.storage.session.get("started")).started &&
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  // A service worker can be ready before React has mounted the application
  // rail. Use its real control, including the already-open wide layout.
  await page.bringToFront();
  const muse = page.locator('button[data-app="muse"]');
  await muse.waitFor({ state: "visible" });
  if ((await muse.getAttribute("aria-pressed")) === "false") await muse.click();
  await page.locator(".muse-panel").waitFor({ state: "visible" });
  assert.equal(await muse.getAttribute("aria-pressed"), "true");
  result.opened = true;
  const btn = (name) => page.getByRole("button", { name, exact: true }).first();
  const has = () =>
    page.evaluate(() =>
      chrome.permissions.contains({ permissions: ["nativeMessaging"] }),
    );
  const setup = () => btn("Configurar respostas no painel").click();
  assert.equal(await has(), false);
  await setup();
  await btn("Conectar Muse Spark").click();
  await delay(2200);
  if (!(await has())) xdo("key", "--clearmodifiers", "Tab", "Return");
  await until(
    page,
    () => chrome.permissions.contains({ permissions: ["nativeMessaging"] }),
    null,
    { timeout: 10000 },
  );
  result.permission = true;
  const cancel = await expectWindow();
  xdo("windowfocus", "--sync", cancel, "key", "Escape");
  await page
    .getByRole("alert")
    .filter({ hasText: "Conexão cancelada" })
    .waitFor({ timeout: 12000 });
  result.cancel = true;
  await btn("Conectar Muse Spark").click();
  const next = await expectWindow();
  const dummy = "LLM_1_offline_fixture";
  xdo("windowfocus", "--sync", next, "type", "--delay", "25", dummy);
  xdo("key", "Return");
  const input = page.getByLabel("Pergunte ao Muse");
  await input.fill("Rascunho de teste que ficará aqui", { timeout: 15000 });
  await input.press("Enter");
  await btn("Enviar à Meta").waitFor({ timeout: 7000 });
  const state = await page.evaluate(async () => [
    await chrome.storage.local.get(),
    await chrome.storage.session.get(),
  ]);
  assert(!JSON.stringify(state).includes(dummy));
  result.connectedLocally = true;
  await setup();
  await btn("Revogar permissão neste perfil").click();
  await btn("Copiar e abrir o Muse").waitFor();
  assert.equal(await has(), false);
  result.revoked = true;
  await ctx.close();
  ctx = undefined;
  activate("--desativar");
  assert(!fs.existsSync(hostFile));
  result.deactivated = true;
  result.ok = true;
  console.log(
    "OK GTK, registro local temporário, cancelamento, chave fictícia sem consulta e revogação.",
  );
} catch (e) {
  if (page && !page.isClosed())
    console.warn(
      (
        await page
          .locator(".muse-panel")
          .innerText({ timeout: 2000 })
          .catch(() => "")
      ).slice(-400),
    );
  throw e;
} finally {
  await ctx?.close();
  fs.writeFileSync(
    "artifacts/muse-linux.json",
    JSON.stringify(result, null, 2) + "\n",
  );
  fs.rmSync(root, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 350,
  });
}
