import { test } from "node:test";
import assert from "node:assert/strict";
import { union } from "../sync/folder";
import { inspect, type Snapshot } from "../sync/archive";
import { derive, seal } from "../sync/crypto";
import { loadFile } from "../sync/vault";
import { activeRules, secureOrigin } from "../core/permissions";
const sample: Snapshot = {
  created: 1000,
  bookmarks: [{ title: "Farol", url: "https://test.local/" }],
  history: [{ title: "Barco", url: "https://example.org/" }],
  extensions: [{ id: "ab".repeat(16), name: "Extensão de teste" }],
  logins: [
    {
      site: "https://example.org",
      user: "usuário",
      password: "senha-sintética",
    },
  ],
};
test("a união preserva logins em conflito sem duplicar links, histórico ou extensões", () => {
  const next = {
    ...sample,
    created: 2000,
    bookmarks: [{ ...sample.bookmarks[0], title: "Revisado" }],
    logins: [{ ...sample.logins[0], password: "valor substituto" }],
  };
  const both = union([next, sample, sample]);
  assert.equal(both.bookmarks[0].title, "Revisado");
  assert.equal(both.logins.length, 2);
  assert.deepEqual(both.history, sample.history);
  assert.deepEqual(both.extensions, sample.extensions);
  assert.deepEqual(union([both, both]), both);
  assert.throws(() =>
    union([
      {
        ...sample,
        history: Array.from({ length: 10001 }, (_, i) => ({
          url: "https://example.org/" + i,
          title: "T",
        })),
      },
    ]),
  );
});
test("backup cifrado filtra protocolos e identificadores inválidos e separa cofre de sync", async () => {
  const pass = "teste-nunca-usar-aba-1";
  const data = {
    ...sample,
    history: [...sample.history, { url: "javascript:alert(1)", title: "ruim" }],
    extensions: [...sample.extensions, { id: "*", name: "ruim" }],
  };
  const encrypted = await seal(data, await derive(pass), "sync");
  const file = new File([JSON.stringify(encrypted)], "backup.json");
  assert(!/example.org|usuário|Barco/.test(await file.text()));
  await assert.rejects(loadFile(file, "vault"));
  const payload = await loadFile(file, "sync");
  await assert.rejects(inspect(payload, "teste-nunca-usar-aba-2"));
  assert.deepEqual(await inspect(payload, pass), sample);
});
test("permissões usam origem HTTPS exata, expiram e jamais concedem acesso silencioso", () => {
  const now = 123456;
  const rule = {
    kind: "camera",
    action: "block",
    origin: "https://loja.test:8443",
    until: now + 10000,
  };
  assert.equal(secureOrigin("https://loja.test:8443/login?k=v#x"), rule.origin);
  for (const value of [
    "http://demo.test",
    "https://a:b@demo.test",
    "*://*.tld",
    "*.example.org",
    "file:///tmp/foo",
    "javascript:alert(1)",
  ])
    assert.throws(() => secureOrigin(value));
  assert.deepEqual(
    activeRules(
      [
        rule,
        rule,
        { ...rule, action: "allow" },
        { ...rule, kind: "constructor" },
        { ...rule, origin: "invalid" },
      ],
      now,
    ),
    [rule],
  );
  assert.deepEqual(activeRules([rule], rule.until), []);
});
