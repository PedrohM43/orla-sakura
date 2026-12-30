import test from "node:test";
import assert from "node:assert/strict";
import { changesPolicy, defaults } from "../core/settings";
import {
  allowedSelector,
  parsePersonal,
  personalID,
  textLimit,
} from "../shields/personal";
import { category, zero, total } from "../shields/stats";
import { visualCSS, type VisualIndex } from "../shields/visual";

const lists: VisualIndex = {
  ads: {
    generic: [".promo", ".keep", "#a1"],
    sites: {
      "example.test": [["#pub", ".keep"], [".keep"], false, false],
      "plain.test": [[".local"], [], true, false],
      "except.test": [[".local"], [], false, true],
    },
  },
  privacy: { generic: [], sites: {} },
  regional: { generic: [".regional"], sites: {} },
  community: {
    generic: [".community"],
    sites: { "read.example.test": [[], [".promo"], false, false] },
  },
  portuguese: {
    generic: [".portugues"],
    sites: { "example.test": [[".patrocinado"], [], false, false] },
  },
};
test("O modo padrão ativa as duas listas adicionais sem mudar a escolha em um perfil atualizado", () => {
  assert(
    defaults.adBlock &&
      defaults.youtubeAds &&
      defaults.hideAds &&
      defaults.portugueseFilters &&
      defaults.communityFilters,
  );
  assert(
    !changesPolicy(
      { mode: "strict" },
      { mode: "strict", adBlock: true, personalFilters: "" },
    ),
  );
  for (const k of [
    "adBlock",
    "youtubeAds",
    "hideAds",
    "portugueseFilters",
    "communityFilters",
    "regionalFilters",
    "serverFilters",
  ] as const)
    assert(changesPolicy(defaults, { ...defaults, [k]: false }));
  assert(
    changesPolicy(defaults, { ...defaults, personalFilters: "! comentário" }),
  );
  assert(!changesPolicy(defaults, { ...defaults, theme: "light" }));
});
test("Filtros manuais separam recursos, iniciador, relação de origem e exceção por caminho", () => {
  const { network: n, cosmetic: c } = parsePersonal(
    "! comentário\n||Ads.EXAMPLE.test^$3p,script,image,domain=site.test|loja.test\n||Ads.EXAMPLE.test^$3p,script,image,domain=site.test|loja.test\n@@||ads.example.test/file-*.png$image\nsite.test##.x\nsite.test#@#.y\n||outro.test^",
  );
  assert.equal(n.length, 3);
  assert.deepEqual(n[0].condition, {
    requestDomains: ["ads.example.test"],
    domainType: "thirdParty",
    resourceTypes: ["script", "image"],
    initiatorDomains: ["site.test", "loja.test"],
  });
  assert.equal(n[0].action.type, "block");
  assert.equal(n[1].action.type, "allow");
  assert.equal(n[1].condition.urlFilter, "||ads.example.test/file-*.png");
  assert(n[0].priority! < n[1].priority! && n[1].priority! < 100);
  assert.deepEqual(n[2].condition.excludedResourceTypes, ["main_frame"]);
  assert(n.every((r) => personalID(r.id)));
  assert(!personalID(2) && !personalID(1300) && !personalID(2300));
  assert.deepEqual(c, [
    { host: "site.test", selector: ".x", keep: false },
    { host: "site.test", selector: ".y", keep: true },
  ]);
});
test("Uma linha incompatível ou acima dos limites invalida o lote inteiro", () => {
  for (const line of [
    "||xxx^",
    "||a.test^$important",
    "||a.test^$document",
    "||a.test^$3p,1p",
    "||a.test^$script,unknown",
    "||a.test^$domain=home.test|",
    "||a.test^$domain=foo.test,domain=bar.test",
    "||a.test^$redirect=abc",
    "||.test^",
    "||a.test^$script,,frame",
    "##.x",
    "a.test##+js(alert)",
    "a.test##body",
    "a.test##.x,html",
    "a.test#@#*",
    "a.test##input[type=text]",
    "a.test##.x {background:url(x)}",
    "@@*",
    "a.test##.x>form>input",
  ]) {
    assert.throws(() => parsePersonal("||ok.test^\n" + line), /linha 2/, line);
  }
  assert.throws(() => parsePersonal("!".repeat(textLimit + 1)));
  const series = Array.from({ length: 301 }, (_, i) => "||x" + i + ".test^");
  assert.equal(
    parsePersonal(series.slice(0, 300).join("\n")).network.length,
    300,
  );
  assert.throws(() => parsePersonal(series.join("\n")), /300/);
  assert(allowedSelector("#box > div.x:nth-of-type(2) > span.c"));
  assert(
    !allowedSelector("main > .x") && !allowedSelector(".a:nth-of-type(0)"),
  );
});
test("O site principal controla a pausa, o documento controla a ocultação", () => {
  const p = { ...defaults, trusted: ["amigo.test"] };
  assert.equal(visualCSS(lists, p, "example.test", "news.amigo.test"), "");
  const css = visualCSS(lists, p, "read.example.test", "naoamigo.test");
  for (const name of ["#pub", ".patrocinado", "#a1", ".community"])
    assert(css.includes(name));
  for (const name of [".promo", ".keep"]) assert(!css.includes(name));
  assert(
    !visualCSS(lists, p, "badexample.test", "fora.test").includes(
      ".patrocinado",
    ),
  );
  const limited = visualCSS(
    lists,
    { ...p, communityFilters: false, portugueseFilters: false },
    "read.example.test",
    "fora.test",
  );
  assert(
    limited.includes(".promo") &&
      !limited.includes(".community") &&
      !limited.includes(".patrocinado"),
  );
  assert(!visualCSS(lists, p, "amigo.test", "fora.test").includes("#pub"));
  assert(visualCSS(lists, p, "amigo.test", "fora.test").includes(".promo"));
});
test("Exceções visuais e escolha individual têm escopo próprio, sem desativar a navegação", () => {
  const p = {
    ...defaults,
    personalFilters:
      "plain.test##.selecionado\nplain.test#@#.local\nexcept.test##.selecionado\nexample.test#@##pub",
  };
  const plain = visualCSS(lists, p, "plain.test", "plain.test");
  assert(
    plain.includes(".selecionado") &&
      !plain.includes(".local") &&
      !plain.includes(".promo"),
  );
  const manual = visualCSS(lists, p, "except.test", "except.test");
  assert(manual.includes(".selecionado") && !manual.includes(".local"));
  assert(!visualCSS(lists, p, "example.test", "example.test").includes("#pub"));
  assert(
    visualCSS(
      lists,
      { ...p, personalFilters: "example.test##.keep" },
      "example.test",
      "example.test",
    ).includes(".keep"),
  );
  assert(
    visualCSS(
      lists,
      { ...p, hideAds: false },
      "plain.test",
      "plain.test",
    ).includes(".selecionado"),
  );
  assert.equal(
    visualCSS(lists, { ...p, adBlock: false }, "plain.test", "plain.test"),
    "",
  );
  assert(!visualCSS(lists, p, "localhost", "localhost").includes(".promo"));
  assert(
    !visualCSS(lists, p, "notyoutube.com", "notyoutube.com").includes(
      "ytd-ad-slot-renderer",
    ),
  );
  assert(
    visualCSS(lists, p, "www.youtube.com", "www.youtube.com").includes(
      "ytd-ad-slot-renderer",
    ),
  );
});
test("Contador desconsidera permissões, cabeçalhos, redirecionamentos e IDs desconhecidos", () => {
  const allow = {
    ads: new Set([5]),
    privacy: new Set([6]),
    community: new Set([7]),
  };
  assert.equal(
    category("ads_standalone", 2, { ads_standalone: new Set([2]) }),
    undefined,
  );
  assert.equal(category("privacy_standalone", 1, {}), "privacy");
  for (const [name, id] of [
    ["base", 1],
    ["base", 2],
    ["base", 3],
    ["strict", 3],
    ["ads", 5],
    ["privacy", 6],
    ["community", 7],
    ["_dynamic", 1],
    ["_dynamic", 2001],
    ["_session", 42],
    ["new", 1],
  ] as const)
    assert.equal(category(name, id, allow), undefined);
  const n = zero();
  for (const [name, id] of [
    ["ads", 6],
    ["portuguese", 5],
    ["community", 22],
    ["privacy", 2],
    ["threat", 1],
    ["_dynamic", 2],
    ["_dynamic", 1003],
    ["strict", 1],
  ] as const)
    n[category(name, id, allow)!]++;
  assert.equal(total(n), 8);
  assert.deepEqual(n, { ads: 2, privacy: 2, threat: 1, other: 3 });
});
