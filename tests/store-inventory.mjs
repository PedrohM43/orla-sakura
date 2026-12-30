// Inert local extension with no scripts, sites or requested permissions.
// Only this fixture in a disposable profile is enabled and disabled.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { browser, ext, origin } from "./browser.mjs";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "orla-extension-qa-"));
const fixture = path.join(root, "sample");
const profile = path.join(root, "profile");
const name = "Orla · Amostra local";
fs.mkdirSync(fixture);
fs.writeFileSync(
  path.join(fixture, "manifest.json"),
  JSON.stringify({ manifest_version: 3, name, version: "1.0.0" }),
);
let ctx;
try {
  for (const step of [0, 1, 2]) {
    const { ctx: next, page } = await browser({
      root: profile,
      extension: step === 2 ? ext : ext + "," + fixture,
    });
    ctx = next;
    page.setDefaultTimeout(7000);
    await page.waitForURL(origin + "index.html");
    await page.locator(".home-canvas").waitFor();
    await page.goto(origin + "index.html#extensions");
    await page
      .getByText("Instaladas neste perfil · " + (step === 2 ? 0 : 1), {
        exact: true,
      })
      .waitFor();
    const target = page.locator("summary").filter({ hasText: name });
    if (step === 2) {
      assert.equal(await target.count(), 0);
      console.log("OK a lista acompanha a ausência da extensão de teste.");
      break;
    }
    await target.waitFor();
    assert.match(await target.innerText(), /Ativa/);
    const id = await page.evaluate(
      async (name) =>
        (await chrome.management.getAll()).find(
          (i) => i.name === name && i.installType === "development",
        )?.id,
      name,
    );
    assert.ok(id && id.length === 32);
    await target.click();
    await page.getByText("Sem permissões declaradas").waitFor();
    if (step === 0) {
      for (const enabled of [false, true]) {
        await page.evaluate(
          async ({ id, enabled }) => chrome.management.setEnabled(id, enabled),
          { id, enabled },
        );
        await target
          .filter({ hasText: enabled ? "Ativa" : "Desativada" })
          .waitFor();
      }
      console.log(
        "OK o Orla reconhece a extensão, a versão e as mudanças de ativação.",
      );
    } else
      console.log(
        "OK extensão identificada após reinício em perfil descartável.",
      );
    await ctx.close();
    ctx = undefined;
  }
} finally {
  await ctx?.close();
  if (
    path.dirname(root) === os.tmpdir() &&
    path.basename(root).startsWith("orla-extension-qa-")
  )
    fs.rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 250,
    });
}
