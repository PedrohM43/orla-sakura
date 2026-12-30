// Disposable new tab. Simulate the native panel so clicks never reach a real
// account. Exercise actual animations, hit testing and motion preferences.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { localPanel } from "./integrated-fixture.mjs";
import { enableCompanion } from "./companion.mjs";

export async function testMotion(
  { home: p, ctx, command },
  shot = async () => {},
) {
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error" && m.text().includes("Content Security Policy"))
      errors.push("CSP");
  });
  const scene = p.locator(".friend-scene");
  const face = p.locator(".friend-face");
  const art = face.locator(".mascot-art");
  const button = (name) => p.getByRole("button", { name, exact: true }).last();
  const edit = async () => {
    await p.locator(".friend-pencil").click();
    await p.locator(".mascot-picker").waitFor();
  };
  const save = async () => {
    await button("Salvar").click();
    await p.locator(".friend-editor").waitFor({ state: "hidden" });
    await p.mouse.move(5, 5);
  };
  const waitForArt = async (id) =>
    p.locator('.friend-face [data-mascot="' + id + '"]').waitFor();
  const animations = () =>
    scene.evaluate(
      (node) =>
        node
          .getAnimations({ subtree: true })
          .filter((a) => a.effect?.getTiming().iterations === Infinity).length,
    );
  const waitForWalk = () =>
    p.waitForFunction(
      () =>
        document
          .querySelector(".friend-scene")
          ?.getAnimations()
          .some((a) => a.id === "orla-walk"),
      null,
      { timeout: 15500 },
    );
  const tests = [];
  const check = (name) => {
    console.log("OK", name);
    tests.push(name);
  };
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await enableCompanion(p);
  await p.mouse.move(5, 5);
  await waitForArt("nox");
  await p.evaluate(() => document.fonts.ready);
  await shot("inicial");
  const group = [
    ["Nox", "hop", ".page-flip"],
    ["Lume", "step", ".wave-paw"],
    ["Kitsu", "step", ".fan"],
    ["Sora", "fly", ".swing-wing"],
    ["Mochi", "hop", ".gill"],
    ["Byte", "fly", ".bot-heart"],
  ];
  for (const [name, gait, body] of group) {
    if (name !== "Nox") {
      await edit();
      await button(name).click();
      await save();
      await waitForArt(name.toLowerCase());
    }
    const id = await art.getAttribute("data-mascot");
    assert.equal(id, name.toLowerCase());
    assert.ok(
      await art
        .locator(body)
        .first()
        .evaluate((e) => e.getAnimations().length > 0),
      body,
    );
    await waitForWalk();
    const result = await scene.evaluate((node) => {
      const a = node.getAnimations().find((it) => it.id === "orla-walk");
      a.pause();
      const d = Number(a.effect.getComputedTiming().duration);
      const sample = (t) => {
        a.currentTime = d * t;
        const b = node.getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      };
      const start = sample(0),
        end = sample(0.999),
        mid = sample(0.5);
      return { start, mid, end, gait: node.dataset.walking };
    });
    assert.equal(result.gait, gait);
    assert.ok(Math.abs(result.end.x - result.start.x) > 70);
    assert.ok(
      result.mid.x > Math.min(result.start.x, result.end.x) &&
        result.mid.x < Math.max(result.start.x, result.end.x),
    );
    await shot(id + "-passeio");
    await p.mouse.move(result.mid.x, result.mid.y);
    await p.locator(".friend-scene:not([data-walking])").waitFor();
    const b = await scene.boundingBox();
    assert.ok(
      Math.abs(b.x + b.width / 2 - result.mid.x) < 2,
      "o alvo se moveu sob o ponteiro de " + name,
    );
    await shot(id + "-parado");
    if (name === "Nox") {
      const n = ctx.pages().length;
      await p.mouse.click(result.mid.x, result.mid.y);
      await command("show", "muse");
      await button("Recolher aplicativo").waitFor();
      assert.equal(ctx.pages().length, n);
      await button("Recolher aplicativo").click();
      await p.locator(".drawer-name").waitFor({ state: "hidden" });
    }
    check(name + " reage e para ao alcance do ponteiro");
  }
  await button("Pausar animações").click();
  assert.equal(await animations(), 0);
  await button("Retomar animações").click();
  assert.ok((await animations()) > 0);
  await p.mouse.move(7, 7);
  await waitForWalk();
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p
    .locator(".friend-scene[data-motion=false]:not([data-walking])")
    .waitFor();
  assert.equal(await animations(), 0);
  assert.equal(await art.getAttribute("data-animated"), "false");
  await shot("reduzido");
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.locator(".friend-scene[data-motion=true]").waitFor();
  assert.ok((await animations()) > 0);
  check(
    "Pausa e retomada. Movimento reduzido interrompe o percurso com a aba aberta",
  );
  await edit();
  await p.getByRole("switch", { name: "Passear pela nova aba" }).click();
  await save();
  await p.reload();
  await waitForArt("byte");
  await p.waitForTimeout(4300);
  assert.equal(await scene.getAttribute("data-walking"), null);
  assert.ok((await animations()) > 0);
  await edit();
  assert.equal(
    await p
      .getByRole("switch", { name: "Passear pela nova aba" })
      .getAttribute("aria-checked"),
    "false",
  );
  await p.getByRole("switch", { name: "Animações do mascote" }).click();
  await save();
  await p.reload();
  await waitForArt("byte");
  assert.equal(await animations(), 0);
  await face.focus();
  await p.keyboard.press("Enter");
  await button("Recolher aplicativo").waitFor();
  assert.equal(ctx.pages().length, 1);
  check(
    "Sem passeio, animações desligadas e acesso por teclado depois de recarregar",
  );
  assert.deepEqual(errors, []);
  return tests;
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const run = await localPanel();
  try {
    await testMotion(run);
  } finally {
    await run.close();
  }
}
