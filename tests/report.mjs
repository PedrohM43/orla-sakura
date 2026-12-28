// Check the generated evidence bundle, independently of the live web.
import { chromium } from "playwright-core";
import { engine } from "./browser.mjs";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve("artifacts");
const browser = await chromium.launch({
  executablePath: engine,
  chromiumSandbox: true,
});
try {
  const p = await browser.newPage({ offline: true });
  const faults = [];
  p.on("pageerror", (error) => faults.push(error.message));
  p.on("console", (m) => {
    if (m.type() === "error") faults.push(m.text());
  });
  p.on("request", (req) => {
    if (!req.url().startsWith("file:")) faults.push(req.url());
  });
  await p.goto(pathToFileURL(path.join(root, "resultado.html")).href);
  const links = await p.locator("a").evaluateAll((a) => a.map((x) => x.href));
  assert(links.length > 3);
  const views = await p.locator('.gallery input[type="radio"]').count();
  assert(views >= 3);
  assert.equal(await p.locator("figure").count(), views);
  for (const href of links) {
    const file = fileURLToPath(href);
    assert(
      !path.relative(root, file).startsWith("..") && fs.statSync(file).isFile(),
      href,
    );
  }
  const navigation = p.getByRole("navigation", { name: "Seções do relatório" });
  const jumps = await navigation
    .getByRole("link")
    .evaluateAll((items) => items.map((a) => a.hash));
  assert(jumps.length >= 4);
  assert.equal(new Set(jumps).size, jumps.length);
  for (const anchor of jumps) {
    assert(/^#[a-z][a-z0-9-]*$/.test(anchor));
    assert.equal(await p.locator("section" + anchor + ">h2").count(), 1);
  }
  await navigation.getByRole("link", { name: "Apps e sites" }).focus();
  await p.keyboard.press("Enter");
  await p.waitForURL((url) => url.hash === "#apps");
  assert(
    await p
      .locator("#apps h2")
      .evaluate((el) => el.getBoundingClientRect().top < innerHeight),
  );
  await p.getByRole("link", { name: "Voltar ao início" }).click();
  await p.waitForURL((url) => url.hash === "#inicio");
  const source = (name) =>
    JSON.parse(fs.readFileSync(path.join(root, name + ".json")));
  const stats = fs.existsSync(path.join(root, "distributions.json"))
    ? source("distributions")
    : {};
  const win = stats.packages?.win32;
  if (win?.windowsPanel) {
    const run = source("windows-panel");
    const section = p.locator("#barra");
    assert.equal(win.windowsPanel.finished, run.finished);
    assert.equal(win.windowsPanel.reused, true);
    assert.deepEqual(win.windowsPanel.views, [
      "adicionar",
      "painel",
      "muse",
      "divisao",
    ]);
    assert.equal(
      await section.locator('a[href="windows-panel.json"]').count(),
      1,
    );
    for (const view of win.windowsPanel.views) {
      const link = section.locator('a[href="janela-' + view + '.png"]');
      assert.equal(await link.count(), 1);
      await link.evaluate(async (a) => {
        const img = new Image();
        img.src = a.href;
        await img.decode();
        if (img.naturalWidth < 900 || img.naturalHeight < 500)
          throw Error("Captura da janela incompleta");
      });
    }
  }
  if (win?.socialRail) {
    const trial = source("social-rail");
    const logins = trial.observations.filter((row) => row.login).length;
    assert.equal(win.socialRail.signins, logins);
    for (const key of [
      "social-rail",
      "social-rail-pilot",
      "social-rail-passive",
    ])
      assert.equal(await p.locator('a[href="' + key + '.json"]').count(), 1);
  }
  if (win?.whatsappLayout) {
    const layout = source("whatsapp-layout");
    const section = p.locator("#apps");
    assert.equal(
      await section.locator('a[href="whatsapp-layout.json"]').count(),
      1,
    );
    const text = await section.innerText();
    for (const key of ["split", "full"]) {
      const view = layout[key];
      const found = view.loginText || view.visibleActions || view.instructions;
      assert.deepEqual(win.whatsappLayout[key], view);
      assert(
        text.includes(
          view.width +
            " px " +
            (found
              ? "com sinais de entrada"
              : "sem sinais de entrada reconhecidos"),
        ),
      );
    }
  }
  for (const [pkg, prefix] of [
    [win, ""],
    [stats.packages?.linux, "linux/"],
    [stats.fork, "linux-fork/"],
  ]) {
    if (!pkg?.appWindows) continue;
    const evidence = prefix + "app-windows";
    assert.equal(
      pkg.appWindows.unchangedDrafts,
      source(evidence).unchangedDrafts,
    );
    assert.equal(
      await p.locator('#barra a[href="' + evidence + '.json"]').count(),
      1,
    );
  }
  if (win?.sidebarSession && stats.fork?.sidebarConfirmation) {
    const rows = p.locator("#barra table").first().locator("tbody tr");
    assert.equal(await rows.count(), 4);
    for (const [i, file] of [
      "sidebar-session",
      "linux/sidebar-session",
      "linux-fork/sidebar-session",
      "linux-fork/sidebar-confirmation",
    ].entries()) {
      const trial = source(file);
      const row = rows.nth(i);
      assert.equal(await row.locator("a").getAttribute("href"), file + ".json");
      assert.deepEqual(await row.locator("td").allTextContents(), [
        Math.floor(trial.elapsedSeconds / 60) + " min",
        String(trial.splits),
        String(trial.draftChecks),
        String(trial.previews),
        String(trial.crashes),
      ]);
    }
    if (stats.fork.previousSidebar)
      assert.equal(
        await p
          .locator('#barra a[href="linux-fork/initial-sidebar-session.json"]')
          .count(),
        1,
      );
    const idle = p.locator("#pausa tbody tr");
    assert.equal(await idle.count(), 3);
    if (stats.fork.chromiumFrames) {
      for (const file of ["chromium-frames-before", "chromium-frames"]) {
        const name = "linux-fork/" + file;
        const link = p.locator('#barra a[href="' + name + '.json"]');
        const results = source(name);
        assert.equal(results.ok, true);
        assert.equal(await link.count(), 1);
        assert.equal(
          parseInt(await link.innerText(), 10),
          Object.keys(results.outcomes).length,
        );
      }
      for (const file of [
        "graphics-sidebar-session",
        "chromium-frames-initial-runtime",
        "graphics-idle-retest",
        "before-sidebar-window",
        "frames-trial-pilot",
        "worker-trial-pilot",
        "worker-trial-idle",
        "worker-trial-window",
        "worker-trial-session",
        "sidebar-window",
      ]) {
        assert.equal(
          await p
            .locator('#barra a[href="linux-fork/' + file + '.json"]')
            .count(),
          1,
        );
      }
    }
    for (const [i, dir] of ["", "linux/", "linux-fork/"].entries()) {
      const file = dir + "sidebar-idle";
      const age = source(file).checkpoints.at(-1).draftAge;
      const row = idle.nth(i);
      assert.equal(await row.locator("a").getAttribute("href"), file + ".json");
      assert.equal(
        await row.locator("td").first().innerText(),
        Math.floor(age / 60) + " min " + (age % 60) + " s",
      );
    }
  }
  if (win?.idleBenchmark) {
    const rows = p.locator("#memoria-repouso tbody tr");
    assert.equal(await rows.count(), 2);
    for (const [i, name] of ["Orla", "Brave"].entries()) {
      const record = win.idleBenchmark.summaries[name],
        row = rows.nth(i);
      assert.equal(await row.locator("th").innerText(), name);
      const cells = await row.locator("td").allTextContents();
      assert.equal(cells.pop(), record.suspended.join(" e "));
      assert.equal(cells.length, 3);
      for (const [j, cell] of cells.entries()) {
        const value = Number(cell.replaceAll(".", "").replace(",", "."));
        assert(Math.abs(value - record.uss[j] / 2 ** 20) <= 0.051);
      }
    }
  }
  for (const width of [1300, 720, 360, 320]) {
    await p.setViewportSize({ width, height: 920 });
    const paired = p.locator("details#comparacao");
    if (await paired.count()) {
      const data = JSON.parse(
        fs.readFileSync(path.join(root, "web-pair.json")),
      );
      assert(data.complete && data.visits.length === 50);
      const toggle = paired.locator("summary");
      await toggle.focus();
      await p.keyboard.press("Enter");
      const rows = paired.locator("tbody tr");
      assert.equal(await rows.count(), 50);
      assert(await rows.first().isVisible());
      const cells = await rows.evaluateAll((lines) =>
        lines.map((row) => Array.from(row.cells, (cell) => cell.textContent)),
      );
      const sites = new Map(data.visits.map((visit) => [visit.domain, visit]));
      for (const [name, orla, count, control, other] of cells) {
        const visit = sites.get(name);
        assert(visit && sites.delete(name));
        assert.equal(Number(count), visit.orla.blockedRequests);
        assert.equal(Number(other), visit.reference.blockedRequests);
        for (const [text, page] of [
          [orla, visit.orla],
          [control, visit.reference],
        ]) {
          assert.equal(text.startsWith("Abriu"), page.result === "rendered");
          if (page.status) assert(text.endsWith(String(page.status)));
        }
      }
      assert.equal(sites.size, 0);
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await p.keyboard.press("Enter");
      assert(!(await rows.first().isVisible()));
    }
    for (let i = 0; i < views; i++) {
      await p.locator('label[for="shot' + i + '"]').click();
      const shown = p.locator("figure:visible img");
      assert.equal(await shown.count(), 1);
      const info = await shown.evaluate((img) => ({
        name: img.parentElement.parentElement.className,
        loaded: img.complete && img.naturalWidth > 0,
        overflow: document.documentElement.scrollWidth - innerWidth,
      }));
      assert.deepEqual(info, { name: "s" + i, loaded: true, overflow: 0 });
      assert(
        (await p.locator("figure:visible figcaption").innerText()).length > 20,
      );
      if (i === 0 && (width === 1300 || width === 360)) {
        await p.screenshot({
          path: ".cache/report-" + width + ".png",
          animations: "disabled",
        });
      }
    }
  }
  for (const toggle of await p.locator("details summary").all()) {
    await toggle.click();
    const rows = toggle.locator("..").locator("tbody tr");
    assert((await rows.count()) >= 2);
    assert(await rows.first().isVisible());
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await toggle.click();
  }
  assert.deepEqual(faults, []);
  console.log(
    "OK",
    links.length,
    "links locais,",
    views,
    "vistas e quatro larguras sem acesso à rede",
  );
} finally {
  await browser.close();
}
