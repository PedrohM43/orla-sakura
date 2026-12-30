// Make sure advanced edits in the official filter editor stay in the right
// session. All sites and profiles are local fixtures.
import assert from "node:assert/strict";
import {
  privateBrowser,
  privateWindow,
  engineOrigin,
} from "./private-browser.mjs";
import { until } from "./until.mjs";
import { setTimeout as wait } from "node:timers/promises";
import { createServer } from "node:http";

const server = createServer((req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.url.endsWith(".js")) {
    res.setHeader("Content-Type", "text/javascript");
    res.end('window.scripts.push("' + req.url.slice(1, -3) + '")');
    return;
  }
  res.setHeader("Content-Type", "text/html");
  res.end(
    '<!doctype html><title>Exemplo</title><script>window.scripts=[]</script><script src="regular-sample.js"></script><script src="private-sample.js"></script><script src="ordinary.js"></script><main>Leitura</main>',
  );
});
const { page, ctx, close } = await privateBrowser({
  full: true,
  args: [
    "--host-resolver-rules=MAP filters.orla.test 127.0.0.1,MAP * ~NOTFOUND",
  ],
});
const ready = (home) =>
  until(
    home,
    async () =>
      (
        await chrome.runtime.sendMessage({
          cmd: "orla-ublock",
          action: "status",
        })
      )?.ready,
  );
async function open(home, isPrivate) {
  await ready(home);
  const opened = ctx.waitForEvent("page");
  assert.equal(
    await home.evaluate(() =>
      chrome.runtime.sendMessage({ cmd: "orla-ublock", action: "filters" }),
    ),
    true,
  );
  const editor = await opened;
  await editor.waitForURL(engineOrigin + "dashboard.html#1p-filters.html");
  assert.equal(
    await editor.evaluate(() => chrome.extension.inIncognitoContext),
    isPrivate,
  );
  const f = editor.frameLocator("#iframe");
  await f.locator("#userFilters .CodeMirror").waitFor();
  await until(
    editor,
    () =>
      document
        .querySelector("iframe")
        ?.contentDocument?.querySelector("#enableMyFilters input")?.checked,
  );
  await wait(300);
  const value = () =>
    f
      .locator("#userFilters .CodeMirror")
      .evaluate((el) => el.CodeMirror.getValue().trim());
  const save = async (filter) => {
    await f
      .locator("#userFilters .CodeMirror")
      .evaluate((el, s) => el.CodeMirror.setValue(s + "\n"), filter);
    await f.locator("#userFiltersApply").click();
    await until(
      editor,
      () =>
        document
          .querySelector("iframe")
          .contentDocument.querySelector("#userFiltersApply").disabled,
    );
    await wait(950);
  };
  return { value, save, editor };
}
async function verify(home, expected) {
  const opened = ctx.waitForEvent("page");
  await home.evaluate(
    async (port) =>
      chrome.tabs.create({ url: "http://filters.orla.test:" + port + "/" }),
    server.address().port,
  );
  const tab = await opened;
  await tab.locator("main").waitFor();
  assert.deepEqual(await tab.evaluate(() => window.scripts), expected);
  await tab.close();
}
try {
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const normal = await open(page, false);
  const base = "/regular-sample.js$script,domain=filters.orla.test";
  const secret = "/private-sample.js$script,domain=filters.orla.test";
  await normal.save(base);
  assert.equal(await normal.value(), base);
  await normal.editor.close();
  await verify(page, ["private-sample", "ordinary"]);
  console.log("Filtro cadastrado pelo painel avançado e aplicado OK");
  const home = await privateWindow(ctx, page);
  const temporary = await open(home, true);
  assert.equal(await temporary.value(), base);
  await temporary.save(base + "\n" + secret);
  await temporary.editor.close();
  await verify(home, ["ordinary"]);
  await verify(page, ["private-sample", "ordinary"]);
  console.log("Regras específicas de cada contexto OK");
  await home.close();
  await wait(1700);
  const check = await open(page, false);
  assert.equal(await check.value(), base);
  await check.editor.close();
  const fresh = await privateWindow(ctx, page);
  await ready(fresh);
  await verify(fresh, ["private-sample", "ordinary"]);
  console.log("A nova sessão herdou somente o filtro salvo no perfil comum OK");
} finally {
  server.close();
  await close();
}
