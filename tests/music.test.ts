import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  matchesService,
  services,
  safeCover,
  footerHeight,
  appService,
  musicApp,
} from "../core/music-api";

test("música só reconhece o serviço escolhido pelo usuário", () => {
  for (const site of services) {
    const home = new URL(site.url);
    assert.equal(appService(musicApp(site.id)), site);
    assert.ok(matchesService(site, new URL("player", home).href));
    for (const value of [
      "http://" + home.host,
      "https://" + home.host + ".example.org/",
      "https://example.org/?url=" + site.url,
      "https://user@" + home.host,
      "https://" + home.host + ":8192/",
      "data:text/plain,music",
    ]) {
      assert.equal(matchesService(site, value), false);
    }
    for (const other of services)
      if (other.id !== site.id)
        assert.equal(matchesService(site, other.url), false);
  }
});

test("capas usam somente origens HTTPS declaradas e da mesma plataforma", () => {
  const manifest = JSON.parse(readFileSync("extensions/manifest.json", "utf8"));
  const img = manifest.content_security_policy.extension_pages
    .split(";")
    .find((s: string) => s.trimStart().startsWith("img-src "))
    .trim()
    .split(" ")
    .filter((s: string) => s.startsWith("https:"));
  assert.ok(img.length > 10);
  for (const origin of img) {
    assert.equal(origin.includes("*"), false);
    const asset = origin + "/cover";
    assert.equal(
      services.filter((s) => safeCover(s.id, asset) === asset).length,
      1,
      origin,
    );
  }
  for (const service of services) {
    for (const src of [
      "file:///private",
      "blob:https://open.spotify.com/t",
      "http://i.scdn.co/a",
      "https://i.scdn.co.example.org/image",
      "https://i.scdn.co:8000/image",
      "https://other.cdn-images.dzcdn.net/bb",
      "https://bad@i.scdn.co/a",
      "https://i.scdn.co/" + "X".repeat(1700),
    ]) {
      assert.equal(safeCover(service.id, src), undefined);
    }
  }
});

test("rodapé compacto só quando os controles cabem em uma linha", () => {
  assert.equal(footerHeight(320), 96);
  assert.equal(footerHeight(459), 96);
  assert.equal(footerHeight(460), 68);
  assert.equal(footerHeight(1100), 68);
});
