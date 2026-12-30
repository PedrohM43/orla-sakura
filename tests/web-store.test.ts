import test from "node:test";
import assert from "node:assert/strict";
import {
  listing,
  packageRequest,
  storeHome,
  storeId,
  storePage,
} from "../core/web-store";
const id = "aapbdbdomjkkjkaonfhkkikfgjllcleb";
const detail = storeHome + "detail/google-translate/" + id;
test("a loja reconhece links curtos, detalhados e legados sem propagar dados da URL", () => {
  for (const url of [
    detail,
    storePage(id),
    detail + "/?hl=pt-BR&authuser=0#reviews",
    "https://chrome.google.com/webstore/detail/translate/" + id,
  ])
    assert.equal(storeId(url), id);
  const request = new URL(packageRequest(id, "159.0.0.0"));
  assert.equal(request.origin, "https://clients2.google.com");
  assert.equal(request.pathname, "/service/update2/crx");
  assert.equal(request.searchParams.get("acceptformat"), "crx3");
  assert.equal(
    request.searchParams.get("x"),
    "id=" + id + "&installsource=ondemand&uc",
  );
  assert.equal(request.searchParams.get("authuser"), null);
});
test("um endereço parecido ou identificador inválido nunca inicia uma instalação", () => {
  for (const url of [
    undefined,
    "",
    detail.replace("https:", "http:"),
    detail.replace(".com/", ".com.example/"),
    detail.replace(".com/", ".com:445/"),
    detail.replace("//", "//u:p@"),
    detail.replace("translate", "%2f"),
    detail + "/outra",
    detail + "/a/b",
    detail.slice(0, -1),
    detail + "q",
    detail.replace("detail", "search"),
    "https://example.com/?next=" + detail,
    "chrome://extensions/?id=" + id,
    detail.replace("google-translate", "external\\name"),
  ])
    assert.equal(storeId(url), undefined);
  assert.throws(() => packageRequest(id + "&uc", "159.0.0.0"));
  assert.throws(() => packageRequest(id, "159.0&os=other"));
  assert.throws(() => storePage("invalid"));
});
test("resultados da loja descartam abas anônimas, pendentes e controles de direção no título", () => {
  const tab = {
    url: detail,
    id: 42,
    title: "Google \u202ETradutor - Chrome Web Store",
    incognito: false,
  } as chrome.tabs.Tab;
  assert.deepEqual(listing(tab), { name: "Google Tradutor", tab: 42, id });
  assert.equal(listing({ ...tab, pendingUrl: storeHome }), undefined);
  assert.equal(listing({ ...tab, incognito: true }), undefined);
});
