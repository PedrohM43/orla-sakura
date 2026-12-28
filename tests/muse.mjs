// Real Chromium API and isolated world, loopback only. Never modify the
// user's clipboard or reach a Muse account while testing the local panel.
import { chromium } from "playwright-core";
import { build } from "esbuild";
import { engine, flags, origin } from "./browser.mjs";
import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "orla-muse-"));
const ext = path.join(temp, "extension");
// The integrated Windows panel already needs native messaging. Other
// builds request it specifically for Muse, and can therefore revoke it.
const shared =
  process.argv.includes("--shared") ||
  (process.platform === "win32" && !process.argv.includes("--optional"));
const helperName = "orla-muse" + (process.platform === "win32" ? ".exe" : "");
const helper =
  process.env.ORLA_EXTENSION &&
  path.basename(process.env.ORLA_EXTENSION) === "extension"
    ? path.resolve(process.env.ORLA_EXTENSION, "..", helperName)
    : path.resolve("target", "release", helperName);
const model = "muse-spark-1.3";
const probe = { type: "host", protocol: 1, model };
const frame = (msg) => {
  const encoded = Buffer.from(JSON.stringify(msg));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(encoded.length);
  return Buffer.concat([head, encoded]);
};
function runHelper(from) {
  return spawnSync(helper, [from], {
    windowsHide: true,
    timeout: 8000,
    input: Buffer.concat([
      frame({ op: "probe" }),
      frame({ op: "ask", text: "offline" }),
    ]),
  });
}
const server = createServer((_, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(
    "<!doctype html><title>Artigo de teste</title><article><h1>Receitas</h1><p>Um trecho de texto.</p><p id='highlight'>Seleção confiável</p><form><input value='privado'><textarea>privado</textarea><p>privado</p></form><p contenteditable='true'>privado</p><p role='textbox'>privado</p><p style='display:none'>privado</p><p hidden>privado</p></article>",
  );
});
let ctx;
try {
  const good = runHelper(origin);
  assert.equal(good.status, 0, String(good.error || good.stderr));
  const decoded = [];
  for (let i = 0; i < good.stdout.length;) {
    const n = good.stdout.readUInt32LE(i);
    i += 4;
    decoded.push(JSON.parse(good.stdout.subarray(i, i + n).toString()));
    i += n;
  }
  assert.deepEqual(decoded, [probe, { type: "error", code: "closed" }]);
  const bad = runHelper("chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/");
  assert.equal(bad.status, 2);
  assert.equal(bad.stdout.length, 0);
  const profile = path.join(temp, "profile");
  // Only a disposable Linux profile. Never modify a real profile or HKCU.
  if (process.platform === "linux") {
    const dir = path.join(profile, "NativeMessagingHosts");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "org.orla.muse.json"),
      JSON.stringify({
        name: "org.orla.muse",
        description: "Orla fixture",
        type: "stdio",
        path: helper,
        allowed_origins: [origin],
      }),
    );
  }
  fs.mkdirSync(ext);
  const { key } = JSON.parse(fs.readFileSync("extensions/identity.json"));
  fs.writeFileSync(
    path.join(ext, "manifest.json"),
    JSON.stringify({
      name: "Teste de painel local",
      version: "1.0",
      key,
      manifest_version: 3,
      permissions: [
        "tabs",
        "scripting",
        "webNavigation",
        ...(shared ? ["nativeMessaging"] : []),
      ],
      optional_permissions: shared ? [] : ["nativeMessaging"],
      host_permissions: ["http://127.0.0.1/*"],
    }),
  );
  for (const file of ["inter.woff2", "manrope.woff2"]) {
    if (fs.existsSync("dist/" + file))
      fs.copyFileSync("dist/" + file, path.join(ext, file));
  }
  fs.writeFileSync(
    path.join(ext, "index.html"),
    '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><link href="shell.css" rel="stylesheet"><div id="demo" class="root"></div><script src="run.js"></script>',
  );
  fs.writeFileSync(
    path.join(ext, "shell.css"),
    fs.readFileSync("ui/style.css", "utf8") +
      "\n" +
      fs.readFileSync("ui/muse.css", "utf8") +
      "\n#demo{height:100svh;min-width:0}",
  );
  await build({
    stdin: {
      loader: "tsx",
      resolveDir: process.cwd(),
      contents: `
  import {createRoot} from "react-dom/client";
  import {Muse} from "./ui/muse";
  window.lookups=0;
  window.opened=0;
  window.copies=[];
  const query=chrome.tabs.query.bind(chrome.tabs);
  chrome.tabs.query=(...args)=>{window.lookups++;return query(...args)};
  Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async s=>{window.copies.push(s)}}});
  createRoot(document.getElementById("demo")).render(<Muse onOpen={async (...args)=>{window.opened++;window.args=args}} onClose={()=>{window.closedPanel=true}} toast={t=>{window.message=t}}/>);
  `,
    },
    bundle: true,
    minify: true,
    jsx: "automatic",
    target: "chrome155",
    format: "iife",
    outfile: path.join(ext, "run.js"),
    define: { "process.env.NODE_ENV": '"production"' },
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  ctx = await chromium.launchPersistentContext(profile, {
    executablePath: engine,
    headless: true,
    chromiumSandbox: true,
    locale: "pt-BR",
    ignoreDefaultArgs: [
      "--disable-extensions",
      "--disable-component-extensions-with-background-pages",
    ],
    args: [
      ...flags.filter((f) => !f.startsWith("--load-extension=")),
      "--load-extension=" + ext,
    ],
    viewport: { width: 334, height: 834 },
  });
  const web = ctx.pages()[0];
  await web.goto(
    "http://127.0.0.1:" + server.address().port + "/?query=private",
  );
  const panel = await ctx.newPage();
  await panel.goto(origin + "index.html");
  const click = (name) =>
    panel.getByRole("button", { name, exact: true }).click({ timeout: 5000 });
  const status = () =>
    panel.evaluate(() => [window.lookups, window.opened, window.copies.length]);
  const draft = panel.locator(".muse-draft");
  const question = panel.getByLabel("Pergunte ao Muse");
  if (process.platform === "linux" && shared) {
    const real = await panel.evaluate(async () =>
      chrome.runtime.sendNativeMessage("org.orla.muse", { op: "probe" }),
    );
    assert.deepEqual(real, probe);
  } else if (!shared) {
    assert.equal(
      await panel.evaluate(() =>
        chrome.permissions.contains({ permissions: ["nativeMessaging"] }),
      ),
      false,
      "O perfil de teste deve começar sem a permissão opcional",
    );
  }
  const count = panel.locator(".muse-count");
  await panel.locator(".muse-composer").waitFor({ timeout: 7000 });
  const pictures = process.argv.includes("--preview")
    ? fs.mkdtempSync(path.join(os.tmpdir(), "orla-muse-preview-"))
    : undefined;
  if (pictures) console.log("Preview", pictures);
  for (const [width, height] of [
    [334, 834],
    [270, 525],
    [355, 690],
    [270, 380],
  ]) {
    await panel.setViewportSize({ width, height });
    const overflow = await panel.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll(".muse-panel,.muse-body,.muse-suggestion"),
      ].some((el) => el.scrollWidth > el.clientWidth + 1),
    );
    assert(!overflow);
    if (pictures)
      await panel.screenshot({
        path: path.join(pictures, width + "-" + height + ".png"),
      });
  }
  await panel.setViewportSize({ width: 334, height: 834 });
  assert.deepEqual(await status(), [0, 0, 0]);
  await question.fill("Minha pergunta");
  await click("Resumir esta página");
  await click("Artigo de teste");
  await draft.waitFor({ timeout: 5000 });
  assert((await draft.inputValue()).includes("Um trecho de texto."));
  assert.equal(await draft.getAttribute("maxlength"), "16000");
  assert.doesNotMatch(await draft.inputValue(), /privado|private|query|127\.0/);
  assert.deepEqual(await status(), [1, 0, 0]);
  if (pictures)
    await panel.screenshot({ path: path.join(pictures, "review.png") });
  await click("Voltar");
  assert.equal(await question.inputValue(), "Minha pergunta");
  await web
    .locator("#highlight")
    .evaluate((el) => window.getSelection().selectAllChildren(el));
  await click("Resumir esta página");
  await click("Artigo de teste");
  assert.match(await draft.inputValue(), /Seleção confiável/);
  assert.doesNotMatch(await draft.inputValue(), /Receitas|privado|private/);
  await click("Voltar");
  await click("Organizar minhas abas");
  assert.match(await draft.inputValue(), /Artigo de teste/);
  assert.doesNotMatch(await draft.inputValue(), /query|private|127\.0/);
  assert.deepEqual(await status(), [3, 0, 0]);
  await draft.fill("Texto que escolhi");
  await click("Copiar e abrir o Muse");
  assert.deepEqual(await status(), [3, 1, 1]);
  assert.deepEqual(await panel.evaluate(() => [window.args, window.copies]), [
    [],
    ["Texto que escolhi"],
  ]);
  assert.equal(await question.inputValue(), "Minha pergunta");
  assert.equal(await count.count(), 0);
  await click("Revisar pergunta");
  assert.equal(await draft.inputValue(), "Minha pergunta");
  await draft.fill("  Pergunta editada\n");
  await panel.keyboard.press("Escape");
  assert.equal(await question.inputValue(), "  Pergunta editada\n");
  await click("Revisar pergunta");
  assert.equal(await draft.inputValue(), "  Pergunta editada\n");
  await draft.fill("Outra pergunta");
  await click("Voltar");
  assert.equal(await question.inputValue(), "Outra pergunta");
  await question.focus();
  assert.equal(
    await panel
      .locator(".muse-composer")
      .evaluate((el) => getComputedStyle(el).outlineStyle),
    "solid",
  );
  await question.fill("x".repeat(5900));
  assert.match(await count.innerText(), /5\.900 de 6\.000/);
  await panel.keyboard.press("Control+a");
  await panel.keyboard.insertText("a".repeat(6500));
  assert.equal(await question.inputValue(), "a".repeat(6000));
  assert.match(await count.innerText(), /Limite de 6\.000/);
  await panel.setViewportSize({ width: 320, height: 415 });
  await question.press("Enter");
  assert.equal(await draft.getAttribute("maxlength"), "6000");
  assert.match(await count.innerText(), /Limite de 6\.000/);
  for (const [width, height] of [
    [320, 415],
    [270, 380],
  ]) {
    await panel.setViewportSize({ width, height });
    const rect = await panel.locator(".muse-copy").boundingBox();
    assert(
      rect && rect.y + rect.height <= height && rect.x + rect.width <= width,
      "Botão fora do painel " + JSON.stringify({ width, height, rect }),
    );
  }
  await click("Voltar");
  assert.equal(await question.inputValue(), "a".repeat(6000));
  await panel.setViewportSize({ width: 334, height: 834 });
  await question.fill("Minha pergunta");
  assert.equal(await count.count(), 0);
  assert.deepEqual(await status(), [3, 1, 1]);
  await click("Abrir muse.ai");
  assert.deepEqual(await status(), [3, 2, 1]);
  await click("Resumir esta página");
  await web.goto("http://127.0.0.1:" + server.address().port + "/outra");
  await click("Artigo de teste");
  await panel
    .getByRole("alert")
    .filter({ hasText: /página mudou/ })
    .waitFor({ timeout: 10000 });
  assert.equal(await draft.count(), 0);
  await web
    .locator("form p")
    .evaluate((el) => window.getSelection().selectAllChildren(el));
  await click("Resumir esta página");
  await click("Artigo de teste");
  await panel
    .getByRole("alert")
    .filter({ hasText: /Nenhum trecho/ })
    .waitFor({ timeout: 10000 });
  assert.equal(await draft.count(), 0);
  await panel.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw new Error("denied");
    };
  });
  await click("Revisar pergunta");
  await click("Copiar e abrir o Muse");
  await panel
    .getByRole("alert")
    .filter({ hasText: /copie manualmente/ })
    .waitFor({ timeout: 10000 });
  assert.deepEqual(await status(), [5, 2, 1]);
  // Exercise approval, disconnect, retry, cancellation and safe plain text
  // rendering without a real key, cloud call, account or system credential UI.
  await panel.evaluate((model) => {
    window.activity = [];
    window.access = false;
    window.mode = "answer";
    chrome.permissions.request = async (request) => {
      window.activity.push(request);
      return window.access;
    };
    chrome.permissions.contains = async () => window.access;
    chrome.permissions.remove = async () => {
      window.access = false;
      return true;
    };
    chrome.runtime.connectNative = (name) => {
      window.activity.push(name);
      const msg = new Set();
      const end = new Set();
      return {
        onMessage: {
          addListener: (f) => msg.add(f),
          removeListener: (f) => msg.delete(f),
        },
        onDisconnect: { addListener: (f) => end.add(f) },
        disconnect() {
          window.activity.push("closed");
        },
        postMessage(req) {
          window.activity.push(req);
          const answer =
            req.op === "probe"
              ? { type: "host", protocol: 1, model }
              : req.op === "connect"
                ? { type: "ready", model }
                : window.mode === "answer"
                  ? {
                      type: "answer",
                      partial: true,
                      text: "<img src=x onerror=alert(1)> — texto 🌸",
                    }
                  : {
                      type: "error",
                      code: "quota",
                      detail: "never show raw details",
                    };
          if (req.op === "ask" && window.mode === "hang") return;
          queueMicrotask(() => {
            for (const f of [...msg]) f(answer);
          });
        },
      };
    };
  }, model);
  const activity = () => panel.evaluate(() => window.activity);
  const setup = () => click("Configurar respostas no painel");
  await draft.fill("Somente este texto foi aprovado");
  await setup();
  assert.deepEqual(await activity(), []);
  if (shared) {
    assert.equal(
      await panel
        .getByRole("button", { name: "Revogar permissão neste perfil" })
        .count(),
      0,
    );
    await panel.getByText(/Clique em Conectar Muse Spark/).waitFor();
  } else {
    await click("Conectar Muse Spark");
    await panel
      .getByRole("alert")
      .filter({ hasText: /Permita/ })
      .waitFor();
    assert.deepEqual(await activity(), [{ permissions: ["nativeMessaging"] }]);
    await panel.evaluate(() => {
      window.access = true;
    });
  }
  await click("Conectar Muse Spark");
  await draft.waitFor();
  assert.equal(await draft.inputValue(), "Somente este texto foi aprovado");
  assert.deepEqual((await activity()).slice(-3), [
    "org.orla.muse",
    { op: "probe" },
    { op: "connect" },
  ]);
  if (shared)
    assert.equal((await activity()).length, 3, "sem permissão adicional");
  await click("Enviar à Meta");
  const answer = panel.getByRole("region", { name: "Resposta do Muse" });
  await answer.waitFor();
  assert.equal(
    await answer.innerText(),
    "<img src=x onerror=alert(1)> — texto 🌸",
  );
  assert.equal(await answer.locator("img").count(), 0);
  assert.equal(await panel.getByText(/Resposta parcial/).count(), 1);
  assert.deepEqual((await activity()).at(-1), {
    op: "ask",
    text: "Somente este texto foi aprovado",
  });
  assert.deepEqual(await status(), [5, 2, 1]);
  if (pictures)
    await panel.screenshot({ path: path.join(pictures, "answer-fixture.png") });
  await click("Nova pergunta");
  assert.equal(await question.inputValue(), "");
  await question.fill("Teste de limite");
  await question.press("Enter");
  await panel.evaluate(() => {
    window.mode = "error";
  });
  await click("Enviar à Meta");
  await panel
    .getByRole("alert")
    .filter({ hasText: /limite de uso/ })
    .waitFor();
  assert.equal(await panel.getByText(/never show raw/).count(), 0);
  assert.deepEqual((await activity()).at(-1), {
    op: "ask",
    text: "Teste de limite",
  });
  await panel.evaluate(() => {
    window.mode = "hang";
  });
  await click("Enviar à Meta");
  await click("Interromper espera");
  assert.equal((await activity()).at(-1), "closed");
  assert.equal(await draft.inputValue(), "Teste de limite");
  await setup();
  if (shared) {
    assert.equal(
      await panel
        .getByRole("button", { name: "Revogar permissão neste perfil" })
        .count(),
      0,
    );
    await click("Conectar Muse Spark");
    await draft.waitFor();
    await setup();
    await click("Desconectar");
    assert.equal((await activity()).at(-1), "closed");
  } else await click("Revogar permissão neste perfil");
  await panel.getByRole("button", { name: "Copiar e abrir o Muse" }).waitFor();
  assert.equal(await panel.evaluate(() => window.access), false);
  assert.deepEqual(await status(), [5, 2, 1]);
  console.log(
    shared
      ? "OK conexão com a permissão de comunicação nativa já concedida"
      : "OK pedido e revogação da permissão opcional",
  );
  console.log(
    "OK protocolo nativo, autorização e ciclo do painel com respostas simuladas.",
  );
  console.log(
    "OK Muse em cinco tamanhos, edição, limite, foco, privacidade, seleção, títulos, cópia e abertura explícitas.",
  );
} finally {
  await ctx?.close();
  server.close();
  fs.rmSync(temp, {
    force: true,
    recursive: true,
    maxRetries: 8,
    retryDelay: 300,
  });
}

// Chromium does not expose sendNativeMessage before the optional permission
// is granted. Probe the real helper in a second, explicitly authorized fixture
// after checking the optional-permission UI in the first disposable profile.
if (process.platform === "linux" && !shared) {
  const probeRun = spawnSync(
    process.execPath,
    [import.meta.filename, "--shared"],
    {
      stdio: "inherit",
      timeout: 120000,
    },
  );
  if (probeRun.error) throw probeRun.error;
  assert.equal(probeRun.status, 0, "Falha no perfil com comunicação nativa");
}
