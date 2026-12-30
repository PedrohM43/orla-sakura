// Exercise the command-line loader without Playwright's extra --enable-automation.
// Chromium treats a runtime.reload() differently on an ordinary first run.
import { chromium } from "playwright-core";
import { join, dirname, basename } from "node:path";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import fs from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { engine, ext, origin, id } from "./browser.mjs";
import { ubo, engineID } from "./private-browser.mjs";

const temp = fs.realpathSync(tmpdir());
const root = fs.mkdtempSync(join(temp, "orla-start-"));
const profile = join(root, "profile");
const landing = basename(ext) === "extension" ? ext : join(root, "extension");
const args = JSON.parse(fs.readFileSync("core/flags.json"));
async function check(round) {
  const portfile = join(profile, "DevToolsActivePort");
  const proc = spawn(
    engine,
    [
      "--user-data-dir=" + profile,
      "--load-extension=" + [ext, ubo].join(","),
      ...args,
      "--headless=new",
      "--screen-info={1440x900}",
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "--remote-debugging-address=127.0.0.1",
      "--remote-debugging-port=0",
      join(landing, "inicio-orla.html"),
    ],
    { windowsHide: true, stdio: "ignore" },
  );
  let connection;
  try {
    let endpoint;
    for (let i = 0; i < 120; i++) {
      assert.equal(proc.exitCode, null);
      if (fs.existsSync(portfile)) {
        const [port, endpointPath] = fs
          .readFileSync(portfile, "utf8")
          .trim()
          .split(/\r?\n/);
        if (
          /^\d+$/.test(port) &&
          /^\/devtools\/browser\/[0-9a-f-]{36}$/.test(endpointPath)
        ) {
          endpoint = "ws://127.0.0.1:" + port + endpointPath;
          break;
        }
      }
      await wait(100);
    }
    assert(endpoint);
    connection = await chromium.connectOverCDP(endpoint, { timeout: 20000 });
    const ctx = connection.contexts()[0];
    let home;
    for (let i = 0; i < 75; i++) {
      home = ctx.pages().find((p) => p.url().startsWith(origin + "index.html"));
      if (home) break;
      await wait(140);
    }
    if (!home) {
      console.log(
        "initial",
        ctx.pages().map((p) => p.url().split("/").pop().slice(0, 50)),
      );
      const manager = await ctx.newPage();
      await manager.goto("chrome://extensions/");
      await wait(500);
      console.log(
        "loader",
        await manager
          .locator("extensions-item")
          .evaluateAll((nodes) =>
            nodes.map((x) => [
              x.data.name,
              x.data.state,
              x.data.disableReasons,
            ]),
          ),
      );
      throw Error("Orla home not loaded");
    }
    await home.waitForTimeout(5000);
    const state = await home.evaluate(async (id) => {
      const info = await chrome.management.get(id);
      const active = await chrome.runtime.sendMessage({
        cmd: "orla-ublock",
        action: "status",
      });
      return {
        enabled: info.enabled,
        reason: info.disabledReason,
        complete: active?.ready,
        version: active?.version,
        rules: (await chrome.declarativeNetRequest.getEnabledRulesets()).sort(),
      };
    }, engineID);
    console.log("boot", round, JSON.stringify(state));
    assert(state.enabled && state.complete);
    assert.deepEqual(state.rules, ["base", "threat"]);
    const opened = await ctx.newPage();
    await opened.goto("chrome://extensions/");
    await opened.locator("extensions-item").first().waitFor();
    const data = await opened
      .locator("extensions-item")
      .evaluateAll(
        (nodes, ids) =>
          nodes
            .filter((x) => ids.includes(x.data.id))
            .map((x) => [
              x.data.name,
              x.data.state,
              x.data.runtimeErrors.length,
            ]),
        [id, engineID],
      );
    assert.equal(data.length, 2);
    assert(
      data.every((x) => x[1] === "ENABLED" && x[2] === 0),
      JSON.stringify(data),
    );
    await opened.close();
  } finally {
    if (connection?.isConnected())
      await connection
        .newBrowserCDPSession()
        .then((session) => session.send("Browser.close"))
        .catch(() => {});
    for (let i = 0; i < 65 && proc.exitCode === null; i++) await wait(100);
    if (proc.exitCode === null) proc.kill();
    await connection?.close().catch(() => {});
    if (
      fs.existsSync(portfile) &&
      !fs.lstatSync(portfile).isSymbolicLink() &&
      dirname(fs.realpathSync(portfile)) === profile
    )
      fs.unlinkSync(portfile);
  }
}
try {
  fs.mkdirSync(join(profile, "Default"), { recursive: true });
  fs.copyFileSync(
    "core/preferences.json",
    join(profile, "Default/Preferences"),
  );
  fs.copyFileSync("core/local-state.json", join(profile, "Local State"));
  // The worker accepts the packaged landing page under /extension/ only.
  // Keep that layout in tests even when the input folder is named dist.
  if (landing !== ext) {
    fs.mkdirSync(landing);
    for (const file of [
      "inicio-orla.html",
      "inicio-orla.js",
      "inicio-orla.css",
      "icon32.png",
    ])
      fs.copyFileSync(join(ext, file), join(landing, file));
  }
  await check(1);
  await check(2);
} finally {
  if (
    dirname(fs.realpathSync(root)) === temp &&
    !fs.lstatSync(root).isSymbolicLink() &&
    basename(root).startsWith("orla-start-")
  )
    fs.rmSync(root, {
      recursive: true,
      maxRetries: 5,
      retryDelay: 300,
      force: true,
    });
}
