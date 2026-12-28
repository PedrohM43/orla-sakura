import { until } from "./until.mjs";
/** Privacy regression test. Never stores the device's actual fingerprint values. */
import { browser, origin } from "./browser.mjs";
import fs from "node:fs";
import { createServer } from "node:http";
import assert from "node:assert/strict";
const site = createServer((req, res) => {
  res.writeHead(200, {
    "content-type": "text/html",
    "cache-control": "no-store",
  });
  res.end("<!doctype html><title>Prueba local</title><h1>Orla</h1>");
});
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const { ctx, page: control } = await browser();
const report = {
  version: ctx.browser().version(),
  scope:
    "localhost, headless, no values saved, no remote fingerprinting service",
};
try {
  await control.waitForURL(origin + "index.html");
  await until(
    control,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  const web = await ctx.newPage();
  for (const mode of ["standard", "strict", "aggressive", "off"]) {
    await control.evaluate(async (mode) => {
      await chrome.storage.local.set({
        prefs: {
          mode: mode === "off" ? "standard" : mode,
          fingerprint: mode !== "off",
        },
      });
    }, mode);
    await until(
      control,
      async (mode) => {
        const scripts = (
          await chrome.scripting.getRegisteredContentScripts()
        ).map((s) => s.id);
        const levels = await chrome.declarativeNetRequest.getEnabledRulesets();
        const elevated = mode === "strict" || mode === "aggressive";
        return (
          scripts.includes("fingerprint") === (mode !== "off") &&
          scripts.includes("strict") === elevated &&
          levels.includes("strict") === elevated &&
          levels.includes("aggressive") === (mode === "aggressive") &&
          (await chrome.storage.local.get("policyError")).policyError === ""
        );
      },
      mode,
    );
    await web.goto("http://127.0.0.1:" + site.address().port + "/?m=" + mode);
    // Same-origin frames should inherit the configured surface without
    // collecting an identifier or any raw device properties in the report.
    await web.evaluate(async () => {
      const frame = document.createElement("iframe");
      const ready = new Promise((resolve) =>
        frame.addEventListener("load", resolve, { once: true }),
      );
      frame.src = "/child";
      document.body.append(frame);
      await ready;
    });
    const frame = web.frames().find((f) => f.url().endsWith("/child"));
    assert(frame);
    const child = await frame.evaluate(() => ({
      cpuFour: navigator.hardwareConcurrency === 4,
      ramFour: navigator.deviceMemory === 4,
      utc: Intl.DateTimeFormat().resolvedOptions().timeZone === "UTC",
      offsetZero: new Date().getTimezoneOffset() === 0,
      unknownFontRejected: !document.fonts.check("12px OrlaUnknownFrameFont"),
    }));
    const data = await web.evaluate(async () => {
      const hint = await navigator.userAgentData?.getHighEntropyValues([
        "bitness",
        "model",
        "platformVersion",
        "architecture",
        "fullVersionList",
      ]);
      const canvas = document.createElement("canvas");
      canvas.width = 500;
      canvas.height = 160;
      const g = canvas.getContext("2d", { willReadFrequently: true });
      g.fillStyle = "#156185";
      g.fillRect(2, 2, 400, 140);
      g.font = "26px serif";
      g.fillStyle = "#ffe876";
      g.fillText("Um barco à vela na baía. 2026", 15, 88);
      const a = g.getImageData(0, 0, 500, 160).data;
      const variation = Array.from(
        { length: 4 },
        () => g.getImageData(0, 0, 500, 160).data,
      ).some((b) => a.some((x, i) => x !== b[i]));
      const dataURL = canvas.toDataURL();
      const urlChanges = Array.from({ length: 3 }, () =>
        canvas.toDataURL(),
      ).some((v) => v !== dataURL);
      const gl = document.createElement("canvas").getContext("webgl");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      const audio = new OfflineAudioContext(1, 16384, 44100);
      const osc = audio.createOscillator();
      osc.frequency.value = 847.5;
      osc.connect(audio.destination);
      osc.start();
      const floats = (await audio.startRendering()).getChannelData(0);
      const url = URL.createObjectURL(
        new Blob(
          [
            "postMessage([navigator.hardwareConcurrency===4,navigator.deviceMemory===4])",
          ],
          { type: "text/javascript" },
        ),
      );
      const probe = new Worker(url);
      const [workerCpu, workerRam] = await new Promise((resolve, reject) => {
        probe.onmessage = (e) => resolve(e.data);
        probe.onerror = reject;
      });
      probe.terminate();
      URL.revokeObjectURL(url);
      return {
        cpuFour: navigator.hardwareConcurrency === 4,
        ramFour: navigator.deviceMemory === 4,
        highEntropyEmpty: hint
          ? ["architecture", "platformVersion", "bitness", "model"].every(
              (k) => hint[k] === "",
            )
          : null,
        genericWebGL: ext
          ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) === "WebKit WebGL"
          : null,
        audioQuantized:
          floats.some((x) => x !== 0) &&
          floats.every((x) => Number.isInteger(x * 65536)),
        intlUtc: Intl.DateTimeFormat().resolvedOptions().timeZone === "UTC",
        offsetZero: new Date().getTimezoneOffset() === 0,
        explicitZonePreserved:
          Intl.DateTimeFormat("en", {
            timeZone: "Asia/Tokyo",
          }).resolvedOptions().timeZone === "Asia/Tokyo",
        arbitraryFontCheckRejected: !document.fonts.check(
          "12px UnknownOrlaFont",
        ),
        canvasPixelsVary: variation,
        canvasEncodingVaries: urlChanges,
        workerCpu,
        workerRam,
      };
    });
    report[mode] = { ...data, child };
    if (mode !== "off") {
      assert(
        child.cpuFour && child.ramFour,
        mode + " frame device normalization",
      );
      for (const key of [
        "cpuFour",
        "ramFour",
        "audioQuantized",
        "explicitZonePreserved",
      ])
        assert.equal(data[key], true, key);
      if (data.highEntropyEmpty !== null)
        assert.equal(data.highEntropyEmpty, true);
      if (data.genericWebGL !== null) assert.equal(data.genericWebGL, true);
    }
    if (mode === "strict" || mode === "aggressive") {
      assert(
        child.utc && child.offsetZero && child.unknownFontRejected,
        mode + " frame checks",
      );
      for (const k of ["arbitraryFontCheckRejected", "offsetZero", "intlUtc"])
        assert.equal(data[k], true, k);
    }
  }
  report.ok = true;
  console.log(report);
} finally {
  fs.writeFileSync(
    "artifacts/fingerprint.json",
    JSON.stringify(report, null, 2),
  );
  await ctx.close();
  site.close();
}
