import { origin } from "./browser.mjs";
import { localPanel } from "./integrated-fixture.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
// Alternate workspaces rapidly and reload to catch stale note writes, orphan tabs and duplicate panels.
const { ctx, home: p, close } = await localPanel();
const issues = [];
p.on("pageerror", (e) => issues.push(e.message));
try {
  p.setDefaultTimeout(12000);
  await p.goto(origin + "index.html#espacos");
  await p.waitForSelector(".os-home");
  await p
    .getByRole("button", { name: "Abrir Orla Control", exact: true })
    .click();
  await p.waitForSelector(".oc-panel");
  const select = async (name) => {
    await p.locator(".os-topbar button[data-space='" + name + "']").click();
    await p.locator(".os-shell[data-space='" + name + "']").waitFor();
  };
  await select("study");
  await p.getByLabel("Minhas notas").fill("Primeira nota");
  const laps = 12;
  for (let i = 0; i < laps; i++) {
    await select("conversation");
    await p.locator(".os-columns [data-web]").first().waitFor();
    await select("gaming");
    assert.equal(await p.locator(".os-stage .os-cell").count(), 3);
    await select("cinema");
    await p.locator(".os-columns [data-web]").first().waitFor();
    await select("work");
    await p.locator(".os-notes textarea:enabled").waitFor();
    await p.getByLabel("Minhas notas").fill("Revisão " + i);
    await select("personal");
    await select("study");
    await p.locator(".os-notes textarea:enabled").waitFor();
    assert.equal(
      await p.getByLabel("Minhas notas").inputValue(),
      "Primeira nota",
    );
    if (i % 3 === 2) {
      await p.reload();
      await p.locator(".os-notes textarea:enabled").waitFor();
    }
    assert.equal(await p.locator(".oc-panel").count(), 1);
  }
  await select("work");
  await p.locator(".os-notes textarea:enabled").waitFor();
  assert.equal(
    await p.getByLabel("Minhas notas").inputValue(),
    "Revisão " + (laps - 1),
  );
  assert.equal(ctx.pages().length, 1);
  assert.deepEqual(issues, []);
  const contents = await p.evaluate(async () => ({
    total: (await chrome.tabs.query({})).length,
    workspaces: (await chrome.storage.local.get("orla.spaces.v1"))[
      "orla.spaces.v1"
    ].list.length,
  }));
  assert.equal(contents.workspaces, 6);
  assert.equal(contents.total, 1);
  console.log(
    "OK",
    laps * 6,
    "trocas consecutivas de espaço e 4 recargas, notas independentes, uma só aba e uma instância do Control.",
  );
  fs.writeFileSync(
    "artifacts/alternancia.json",
    JSON.stringify(
      { changes: laps * 6, reloads: 4, issues, ...contents },
      null,
      2,
    ),
  );
} finally {
  await close();
}
