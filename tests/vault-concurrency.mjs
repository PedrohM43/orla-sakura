// Two actual extension contexts and synthetic records in a disposable profile.
// Keep keys, password input, encrypted entries and storage inside the browser.
import { build } from "esbuild";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { browser, flags, origin } from "./browser.mjs";

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "orla-vault-qa-"));
const index = flags.findIndex((entry) => entry.startsWith("--load-extension="));
const previous = flags[index];
const report = {
  platform: process.platform,
  date: new Date().toISOString(),
  checks: [],
};
const pass = (test) => {
  report.checks.push(test);
  console.log("OK", test);
};
let ctx;
try {
  const { key } = JSON.parse(fs.readFileSync("extensions/identity.json"));
  const { content_security_policy } = JSON.parse(
    fs.readFileSync("extensions/manifest.json"),
  );
  const manifest = {
    key,
    manifest_version: 3,
    version: "1.0",
    name: "Orla · concorrência",
    permissions: ["storage"],
    content_security_policy,
    chrome_url_overrides: { newtab: "index.html" },
  };
  fs.writeFileSync(
    path.join(folder, "manifest.json"),
    JSON.stringify(manifest),
  );
  fs.writeFileSync(
    path.join(folder, "index.html"),
    '<!doctype html><meta charset="utf-8"><script src="vault.js"></script>',
  );
  await build({
    entryPoints: ["sync/vault.ts"],
    bundle: true,
    globalName: "testVault",
    outfile: path.join(folder, "vault.js"),
    format: "iife",
    target: "es2023",
  });
  assert(index >= 0);
  flags[index] = "--load-extension=" + folder;
  const session = await browser({
    args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
  });
  ctx = session.ctx;
  report.version = ctx.browser().version();
  const left = session.page;
  await left.waitForURL(origin + "index.html");
  const right = await ctx.newPage();
  await right.goto(origin + "index.html");
  const read = (tab) =>
    tab.evaluate(async () => {
      const { vault } = await chrome.storage.local.get("vault");
      const state = await testVault.unlock(vault, "somente-ensaio-temporario");
      globalThis.current = { ...state, box: vault };
      return state.logins.length;
    });
  const append = (tab, name) =>
    tab.evaluate(async (name) => {
      const old = globalThis.current;
      const row = {
        site: "https://demo.orla.test",
        user: name,
        password: "temporaria-" + name,
      };
      const list = [...old.logins, row];
      try {
        const box = await testVault.updateVault(old.box, old.secret, list);
        globalThis.current = { ...old, box, logins: list };
        return "written";
      } catch (error) {
        if (error.message.startsWith("O cofre mudou")) return "outdated";
        throw error;
      }
    }, name);
  assert.deepEqual(await Promise.all([read(left), read(right)]), [0, 0]);
  const initial = await Promise.all([
    append(left, "azul"),
    append(right, "lilas"),
  ]);
  assert.deepEqual([...initial].sort(), ["outdated", "written"]);
  pass("Só uma das duas criações simultâneas foi gravada");
  assert.deepEqual(await Promise.all([read(left), read(right)]), [1, 1]);
  const result = await Promise.all([append(left, "sol"), append(right, "lua")]);
  assert.deepEqual([...result].sort(), ["outdated", "written"]);
  const loser = result.indexOf("outdated") === 0 ? left : right;
  assert.equal(await append(loser, "outro"), "outdated");
  pass(
    "A gravação com dados antigos não substituiu a atualização da outra aba",
  );
  assert.equal(await read(loser), 2);
  assert.equal(await append(loser, loser === left ? "sol" : "lua"), "written");
  assert.deepEqual(await Promise.all([read(left), read(right)]), [3, 3]);
  const confirm = (tab) =>
    tab.evaluate(async () => {
      const ids = new Set(globalThis.current.logins.map((x) => x.user));
      const stored = JSON.stringify(await chrome.storage.local.get("vault"));
      return (
        ids.has("sol") &&
        ids.has("lua") &&
        ids.has("azul") !== ids.has("lilas") &&
        !/temporaria-|orla\.test|somente-ensaio/.test(stored)
      );
    });
  assert((await confirm(left)) && (await confirm(right)));
  pass("A reabertura permitiu repetir a edição e recuperar os três registros");
  report.ok = true;
} finally {
  await ctx?.close();
  flags[index] = previous;
  fs.rmSync(folder, {
    recursive: true,
    force: true,
    maxRetries: 8,
    retryDelay: 200,
  });
  fs.mkdirSync("artifacts", { recursive: true });
  fs.writeFileSync(
    "artifacts/vault-concurrency.json",
    JSON.stringify(report, null, 2),
  );
}
