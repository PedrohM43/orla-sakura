import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
export const { id } = JSON.parse(fs.readFileSync("extensions/identity.json"));
export const origin = "chrome-extension://" + id + "/";
export const ext = path.resolve(process.env.ORLA_EXTENSION || "dist");
export const workerURL =
  origin +
  JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"))).background
    .service_worker;
export const engine =
  process.env.ORLA_ENGINE ||
  [
    ...["Orla-fork", "Orla", "Orla-Debian", "Orla-custom"].map((folder) =>
      path.resolve(
        "release",
        folder,
        "runtime",
        process.platform === "win32"
          ? "chrome.exe"
          : process.platform === "darwin"
            ? "Chromium.app/Contents/MacOS/Chromium"
            : "chrome",
      ),
    ),
    path.resolve(
      ".cache",
      JSON.parse(fs.readFileSync("core/windows.json")).name.slice(0, -4),
      "chrome.exe",
    ),
    "/usr/lib/chromium/chromium",
  ].find((p) => fs.existsSync(p));
if (!engine)
  throw Error(
    "Defina ORLA_ENGINE com o caminho para o executável do Chromium.",
  );
export const flags = [
  ...JSON.parse(fs.readFileSync("core/flags.json")),
  "--load-extension=" + ext,
];
export async function browser(opts = {}) {
  fs.mkdirSync("artifacts", { recursive: true });
  const timeout = process.env.ORLA_TEST_SLOW === "1" ? 90000 : 30000;
  const root = opts.root || fs.mkdtempSync(path.join(tmpdir(), "orla-e2e-"));
  const ctx = await chromium.launchPersistentContext(root, {
    executablePath: engine,
    timeout,
    headless: !opts.headed,
    chromiumSandbox: true,
    viewport:
      opts.headed || opts.nativeSize ? null : { width: 1440, height: 900 },
    locale: "pt-BR",
    ignoreDefaultArgs: [
      "--disable-extensions",
      "--disable-component-extensions-with-background-pages",
    ],
    args: [
      ...flags.map((flag) =>
        opts.extension && flag.startsWith("--load-extension=")
          ? "--load-extension=" + opts.extension
          : flag,
      ),
      ...(opts.headed ? [] : ["--screen-info={1920x1080}"]),
      ...(opts.args || []),
    ],
  });
  if (!opts.root)
    ctx.on("close", () => {
      setTimeout(() => {
        try {
          fs.rmSync(root, {
            recursive: true,
            maxRetries: 5,
            retryDelay: 200,
            force: true,
          });
        } catch {}
      }, 300);
    });
  ctx.setDefaultTimeout(timeout);
  const page = ctx.pages()[0];
  page.on("pageerror", (e) => console.error("PAGE", e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && m.url?.startsWith?.(origin))
      console.error(m.text().slice(0, 300));
  });
  try {
    await page.goto("chrome://newtab/");
  } catch (error) {
    await ctx.close().catch(() => {});
    throw error;
  }
  return { ctx, page };
}
