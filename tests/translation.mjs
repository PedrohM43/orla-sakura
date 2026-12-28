import { browser, origin } from "./browser.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
const site = createServer((_, res) => {
  res.setHeader("content-type", "text/html");
  res.end(
    "<!doctype html><html lang=en><title>Local page</title><article><h1>Good morning!</h1><p>The boat is on the sea.</p><p>My house is blue.</p><form><input value=private><p>private</p></form></article>",
  );
});
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const { ctx, page } = await browser();
const report = {
  version: ctx.browser().version(),
  offline: true,
  engine: "Bergamot en-pt",
};
try {
  await page.waitForURL(origin + "index.html");
  const panel = await ctx.newPage();
  panel.on("console", (m) => {
    if (["error", "warning"].includes(m.type()))
      console.log(m.text().slice(0, 280));
  });
  panel.on("pageerror", (e) => console.error(e.message));
  await panel.setViewportSize({ width: 390, height: 760 });
  await panel.goto(origin + "panel.html");
  const web = await ctx.newPage();
  await web.goto("http://127.0.0.1:" + site.address().port + "/");
  await web.bringToFront();
  await ctx.setOffline(true);
  await panel.getByText("Traduzir", { exact: true }).click();
  try {
    await panel.waitForFunction(
      () =>
        document.querySelector(".translation [lang=pt]") ||
        /inc[oô]|inválid|imposs|indisponível|não conseguiu|Erro|ailed to|ausente/i.test(
          document.body.innerText,
        ),
      null,
      { timeout: 60000 },
    );
  } catch (e) {
    console.log(await panel.locator("body").innerText());
    throw e;
  }
  const text = await panel.locator(".translation").innerText();
  console.log(text);
  assert(
    /bom dia/i.test(text) &&
      /casa/i.test(text) &&
      /azul/i.test(text) &&
      !text.includes("private"),
  );
  await panel.getByRole("button", { name: "Fechar tradução" }).click();
  await panel.locator(".translation").waitFor({ state: "detached" });
  report.output = text;
  report.ok = true;
} finally {
  fs.writeFileSync(
    "artifacts/translation.json",
    JSON.stringify(report, null, 2),
  );
  await ctx.close();
  site.close();
}
