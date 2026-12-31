// Instrument only a temporary copy of Orla. This models the host's message
// contract without loading a real account in WebView2. The Windows companion
// test independently exercises the real host against a loopback listener.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { browser, flags, ext, origin } from "./browser.mjs";
import { until } from "./until.mjs";

function simulatedPanel() {
  const requested = [];
  const platform = chrome.runtime.getPlatformInfo.bind(chrome.runtime);
  chrome.runtime.getPlatformInfo = async () => ({
    ...(await platform()),
    os: "win",
  });
  chrome.runtime.connectNative = (target) => {
    const name = chrome.runtime.getManifest().version_name;
    const expected =
      name === "Orla · Espaços unificados"
        ? "org.orla.painel.espacos090"
        : name === "Orla · Prévia de interface"
          ? "org.orla.painel.previa"
          : "org.orla.painel";
    if (target !== expected) throw Error("Unexpected host");
    let listener,
      disconnected,
      closed = false;
    const dispatch = (msg) =>
      queueMicrotask(() => {
        if (!closed) listener?.(msg);
      });
    return {
      onMessage: {
        addListener(fn) {
          listener = fn;
        },
      },
      onDisconnect: {
        addListener(fn) {
          disconnected = fn;
        },
      },
      disconnect() {
        closed = true;
        disconnected?.();
      },
      postMessage(action) {
        if (closed) throw Error("Disconnected test host");
        const { op, id, box, url } = action;
        requested.push({
          op,
          id,
          box,
          url,
          slot: action.slot,
          body: action.body,
          keep: action.keep,
        });
        void chrome.storage.session.set({ testMessages: requested.slice() });
        if (op === "init")
          dispatch({
            type: "ready",
            sessionControl: 1,
            grid: 1,
            gridCache: 1,
            inPrivate: chrome.extension.inIncognitoContext,
          });
        if (op === "tile" && action.body.op === "show")
          dispatch({
            type: "tile",
            slot: action.slot,
            report: {
              type: "status",
              id: action.body.id,
              host: new URL(action.body.url).host,
              loading: false,
            },
          });
        if (op === "prepareClear") dispatch({ type: "prepared" });
        if (op === "clearSessions") {
          void chrome.storage.session
            .get("testPanelClearError")
            .then(({ testPanelClearError }) =>
              dispatch({ type: "sessionsCleared", ok: !testPanelClearError }),
            );
        }
        if (op === "show")
          dispatch({
            type: "status",
            id,
            host: new URL(url).host,
            loading: false,
            zoom: 85,
          });
      },
    };
  };
}

export async function localPanel(opts = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "orla-test-panel-"));
  const ui = path.join(folder, "extension");
  const index = flags.indexOf("--load-extension=" + ext);
  assert.ok(index >= 0);
  const original = flags[index];
  let ctx;
  const close = async () => {
    try {
      await ctx?.close();
    } finally {
      fs.rmSync(folder, {
        recursive: true,
        force: true,
        maxRetries: 8,
        retryDelay: 200,
      });
    }
  };
  try {
    fs.cpSync(ext, ui, {
      recursive: true,
      filter: (f) => path.basename(f) !== "_metadata",
    });
    const manifest = JSON.parse(
      fs.readFileSync(path.join(ui, "manifest.json")),
    );
    const worker = path.join(ui, manifest.background.service_worker);
    const script = fs.readFileSync(worker, "utf8");
    fs.writeFileSync(
      worker,
      "(" + simulatedPanel.toString() + ")();\n" + script,
    );
    flags[index] = "--load-extension=" + ui;
    const run = await browser({
      ...opts,
      args: ["--host-resolver-rules=MAP * ~NOTFOUND", ...(opts.args || [])],
    });
    ctx = run.ctx;
    const home = run.page;
    await home.waitForURL(origin + "index.html");
    await until(
      home,
      async () => !!(await chrome.storage.session.get("started")).started,
    );
    const snapshot = () =>
      home.evaluate(async () => {
        const all = await chrome.windows.getAll({ populate: true });
        return all.map((w) => ({
          id: w.id,
          type: w.type,
          tabs: w.tabs.map((t) => ({
            id: t.id,
            pinned: t.pinned,
            split: t.splitViewId,
          })),
        }));
      });
    const log = () =>
      home.evaluate(
        async () =>
          (await chrome.storage.session.get("testMessages")).testMessages || [],
      );
    const command = (op, id) =>
      until(
        home,
        async ([op, id]) => {
          const all =
            (await chrome.storage.session.get("testMessages")).testMessages ||
            [];
          const message = all.filter((t) => t.op !== "layout").at(-1);
          return message?.op === op && message?.id === id ? message : false;
        },
        [op, id],
        { timeout: 7500 },
      );
    return { ctx, home, close, snapshot, log, command };
  } catch (e) {
    await close();
    throw e;
  } finally {
    flags[index] = original;
  }
}
