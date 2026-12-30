// A real disposable browser, extension and loopback server. All site requests
// stay on this machine. testMatchOutcome only simulates the public URL samples.
import { browser, origin, ext } from "./browser.mjs";
import { railButton, clickInPanel } from "./pane-controls.mjs";
import { story } from "./article.mjs";
import { until } from "./until.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import fs from "node:fs";
import path from "node:path";

const seen = [],
  blocked = [],
  errors = [];
const domain = "leitura.orla.test",
  outside = "leitora.ilha.test";
const src = (host) => "http://" + host + ":" + server.address().port;
const sheet =
  story.match(/<style>([\s\S]*?)<\/style>/)[1] +
  "#promo{display:block;width:100%;border:1px solid #d5c6b2;border-radius:6px;text-align:center;padding:12px;margin:8px 0 21px;color:#74583a;background:#f7eddf;font:500 15px/1.6 system-ui} .ad_banner{display:block} #embed{width:200px;height:68px} ";
const server = createServer((req, res) => {
  const url = new URL(req.url, src(domain)),
    host = req.headers.host.split(":")[0];
  const out = (kind, body) => {
    res.writeHead(200, {
      "Content-Type": kind,
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'self'; img-src 'self' data:; script-src 'self' http:; frame-src http:",
    });
    res.end(body);
  };
  if (url.pathname.endsWith(".js")) {
    seen.push(host + url.pathname);
    return out(
      "text/javascript",
      "(window.files ||= []).push(" +
        JSON.stringify(host + url.pathname) +
        ");",
    );
  }
  if (url.pathname === "/costa.png")
    return out("image/png", fs.readFileSync(path.join(ext, "coast.png")));
  if (url.pathname === "/story.css") return out("text/css", sheet);
  const ads =
    '<div class="ad_banner">Espaço comercial</div><div data-ad-client="info" data-ad-slot="slot">Banner</div>';
  if (url.pathname === "/child")
    return out(
      "text/html; charset=utf-8",
      '<html><body><a href="/clicked">Quadro</a>' + ads + "</body></html>",
    );
  const scripts = [
    "ads.orla.test",
    "ads-library.globo.com",
    "stats.orla.test",
    "pagead2.googlesyndication.com",
    "cdn.orla.test",
  ]
    .map(
      (h, i) =>
        '<script src="' +
        src(h) +
        "/probe" +
        i +
        (i === 2 ? ".beacon.min" : "") +
        '.js"></script>',
    )
    .join("");
  return out(
    "text/html; charset=utf-8",
    story
      .replace(
        /<style>[\s\S]*?<\/style>/,
        '<link rel="stylesheet" href="/story.css">',
      )
      .replace("</head>", scripts + "</head>")
      .replace("<main>", "<main>" + ads)
      .replace(
        "<article>",
        (url.pathname === "/pick"
          ? '<div id="promo">Receba a nossa newsletter todas as manhãs</div>'
          : "") + "<article>",
      )
      .replace(
        "</main>",
        '<iframe id="embed" src="' +
          src(outside) +
          '/child"></iframe><form><input aria-label="Nota" value="Em edição"></form></main>',
      ),
  );
});
const report = {};
const label = "Bloqueador de anúncios";
const shots = process.env.ORLA_SHIELD_SHOTS;
const shot = async (page, name) => {
  if (!shots) return;
  fs.mkdirSync(shots, { recursive: true });
  await page.mouse.move(10, 3);
  await page.screenshot({
    path: path.join(shots, name + ".png"),
    animations: "disabled",
  });
};
async function drawer(page) {
  for (let i = 0; i < 100; i++) {
    const frame = page
      .frames()
      .find((f) => f.url().startsWith(origin + "surface.html"));
    if (
      frame &&
      (await frame
        .locator(".orla-shield")
        .isVisible()
        .catch(() => false))
    )
      return frame;
    if (i === 6) await railButton(page, label);
    await delay(70);
  }
  await shot(page, "falha");
  throw Error("Escudo indisponível.");
}
const isShown = async (page, selector, visible) => {
  await page.locator(selector).waitFor({ state: "attached" });
  await page
    .locator(selector)
    .waitFor({ state: visible ? "visible" : "hidden", timeout: 5000 });
};
const generic = (p, on) => isShown(p, ".ad_banner", !on);
const waitUntil = async (f, name) => {
  for (let i = 0; i < 100; i++) {
    if (await f()) return;
    await delay(70);
  }
  throw Error(name);
};
let ctx;
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
try {
  const run = await browser({
    args: [
      "--no-proxy-server",
      "--host-resolver-rules=MAP *.orla.test 127.0.0.1,MAP *.ilha.test 127.0.0.1,MAP *.globo.com 127.0.0.1,MAP *.googlesyndication.com 127.0.0.1,MAP * ~NOTFOUND",
    ],
  });
  ctx = run.ctx;
  const home = run.page;
  await home.waitForURL(origin + "index.html");
  await until(
    home,
    async () => !!(await chrome.storage.session.get("started")).started,
  );
  const status = () =>
    home.evaluate(async () => ({
      lists: await chrome.declarativeNetRequest.getEnabledRulesets(),
      error: (await chrome.storage.local.get("policyError")).policyError,
      version: chrome.runtime.getManifest().version,
      rules: await chrome.declarativeNetRequest.getDynamicRules(),
      totals: (await chrome.storage.local.get("orlaShieldTotals"))
        .orlaShieldTotals,
    }));
  const initial = await status();
  report.version = initial.version;
  assert.equal(initial.error, "");
  assert.deepEqual(initial.lists.sort(), [
    "ads",
    "base",
    "builtin",
    "community",
    "portuguese",
    "privacy",
    "regional",
    "servers",
    "threat",
  ]);
  const homeShield = home.getByRole("button", { name: label, exact: true });
  await homeShield.click();
  await home
    .getByRole("switch", { name: "Bloqueador geral", exact: true })
    .waitFor();
  assert.equal(await home.locator(".shield-numbers b").last().innerText(), "6");
  await home.evaluate(() => document.fonts.ready);
  await shot(home, "escudo-inicio");
  await homeShield.click();
  await home.locator(".orla-shield").waitFor({ state: "hidden" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8500);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) => {
    if (r.url().endsWith(".js")) blocked.push(r.failure()?.errorText);
  });
  await page.goto(src(domain) + "/");
  const checkPage = async (on) => {
    await isShown(page, "article", true);
    await isShown(page, "[data-ad-slot]", !on);
    await generic(page, on);
    const child = page.frames().find((f) => f.url().endsWith("/child"));
    await generic(child, on);
    assert.equal(await page.locator("input").inputValue(), "Em edição");
    assert.equal(
      await page.locator("img").evaluate((el) => el.naturalWidth > 0),
      true,
    );
    const files = await page.evaluate(() => window.files);
    assert(files.includes("cdn.orla.test/probe4.js"));
    if (on) assert.deepEqual(files, ["cdn.orla.test/probe4.js"]);
    else assert.equal(files.length, 5);
  };
  await checkPage(true);
  assert.deepEqual(seen, ["cdn.orla.test/probe4.js"]);
  assert.equal(blocked.length, 4);
  const first = await until(
    home,
    async () => {
      const tab = (
        await chrome.tabs.query({ active: true, currentWindow: true })
      )[0];
      const key = "orla-shield:" + tab.id;
      const counts = (await chrome.storage.session.get(key))[key];
      return (
        counts &&
        Object.values(counts).reduce((a, b) => a + b, 0) === 4 &&
        counts
      );
    },
    undefined,
    { timeout: 5000 },
  );
  report.first = {
    blocked: blocked.slice(),
    seen: seen.slice(),
    counts: first,
  };
  const match = async (
    url,
    type = "script",
    initiator = "https://teste.orla.test",
  ) =>
    home.evaluate(
      async (request) =>
        (
          await chrome.declarativeNetRequest.testMatchOutcome(request)
        ).matchedRules.map((r) => r.rulesetId),
      { url, type, initiator },
    );
  const pt = "https://ads-library.globo.com/demo.js";
  const ub = "https://zergnet.com/zerg-inf-multi.min.js";
  const normal = "https://static.orla.test/assets/story.js";
  const sample = {
    portuguese: await match(pt),
    community: await match(ub),
    control: await match(normal),
  };
  assert(sample.portuguese.includes("portuguese"));
  assert(sample.community.includes("community"));
  assert(!sample.control.some((s) => s !== "base"));
  report.samples = sample;
  let frame = await drawer(page);
  const toggle = (name) => frame.getByRole("switch", { name, exact: true });
  const details = (name) => frame.locator("summary").filter({ hasText: name });
  const button = (name) => frame.getByRole("button", { name, exact: true });
  const click = clickInPanel;
  const pauseLabel = "Bloquear anúncios em " + domain;
  await toggle(pauseLabel).waitFor();
  await click(details("Ver por categoria"));
  await shot(page, "escudo");
  await click(details("Ver por categoria"));
  await click(details("Listas de filtros"));
  if (shots) await page.setViewportSize({ width: 1440, height: 1024 });
  await shot(page, "escudo-listas");
  if (shots) await page.setViewportSize({ width: 1440, height: 900 });
  for (const [key, title, url] of [
    ["portuguese", "EasyList Português", pt],
    ["community", "uBlock Origin · uAssets", ub],
    [
      "regional",
      "AdGuard · Português e espanhol",
      "https://simpleads.com.br/test.js",
    ],
    ["servers", "Servidores · Peter Lowe", "https://180hits.de/test.js"],
  ]) {
    await click(toggle(title));
    await waitUntil(
      async () => !(await status()).lists.includes(key),
      "Desligar " + key,
    );
    assert(!(await match(url)).includes(key));
    if (key === "community") {
      assert(
        (await match("https://succeedscene.com/asset.js")).includes(
          "ads_standalone",
        ),
      );
    }
    await click(toggle(title));
    await waitUntil(
      async () => (await status()).lists.includes(key),
      "Ativar " + key,
    );
    assert((await match(url)).includes(key));
    if (key === "community") {
      // Several current lists block this same hostname at equal priority.
      // Chromium chooses just one. Verify its action, not its ordering.
      const hits = await home.evaluate(
        async () =>
          (
            await chrome.declarativeNetRequest.testMatchOutcome({
              url: "https://succeedscene.com/asset.js",
              type: "script",
              initiator: "https://teste.orla.test",
            })
          ).matchedRules,
      );
      assert(
        hits.some(
          (r) =>
            ["community", "servers", "ads"].includes(r.rulesetId) &&
            JSON.parse(
              fs.readFileSync(path.join(ext, "rules", r.rulesetId + ".json")),
            ).some((x) => x.id === r.ruleId && x.action.type === "block"),
        ),
      );
    }
  }
  await click(details("Listas de filtros"));
  const trust = async (paused) => {
    await click(toggle(pauseLabel));
    await waitUntil(
      async () =>
        (await status()).rules.some(
          (r) => r.id === 1 && r.condition.topDomains?.includes(domain),
        ) === paused,
      "Pausa por site",
    );
    assert.equal(await page.locator("input").inputValue(), "Em edição");
    const loaded = page.waitForEvent("load");
    await click(button("Recarregar página"));
    await loaded;
    await checkPage(!paused);
  };
  await trust(true);
  report.paused = (await page.evaluate(() => window.files)).length;
  assert(
    (
      await match("https://cdn.orla.test/info", "xmlhttprequest", src(domain))
    ).includes("base"),
  );
  frame = await drawer(page);
  await shot(page, "escudo-pausa");
  await page.goto(src(outside) + "/");
  await checkPage(true);
  await page.goto(src(domain) + "/pick");
  await checkPage(false);
  frame = await drawer(page);
  await trust(false);
  frame = await drawer(page);
  await waitUntil(
    async () =>
      (await frame.locator(".shield-numbers b").first().innerText()) === "4",
    "Contador após retomar",
  );
  const point = async (selector) => {
    const node = page.locator(selector);
    await node.scrollIntoViewIfNeeded();
    const box = await node.boundingBox();
    await page.mouse.click(
      box.x + Math.min(35, box.width / 2),
      box.y + Math.min(15, box.height / 2),
    );
  };
  await click(button("Bloquear elemento"));
  await railButton(page, "Cancelar", false);
  await railButton(page, "Mover para cima");
  await point("#embed");
  await railButton(page, "Bloquear", false);
  assert(page.frames().some((f) => f.url().endsWith("/child")));
  await railButton(page, "Trocar");
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.scrollTo(0, 0));
  assert.equal(await page.locator("#embed").isVisible(), true);
  assert.equal(
    (await home.evaluate(() => chrome.storage.local.get("prefs"))).prefs
      .personalFilters,
    "",
  );
  await click(button("Bloquear elemento"));
  await railButton(page, "Cancelar", false);
  await point("#promo");
  await railButton(page, "Bloquear", false);
  await shot(page, "escudo-elemento");
  await railButton(page, "Bloquear");
  await isShown(page, "#promo", false);
  await page.reload();
  await isShown(page, "#promo", false);
  frame = await drawer(page);
  await click(details("Ocultos neste site"));
  await click(frame.locator(".shield-rule"));
  await frame.getByText(/Filtro removido/).waitFor();
  await page.reload();
  await checkPage(true);
  await isShown(page, "#promo", true);
  report.element = "confirmado, persistente e removido";
  frame = await drawer(page);
  await click(details("Meus filtros"));
  const editor = frame.getByRole("textbox", {
    name: "Editar filtros pessoais",
  });
  await editor.fill("||cdn.orla.test^\ntexto inválido");
  await click(button("Salvar filtros"));
  await frame.getByRole("alert").filter({ hasText: "linha 2" }).waitFor();
  assert(!(await status()).rules.length);
  await editor.fill("||cdn.orla.test^$script,domain=" + domain);
  await click(button("Salvar filtros"));
  await waitUntil(
    async () => (await status()).rules.some((r) => r.id === 1000),
    "Filtro pessoal",
  );
  await page.reload();
  assert.equal(await page.evaluate(() => window.files), undefined);
  await isShown(page, "article", true);
  frame = await drawer(page);
  await click(details("Meus filtros"));
  await frame
    .getByRole("textbox", { name: "Editar filtros pessoais" })
    .fill("||cdn.orla.test^\n@@||cdn.orla.test^$script,domain=" + domain);
  await click(button("Salvar filtros"));
  await waitUntil(
    async () => (await status()).rules.some((r) => r.id === 2001),
    "Exceção pessoal",
  );
  await page.reload();
  await checkPage(true);
  report.personal = "rejeição atômica, bloqueio e exceção";
  frame = await drawer(page);
  await click(toggle("Bloqueador geral"));
  await waitUntil(
    async () => (await status()).lists.length === 2,
    "Pausa global",
  );
  assert.deepEqual((await status()).lists.sort(), ["base", "threat"]);
  assert.deepEqual((await status()).rules, []);
  await page.reload();
  await checkPage(false);
  frame = await drawer(page);
  await click(toggle("Bloqueador geral"));
  await waitUntil(async () => (await status()).lists.length === 9, "Retomar");
  await page.reload();
  await checkPage(true);
  report.restored = true;
  await ctx.route(/^https:\/\/www\.(?:uol\.com\.br|youtube\.com)\//, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><link rel="icon" href="data:,"><article>Matéria</article><div data-adunit>Conteúdo mantido</div><div class="advertisementArea--showLabel">Oferta</div><div class="bg-banner">Promoção</div><ytd-rich-item-renderer id="spot"><ytd-ad-slot-renderer>Patrocinado</ytd-ad-slot-renderer></ytd-rich-item-renderer><ytd-rich-item-renderer id="real">Vídeo normal</ytd-rich-item-renderer><div class="ad_banner">Publicidade</div>',
    }),
  );
  await page.goto("https://www.uol.com.br/");
  await isShown(page, ".advertisementArea--showLabel", false);
  await isShown(page, ".bg-banner", false);
  await isShown(page, "[data-adunit]", true);
  await isShown(page, "article", true);
  await page.goto("https://www.youtube.com/");
  await isShown(page, "#spot", false);
  await isShown(page, "#real", true);
  await isShown(page, ".advertisementArea--showLabel", true);
  await page.evaluate(() => {
    const x = document.createElement("ytd-display-ad-renderer");
    x.textContent = "Inserção tardia";
    document.body.append(x);
  });
  await isShown(page, "ytd-display-ad-renderer", false);
  report.synthetic = "UOL e YouTube com conteúdo local e inserção tardia";
  report.errors = errors;
  assert.deepEqual(errors, []);
  assert.equal((await status()).error, "");
  assert.equal(ctx.pages().length, 2);
  console.log(JSON.stringify(report, null, 2));
} catch (e) {
  if (ctx?.pages().length)
    await shot(ctx.pages().at(-1), "falha").catch(() => {});
  console.error(
    "Pedidos observados",
    seen.slice(0, 8),
    blocked.slice(0, 5),
    errors,
  );
  throw e;
} finally {
  await ctx?.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
