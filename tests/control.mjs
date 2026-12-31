// Exercise the real Chromium counters in a disposable test extension. Headless
// Chromium cannot show the consent dialog. Only this copy pregrants processes.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { browser, ext, origin } from "./browser.mjs";

const base = fs.realpathSync(os.tmpdir());
const variant = fs.mkdtempSync(path.join(base, "orla-control-"));
let ctx, page;
const failures = [];
try {
  fs.cpSync(ext, variant, { recursive: true });
  const file = path.join(variant, "manifest.json");
  const m = JSON.parse(fs.readFileSync(file));
  assert(
    m.optional_permissions.includes("processes") &&
      !m.permissions.includes("processes"),
  );
  m.permissions.push("processes");
  m.optional_permissions = m.optional_permissions.filter(
    (v) => v !== "processes",
  );
  fs.writeFileSync(file, JSON.stringify(m));
  ({ ctx, page } = await browser({
    extension: variant,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
  }));
  page.setDefaultTimeout(14000);
  page.on("pageerror", (e) => failures.push(e.message));
  await ctx.route("https://*.orla.test/**", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: "<!DOCTYPE html><input aria-label='Rascunho'><p>Exercício local</p>",
    }),
  );
  await page.goto(origin + "index.html#espacos");
  const click = (label) =>
    page.getByRole("button", { name: label, exact: true }).first().click();
  const toggle = (key) => page.getByRole("switch", { name: key, exact: true });
  await click("Gaming");
  await page.waitForSelector(".os-live");
  assert.equal(
    await toggle("Modo Gaming").getAttribute("aria-checked"),
    "true",
  );
  assert.equal(await page.locator(".oc-chart").count(), 0);
  await click("Abrir Orla Control");
  await click("Ativar medições");
  await page.waitForSelector(".oc-readings:not(.oc-off)");
  const tab = async (host) => {
    const p = await ctx.newPage();
    await p.goto("https://" + host + ".orla.test/");
    return p;
  };
  await tab("estante");
  const note = await tab("editor");
  await note.getByLabel("Rascunho").fill("Não suspender este formulário");
  const pin = await tab("musica");
  await page.bringToFront();
  const query = () =>
    page.evaluate(async () =>
      Object.fromEntries(
        (await chrome.tabs.query({ currentWindow: true }))
          .filter((t) => t.url?.includes(".orla.test/"))
          .map((t) => [
            new URL(t.url).hostname.split(".")[0],
            { id: t.id, discarded: t.discarded },
          ]),
      ),
    );
  const original = await query();
  await page.evaluate(
    (id) => chrome.tabs.update(id, { pinned: true }),
    original.musica.id,
  );
  await page.waitForSelector(".oc-items [data-kind=tab]");
  await page.waitForFunction(
    () => document.querySelectorAll(".oc-stat .oc-chart").length === 3,
    null,
    { timeout: 21000 },
  );
  const meters = page.locator(".oc-readings");
  assert.match(await meters.innerText(), /MiB|GiB/);
  await page.getByLabel("Ordenar uso por página").selectOption("cpu");
  assert.match(await page.locator(".oc-items").innerText(), /%/);
  await page.getByLabel("Ordenar uso por página").selectOption("ram");
  await page.waitForTimeout(5000);
  await page.screenshot({ path: "artifacts/control-medicoes.png" });
  await click("Liberar memória");
  await page.getByText("Nenhuma aba elegível agora.").waitFor();
  assert.deepEqual(await query(), original);
  // Advance only the button's idle clock, never the browser or machine clock.
  if (process.env.ORLA_REAL_IDLE === "1") {
    await toggle("Modo Gaming").click();
    await page.waitForSelector(
      '.oc-modes button:first-child[aria-checked="false"]',
    );
    await page.waitForTimeout(122000);
  } else
    await page.evaluate(() => {
      const now = Date.now;
      Date.now = () => now() + 180000;
    });
  await click("Liberar memória");
  await page.waitForSelector(
    ".oc-footer [role=status],.oc-footer [role=alert]",
  );
  await page.getByText("1 aba suspensa.", { exact: true }).waitFor();
  const after = await query();
  assert.equal(after.estante.discarded, true);
  assert.equal(after.editor.discarded, false);
  assert.equal(after.musica.discarded, false);
  await click("Recolher Orla Control");
  await click("Abrir Orla Control");
  await click("Reativar abas");
  await page.getByText("1 aba reativada.", { exact: true }).waitFor();
  const restored = await query();
  assert.equal(restored.estante.discarded, false);
  assert.deepEqual(restored.editor, original.editor);
  assert.deepEqual(restored.musica, original.musica);
  assert.equal((await ctx.pages()).length, 4);
  assert.equal(
    await note.getByLabel("Rascunho").inputValue(),
    "Não suspender este formulário",
  );
  assert(!pin.isClosed());
  await click("Recolher Orla Control");
  await page.waitForSelector(".os-control-side", { state: "detached" });
  await click("Abrir Orla Control");
  await page.waitForSelector(".oc-items [data-kind=tab]");
  assert.deepEqual(failures, []);
  console.log(
    "OK CPU, memória, rede e ordenação com processos do Chromium. Uma aba suspensa e reativada, formulário e aba fixada preservados.",
  );
} finally {
  await ctx?.close();
  if (
    path.dirname(fs.realpathSync(variant)) === base &&
    path.basename(variant).startsWith("orla-control-")
  )
    fs.rmSync(variant, {
      recursive: true,
      force: true,
      maxRetries: 6,
      retryDelay: 250,
    });
}
