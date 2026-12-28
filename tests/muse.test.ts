import assert from "node:assert/strict";
import { test } from "node:test";
import { museSources, preparePage, prepareTabs } from "../core/muse";

function sample(id: number, title: string): Partial<chrome.tabs.Tab> {
  return {
    id,
    title,
    windowId: 1,
    active: false,
    url: "https://example.test/article?secret=" + id,
  };
}
test("Muse considera apenas abas web comuns, sem títulos contendo endereços ou caracteres de controle", () => {
  const item = sample(
    1,
    "Comida\nvegetariana \u202e https://example.test/a?secret=123",
  );
  const all = museSources([
    item,
    sample(2, "www.foo.test/a?b=c"),
    sample(3, "example.test/some/path"),
    { ...item, incognito: true },
    { ...item, pendingUrl: "https://redirect.test/" },
    { ...item, url: "chrome://settings" },
    { ...item, url: "javascript:void(0)" },
    { ...item, url: "https://user:pass@private.test" },
    { ...item, id: undefined },
    { ...item, url: "invalid" },
  ]);
  assert.deepEqual(
    all.map((t) => t.title),
    ["Comida vegetariana", "Aba 2", "Aba 3"],
  );
  const draft = prepareTabs(all);
  assert(!/example|secret|pass|private|https:|test\//.test(draft.text));
  assert(draft.text.includes("Comida vegetariana"));
  assert.equal(draft.clipped, false);
});
test("Muse limita os trechos e avisa quando a prévia é parcial", () => {
  const selected = preparePage({
    selected: true,
    text: "\u202ATrecho público",
    clipped: false,
  });
  assert.equal(selected.label, "Trecho selecionado");
  assert(!selected.text.includes("\u202A"));
  const page = preparePage({
    text: "q".repeat(10000) + "fim",
    selected: false,
    clipped: false,
  });
  assert.equal(page.clipped, true);
  assert(!page.text.includes("fim"));
  const tabs = prepareTabs(
    museSources(Array.from({ length: 60 }, (_, i) => sample(i, "Local " + i))),
  );
  assert(tabs.clipped);
  assert(tabs.text.includes("Local 49"));
  assert(!tabs.text.includes("Local 50"));
  assert.throws(() =>
    preparePage({ selected: false, text: "  ", clipped: false }),
  );
  assert.throws(() => prepareTabs([]));
});
