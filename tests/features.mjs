import { until } from "./until.mjs";
import { browser, origin } from "./browser.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const headed =
  process.env.ORLA_TEST_XVFB === "1" && process.platform === "linux";
if (headed) {
  const d = process.env.DISPLAY?.match(/^:(\d+)$/)?.[1];
  assert(d);
  const pid = fs.readFileSync("/tmp/.X" + d + "-lock", "utf8").trim();
  assert.equal(
    fs.readFileSync("/proc/" + pid + "/comm", "utf8").trim(),
    "Xvfb",
  );
}
const requests = [];
const server = createServer((req, res) => {
  requests.push([req.headers.host, req.url]);
  res.writeHead(200, {
    "cache-control": "no-store",
    "Content-Type": req.url.includes("js-file")
      ? "text/javascript"
      : "text/html;charset=utf-8",
  });
  res.end(
    req.url.includes("js-file")
      ? "window.sawAd = true;"
      : `<!doctype html><title>Dados locais</title><body style="height:2250px;background:linear-gradient(#036,#fea);margin:0"><input value=""><a href="/next?utm_custom=23&keep=1">Continuar</a><script src="http://ads.orla.test:${server.address().port}/js-file"></script></body>`,
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const root = "http://127.0.0.1:" + server.address().port;
const { ctx, page: p } = await browser({
  headed,
  args: ["--host-resolver-rules=MAP *.orla.test 127.0.0.1"],
});
const report = { version: ctx.browser().version(), checks: [] };
function pass(test) {
  report.checks.push(test);
  console.log("OK", test);
}
const prefs = async (patch) =>
  p.evaluate(async (patch) => {
    const { prefs = {} } = await chrome.storage.local.get("prefs");
    await chrome.storage.local.set({ policyError: "initializing" });
    await chrome.storage.local.set({ prefs: { ...prefs, ...patch } });
  }, patch);
try {
  await p.waitForURL(origin + "index.html");
  await until(
    p,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  const web = await ctx.newPage();
  // Distinguish a denied request from a bad response or an unexecuted script.
  // Keep only the synthetic request's outcome, never a real browsing URL.
  const asset = "http://ads.orla.test:" + server.address().port + "/js-file";
  const events = (report.assetEvents = []);
  web.on("requestfailed", (req) => {
    if (req.url() === asset)
      events.push({ error: req.failure()?.errorText || "unknown" });
  });
  web.on("response", (res) => {
    if (res.url() === asset) events.push({ status: res.status() });
  });
  const hits = () => requests.filter(([, name]) => name === "/js-file").length;
  await web.goto(root + "/signed?sig=abc&utm_source=y");
  assert(requests.some(([, x]) => x === "/signed?sig=abc&utm_source=y"));
  assert(!requests.some(([, x]) => x === "/js-file"));
  await web.getByText("Continuar").click();
  await web.waitForURL(root + "/next?keep=1");
  assert(requests.some(([, x]) => x === "/next?keep=1"));
  pass("GET com assinatura conservado, UTM personalizado removido no clique");
  await prefs({ trusted: ["127.0.0.1"] });
  await until(p, async () =>
    (await chrome.declarativeNetRequest.getDynamicRules()).some(
      (x) => x.id === 1,
    ),
  );
  await until(
    p,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  await web.goto(root + "/allowed");
  const allowed = (report.allowed = {
    fetched: hits(),
    executed: (await web.evaluate(() => window.sawAd)) === true,
    outcome: await p.evaluate(async (url) => {
      const { matchedRules } =
        await chrome.declarativeNetRequest.testMatchOutcome({
          url,
          topUrl: url,
          method: "get",
          type: "main_frame",
        });
      return matchedRules.some(
        (r) => r.rulesetId === "_dynamic" && r.ruleId === 1,
      );
    }, root + "/allowed"),
  });
  console.log("Exceção", JSON.stringify({ allowed, events }));
  assert.deepEqual(allowed, { fetched: 1, executed: true, outcome: true });
  pass("Exceção explícita de domínio permite subrecurso");
  const other = await ctx.newPage();
  await other.goto(root.replace("127.0.0.1", "ilha.orla.test") + "/separate");
  assert.equal(await other.evaluate(() => window.sawAd), undefined);
  assert.equal(hits(), 1, "An unrelated site inherited a network exception");
  await other.close();
  const scoped = await p.evaluate(async (target) => {
    const dnr = chrome.declarativeNetRequest;
    const check = async (topUrl, initiator) => {
      const res = await dnr.testMatchOutcome({
        url: target,
        type: "script",
        method: "get",
        topUrl,
        initiator,
      });
      return res.matchedRules.some(
        (r) => r.rulesetId === "_dynamic" && r.ruleId === 1,
      );
    };
    return [
      await check("https://127.0.0.1/", "https://ilha.orla.test"),
      await check("https://ilha.orla.test/", "https://127.0.0.1"),
    ];
  }, asset);
  report.topFrameExceptions = scoped;
  assert.deepEqual(scoped, [true, false]);
  pass("A exceção acompanha o site principal e não o iniciador incorporado");
  await prefs({ blocked: ["ads.orla.test"] });
  await until(p, async () =>
    (await chrome.declarativeNetRequest.getDynamicRules()).some(
      (x) => x.id === 2,
    ),
  );
  await until(
    p,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  await web.goto(root + "/blocked");
  assert.equal(await web.evaluate(() => window.sawAd), undefined);
  assert.equal(hits(), 1, "Manual block must not reach the fixture server");
  pass("Bloqueio manual tem prioridade sobre exceção");
  const userBlock = () =>
    p.evaluate(async () => {
      const dnr = chrome.declarativeNetRequest;
      return Promise.all(
        [
          ["https://ads.orla.test/", "main_frame"],
          ["wss://cdn.ads.orla.test/events", "websocket"],
          ["ws://ads.orla.test/stream", "websocket"],
          ["wss://other.orla.test/events", "websocket"],
        ].map(async ([url, type]) => {
          const { matchedRules } = await dnr.testMatchOutcome({
            url,
            type,
            method: "get",
          });
          return matchedRules.some(
            (x) => x.rulesetId === "_dynamic" && x.ruleId === 2,
          );
        }),
      );
    });
  assert.deepEqual(await userBlock(), [true, true, true, false]);
  await prefs({ trusted: [], blocked: [] });
  await until(
    p,
    async () =>
      !(await chrome.declarativeNetRequest.getDynamicRules()).some(
        (x) => x.id === 2,
      ),
  );
  assert.deepEqual(await userBlock(), [false, false, false, false]);
  await web.evaluate(async (src) => {
    window.sawAd = false;
    return new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = script.onerror = () => resolve();
      document.body.append(script);
    });
  }, asset);
  assert.equal(await web.evaluate(() => window.sawAd), false);
  assert.equal(hits(), 1);
  pass("Sem a exceção, a página aberta voltou a bloquear o script");
  pass("Bloqueio de página e de WebSocket em subdomínios e remoção da regra");
  const second = await ctx.newPage();
  await second.goto(root + "/second");
  const ids = await p.evaluate(async (root) => {
    let tabs = await chrome.tabs.query({});
    return ["/blocked", "/second"].map(
      (path) => tabs.find((t) => t.url === root + path).id,
    );
  }, root);
  const group = await p.evaluate(async (ids) => {
    const groupId = await chrome.tabs.group({ tabIds: ids });
    const result = await chrome.tabGroups.update(groupId, {
      title: "Trabalho",
      color: "blue",
    });
    const count = (await chrome.tabs.query({ groupId })).length;
    await chrome.tabs.ungroup(ids);
    return [count, result.title];
  }, ids);
  assert.deepEqual(group, [2, "Trabalho"]);
  pass("Grupo nativo com duas abas e retorno ao espaço normal");
  const split = await p.evaluate(async (ids) => {
    await chrome.tabs.createSplit(ids);
    const tabs = await Promise.all(ids.map((id) => chrome.tabs.get(id)));
    const [left, right] = tabs.map((t) => t.splitViewId);
    await chrome.tabs.unsplit(left);
    return left >= 0 && left === right;
  }, ids);
  assert.equal(split, true);
  pass("Duas páginas em divisão nativa e remoção da divisão");
  await web.bringToFront();
  await web.locator("input").fill("rascunho");
  await until(p, async () =>
    Object.entries(await chrome.storage.session.get(null)).some(
      ([k, v]) => k.startsWith("busy:") && v === true,
    ),
  );
  await p.bringToFront();
  const worker = ctx.serviceWorkers().find((w) => w.url().startsWith(origin));
  assert(worker);
  await worker.evaluate(() => {
    globalThis.realNow = Date.now;
    Date.now = () => globalThis.realNow() + 41 * 60000;
  });
  const sweep = () =>
    p.evaluate(() => chrome.runtime.sendMessage({ cmd: "sweep" }));
  await prefs({ exclude: ["127.0.0.1"] });
  assert.equal(await sweep(), 0);
  await prefs({ exclude: [] });
  assert.equal(await sweep(), 1);
  const discarded = await p.evaluate(async (root) => {
    const all = await chrome.tabs.query({});
    return ["/blocked", "/second"].map(
      (path) => all.find((t) => t.url === root + path)?.discarded,
    );
  }, root);
  assert.deepEqual(discarded, [false, true]);
  await worker.evaluate(() => {
    Date.now = globalThis.realNow;
    delete globalThis.realNow;
  });
  pass(
    "Descarte real com relógio adiantado no worker, exceção e rascunho protegidos",
  );
  const measured = await ctx.newPage();
  await measured.goto(root + "/heap");
  await p.bringToFront();
  await worker.evaluate(() => {
    globalThis.realNow = Date.now;
    Date.now = () => globalThis.realNow() + 3 * 60000;
  });
  assert.equal(await sweep(), 0);
  await prefs({ heapLimit: 1 });
  assert.equal(await sweep(), 1);
  await worker.evaluate(() => {
    Date.now = globalThis.realNow;
    delete globalThis.realNow;
  });
  await prefs({ heapLimit: 0 });
  pass(
    "Meta reduzida no teste antecipa a suspensão por heap sem perder o rascunho",
  );
  const side = await ctx.newPage();
  await side.goto(origin + "panel.html");
  await side.waitForFunction(() => !!document.querySelector(".tabname"));
  await web.bringToFront();
  await side.locator(".tools").waitFor();
  await side.evaluate(() => {
    window.saved = [];
    // Don't open a native Save As dialog in CI. Inspect the actual in-memory PNG.
    chrome.downloads.download = async ({ url, filename, saveAs }) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      window.saved.push([
        img.width,
        img.height,
        filename.endsWith(".png"),
        saveAs,
      ]);
      return 1;
    };
  });
  const getImage = async (n) => {
    await side.waitForFunction(
      (n) =>
        window.saved.length >= n ||
        !!document.querySelector("[role=alert],[role=status]"),
      n,
      { timeout: 20000 },
    );
    const png = await side.evaluate(() => window.saved.at(-1));
    if (!png) throw Error((await side.locator("body").innerText()).slice(-360));
    return png;
  };
  if (headed) {
    execFileSync("xdotool", ["key", "--clearmodifiers", "alt+shift+o"]);
    await web.waitForTimeout(1500);
    await web.bringToFront();
  }
  const expected = await web.evaluate(() => [
    Math.round(innerWidth * devicePixelRatio),
    Math.round(document.documentElement.scrollHeight * devicePixelRatio),
    true,
    true,
  ]);
  await side.getByText("Capturar", { exact: true }).click();
  if (!headed) {
    await side
      .locator("[role=status]")
      .filter({ hasText: "Alt+Shift+O" })
      .waitFor({ timeout: 10000 });
    assert.equal(await side.evaluate(() => window.saved.length), 0);
    pass("Sem o gesto de autorização da aba, nenhuma captura é salva");
  } else {
    const full = await getImage(1);
    report.png = { full, expected };
    assert.deepEqual(full, expected);
    pass("Captura real da página inteira em PNG, diálogo de gravação simulado");
    await web.waitForTimeout(950);
    await side.getByText("Recortar", { exact: true }).click();
    await web.waitForFunction(
      () => !!document.querySelector('div[style*="crosshair"]'),
    );
    await web.mouse.move(100, 100);
    await web.mouse.down();
    await web.mouse.move(275, 320, { steps: 5 });
    await web.mouse.up();
    assert.deepEqual(await getImage(2), [175, 220, true, true]);
    pass("Recorte de região arrastada pelo mouse");
  }
  await web.evaluate(() => {
    document.cookie = "orla_test=1";
    localStorage.setItem("key", "teste");
  });
  assert.equal(
    await p.evaluate(() =>
      chrome.runtime.sendMessage({
        cmd: "clean",
        data: { cookies: true, cache: false, history: false, site: true },
      }),
    ),
    true,
  );
  assert.deepEqual(
    await web.evaluate(() => [document.cookie, localStorage.getItem("key")]),
    ["", null],
  );
  pass("Limpeza seletiva do site no perfil temporário");
  report.ok = true;
} finally {
  fs.writeFileSync("artifacts/features.json", JSON.stringify(report, null, 2));
  await ctx.close();
  server.close();
}
