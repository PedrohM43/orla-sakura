// Simulate a delayed extension by loading the packaged local page on its own.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { engine, ext } from "./browser.mjs";

const browser = await chromium.launch({
  executablePath: engine,
  headless: true,
  chromiumSandbox: true,
  args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
});
try {
  const page = await browser.newPage({ viewport: { width: 730, height: 440 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (!request.url().startsWith("file:")) errors.push("Requisição externa");
  });
  await page.goto(pathToFileURL(path.join(ext, "inicio-orla.html")).href);
  const loading = page.locator("#progress");
  const retry = page.getByRole("button", { name: "Tentar de novo" });
  assert(await loading.isVisible());
  assert(await retry.isHidden());
  await retry.waitFor({ timeout: 15000 });
  assert(await loading.isHidden());
  const help = await page.locator("section").innerText();
  for (const text of ["Ctrl + T", "chrome://extensions", "Manter assim"])
    assert(help.includes(text));
  await page.screenshot({ path: "artifacts/nova-guia/recuperacao.png" });
  await page.setViewportSize({ width: 320, height: 440 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await retry.click();
  await loading.waitFor({ timeout: 5000 });
  assert(await retry.isHidden());
  assert.deepEqual(errors, []);
  console.log(
    "OK instruções locais, janela estreita e nova tentativa de abertura.",
  );
} finally {
  await browser.close();
}
