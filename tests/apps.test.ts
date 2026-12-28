import test from "node:test";
import assert from "node:assert/strict";
import {
  appOrigins,
  getApps,
  makeApp,
  moveApp,
  saveApps,
  socialApps,
} from "../core/apps";

test("barra de apps usa HTTPS, preserva caminhos e rejeita credenciais, esquemas ativos e controles", () => {
  assert.deepEqual(
    socialApps.map((app) => app.id),
    ["whatsapp", "instagram", "discord", "x", "telegram", "muse"],
  );
  assert.equal(socialApps[0].url, "https://web.whatsapp.com/");
  assert.equal(socialApps.at(-1)?.url, "https://muse.ai/");
  const app = makeApp("  Revista  ", "meu.site.test/leitura?edicao=2#novas");
  assert.equal(app.name, "Revista");
  assert.equal(app.url, "https://meu.site.test/leitura?edicao=2#novas");
  assert.notEqual(makeApp("Revista", app.url).id, app.id);
  for (const value of [
    "",
    "http://site.test",
    "custom.scheme://site.test",
    "https://.",
    "https://mail..test",
    "ftp://site.test",
    "javascript:alert(1)",
    "data:text/plain,text",
    "file:///tmp/arquivo",
    "chrome://settings",
    "https://usuario:senha@site.test/",
    "https://@site.test",
    "https://site.test/a b",
    "https:///site.test",
    "//site.test",
    "https://site.test\\@outra.test",
    "https://site.test/\u202e",
    "https://",
  ]) {
    assert.throws(() => makeApp("App", value));
  }
  for (const name of ["", "  ", "Nome\u202e", "Falso\nsite"])
    assert.throws(() => makeApp(name, "https://site.test"));
});

test("seletor de site aberto oferece só origens HTTPS e omite conversas e dados privados", () => {
  const sites = appOrigins(
    [
      { url: "https://mail.test/inbox?key=demo#secreto" },
      { url: "https://mail.test/thread/100" },
      { url: "http://unsafe.test" },
      { url: "https://private.test/", incognito: true },
      { url: "https://user:secret@credentials.test/" },
      { url: "https://web.whatsapp.com/chat" },
      { url: "https://active.test:8080/private", active: true },
      { url: "chrome://history" },
      {},
      { url: "..." },
    ],
    socialApps,
  );
  assert.deepEqual(sites, [
    { host: "active.test:8080", url: "https://active.test:8080/" },
    { host: "mail.test", url: "https://mail.test/" },
  ]);
});

test("mover um app usa a posição atual e nunca recria um atalho removido", () => {
  const start = socialApps.slice(0, 3);
  const move = moveApp(start[1].id, -1);
  const moved = move(start);
  assert.deepEqual(moved, [start[1], start[0], start[2]]);
  assert.deepEqual(move(moved), moved);
  assert.deepEqual(move([start[0], start[2]]), [start[0], start[2]]);
  assert.deepEqual(moveApp(start[2].id, 1)(start), start);
  assert.deepEqual(start, socialApps.slice(0, 3));
});

test("edições da barra são independentes das preferências e uma lista vazia é válida", async () => {
  const local: Record<string, unknown> = { prefs: { theme: "black" } };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: {
      storage: {
        local: {
          get: async (key: string) => ({ [key]: structuredClone(local[key]) }),
          set: async (data: Record<string, unknown>) =>
            Object.assign(local, structuredClone(data)),
        },
      },
    },
  });
  try {
    const defaults = await getApps();
    assert.deepEqual(defaults, socialApps);
    defaults[0].name = "Alterado";
    assert.equal((await getApps())[0].name, "WhatsApp");
    const site = makeApp("Webmail", "mail.orla.test");
    await saveApps([site, socialApps[0]]);
    assert.deepEqual(await getApps(), [site, socialApps[0]]);
    await assert.rejects(saveApps([site, makeApp("Outro", site.url)]));
    await assert.rejects(
      saveApps([site, { ...site, url: "https://other.orla.test/" }]),
    );
    await assert.rejects(
      saveApps([{ ...socialApps[0], url: "https://other.orla.test/" }]),
    );
    assert.deepEqual(await getApps(), [site, socialApps[0]]);
    local.apps = [null, { url: "javascript:alert(1)" }, site];
    assert.deepEqual(await getApps(), [site]);
    assert.equal((local.apps as unknown[]).length, 3);
    await saveApps([]);
    assert.deepEqual(await getApps(), []);
    assert.deepEqual(local.prefs, { theme: "black" });
  } finally {
    if (previous) Object.defineProperty(globalThis, "chrome", previous);
    else Reflect.deleteProperty(globalThis, "chrome");
  }
});
