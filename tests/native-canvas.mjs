/**
 * Opt-in Orla canvas regression test. Use the compiled browser directly, with
 * clean profiles, without extensions and without launcher switches. Serve only
 * synthetic sRGB shapes over loopback. Never print pixels or machine signals.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { createServer } from "node:http";
import { chromium } from "playwright-core";

const engine = process.env.ORLA_ENGINE;
assert(
  engine && fs.existsSync(engine),
  "Set ORLA_ENGINE to the browser executable",
);
const feature = "OrlaCanvas2DReadbackNoise";
const report = {
  platform: process.platform,
  date: new Date().toISOString(),
  feature,
  baselineOnly: process.env.ORLA_CANVAS_BASELINE_ONLY === "1",
  modes: [],
  ok: false,
};
const modes = [
  { name: "default", args: [], enabled: false },
  { name: "enabled", args: ["--enable-features=" + feature], enabled: true },
  { name: "disabled", args: ["--disable-features=" + feature], enabled: false },
];
if (process.env.ORLA_CANVAS_BASELINE_ONLY === "1") modes.splice(1);

// Executed verbatim both in a document and in a dedicated worker.
async function trial(worker) {
  const w = 96,
    h = 48;
  const c = worker
    ? new OffscreenCanvas(w, h)
    : document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", {
    willReadFrequently: true,
    colorSpace: "srgb",
  });
  const reference = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h - 4; y++) {
    const rgba = [17 + y * 3, 94, 166 + y, 255];
    g.fillStyle = "rgb(" + rgba.slice(0, 3).join(",") + ")";
    g.fillRect(0, y, w, 1);
    for (let x = 0; x < w; x++) reference.set(rgba, (y * w + x) * 4);
  }
  const encode = async () => {
    const png = worker
      ? await c.convertToBlob({ type: "image/png" })
      : await new Promise((resolve) => c.toBlob(resolve, "image/png"));
    return new Uint8Array(await png.arrayBuffer());
  };
  const encoded = await encode();
  const inlineURL = worker ? null : c.toDataURL();
  const read = () => g.getImageData(0, 0, w, h).data;
  const initial = read(),
    repeat = read();
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const stable = same(initial, repeat);
  const changed = !same(initial, reference);
  const bounded = initial.every((v, i) => Math.abs(v - reference[i]) <= 3);
  const empty = initial.slice(4 * w * (h - 4)).every((v) => v === 0);
  initial.fill(0);
  const isolated = same(repeat, read());
  const tiny = same(g.getImageData(0, 0, 1, 1).data, reference.slice(0, 4));
  const large = same(
    g.getImageData(0, 0, 513, 512).data.slice(0, w * 4),
    reference.slice(0, w * 4),
  );
  const clipping = g.getImageData(-8, -8, 16, 16).data.every((v, i) => {
    const p = Math.floor(i / 4);
    return (p % 16 >= 8 && Math.floor(p / 16) >= 8) || v === 0;
  });
  const blobUnchanged = same(encoded, await encode());
  const urlUnchanged = worker ? null : inlineURL === c.toDataURL();
  return {
    changed,
    stable,
    bounded,
    empty,
    isolated,
    tiny,
    large,
    clipping,
    blobUnchanged,
    urlUnchanged,
  };
}

const start = async (handle) => {
  const server = createServer(handle);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server;
};
const address = (server) => "http://127.0.0.1:" + server.address().port;
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const foreign = await start((req, res) => {
  res.writeHead(200, {
    "content-type": "image/png",
    "cache-control": "no-store",
  });
  res.end(png);
});
let site;
try {
  site = await start((req, res) => {
    const worker = req.url === "/worker.js";
    res.writeHead(200, {
      "content-type": worker ? "application/javascript" : "text/html",
      "cache-control": "no-store",
    });
    const script = "globalThis.runTrial = " + trial.toString() + ";";
    res.end(
      worker
        ? script +
            "self.onmessage=async()=>{try{self.postMessage(await runTrial(true));}catch(error){self.postMessage({failure:error.name});}};"
        : "<!doctype html><title>Orla</title><script>" + script + "</script>",
    );
  });
  for (const { name, args, enabled } of modes) {
    const browser = await chromium.launch({
      executablePath: engine,
      chromiumSandbox: true,
      headless: true,
      args: [
        "--disable-background-networking",
        "--no-default-browser-check",
        "--no-first-run",
        ...args,
      ],
    });
    try {
      const page = await browser.newPage();
      await page.goto(address(site) + "/");
      const opaque = await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const frame = document.createElement("iframe");
            frame.setAttribute("sandbox", "allow-scripts");
            const timer = setTimeout(
              () => reject(Error("opaque frame timeout")),
              15000,
            );
            const receive = (event) => {
              if (
                event.source !== frame.contentWindow ||
                event.origin !== "null"
              )
                return;
              clearTimeout(timer);
              window.removeEventListener("message", receive);
              resolve(event.data);
            };
            window.addEventListener("message", receive);
            frame.srcdoc =
              "<!doctype html><script>(" +
              globalThis.runTrial.toString() +
              ")(false).then(data => parent.postMessage(data," +
              JSON.stringify(location.origin) +
              "));</script>";
            document.body.append(frame);
          }),
      );
      const result = await page.evaluate(
        async (foreignURL) => {
          const main = await globalThis.runTrial(false);
          const w = new Worker("/worker.js");
          let worker;
          try {
            worker = await new Promise((resolve, reject) => {
              const timer = setTimeout(
                () => reject(Error("worker timeout")),
                20000,
              );
              w.onmessage = (e) => {
                clearTimeout(timer);
                resolve(e.data);
              };
              w.onerror = (e) => {
                clearTimeout(timer);
                reject(Error(e.message));
              };
              w.postMessage(null);
            });
          } finally {
            w.terminate();
          }
          const img = new Image();
          img.src = foreignURL;
          await img.decode();
          const g = document.createElement("canvas").getContext("2d");
          g.drawImage(img, 0, 0, 40, 40);
          let taintRejected = false;
          try {
            g.getImageData(0, 0, 40, 40);
          } catch (e) {
            taintRejected = e.name === "SecurityError";
          }
          return { main, worker, taintRejected };
        },
        address(foreign) + "/one.png",
      );
      const expected = {
        changed: enabled,
        stable: true,
        bounded: true,
        empty: true,
        isolated: true,
        tiny: true,
        large: true,
        clipping: true,
        blobUnchanged: true,
        urlUnchanged: true,
      };
      console.log(
        JSON.stringify({
          mode: name,
          version: browser.version(),
          ...result,
          opaque,
        }),
      );
      assert.deepEqual(result.main, expected, name + " document");
      assert.deepEqual(
        result.worker,
        { ...expected, urlUnchanged: null },
        name + " worker",
      );
      assert.deepEqual(
        opaque,
        { ...expected, changed: false },
        name + " opaque context",
      );
      assert.equal(result.taintRejected, true, name + " cross-origin check");
      report.modes.push({
        mode: name,
        version: browser.version(),
        ...result,
        opaque,
      });
    } finally {
      await browser.close();
    }
  }
  report.ok = report.modes.length === modes.length;
} finally {
  site?.close();
  foreign.close();
  fs.mkdirSync("artifacts", { recursive: true });
  const suffix = report.baselineOnly ? "-control" : "";
  fs.writeFileSync(
    "artifacts/native-canvas" + suffix + ".json",
    JSON.stringify(report, null, 2) + "\n",
  );
}
