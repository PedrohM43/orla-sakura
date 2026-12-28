// Clean profile, actual launcher switches, without Playwright's default flags.
import { engine, flags, workerURL } from "./browser.mjs";
import { spawn } from "node:child_process";
import path from "node:path";
import { tmpdir } from "node:os";
import fs from "node:fs";
const dir = fs.mkdtempSync(path.join(tmpdir(), "orla-audit-"));
const net = path.join(dir, "net.json");
const headed = process.env.ORLA_GUI === "1" && process.platform === "linux";
fs.mkdirSync(path.join(dir, "Default"));
fs.copyFileSync(
  "core/preferences.json",
  path.join(dir, "Default", "Preferences"),
);
fs.copyFileSync("core/local-state.json", path.join(dir, "Local State"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const proc = spawn(
  engine,
  [
    ...flags,
    ...(headed ? [] : ["--headless"]),
    "--user-data-dir=" + dir,
    "--remote-debugging-port=0",
    "--log-net-log=" + net,
    ...(headed ? [] : ["chrome://newtab/"]),
  ],
  { stdio: "ignore", windowsHide: true },
);
try {
  const active = path.join(dir, "DevToolsActivePort");
  for (let i = 0; i < 160 && !fs.existsSync(active); i++) await wait(125);
  const [port, endpoint] = fs
    .readFileSync(active, "utf8")
    .trim()
    .split(/\r?\n/);
  const base = "http://127.0.0.1:" + port;
  await wait(3500);
  const early = await (await fetch(base + "/json/list")).json();
  await wait(26500);
  const tabs = await (await fetch(base + "/json/list")).json();
  const ws = new WebSocket("ws://127.0.0.1:" + port + endpoint);
  await new Promise((r, e) => {
    ws.onopen = r;
    ws.onerror = e;
  });
  const exited = new Promise((r) => proc.once("exit", r));
  ws.send(JSON.stringify({ id: 1, method: "Browser.close" }));
  await exited;
  const raw = JSON.parse(fs.readFileSync(net, "utf8"));
  const urls = new Set(),
    domains = new Set(),
    connections = new Set();
  const events = Object.fromEntries(
    Object.entries(raw.constants.logEventTypes).map(([k, v]) => [v, k]),
  );
  for (const ev of raw.events) {
    const p = ev.params || {};
    const type = events[ev.type];
    if (p.url && /^https?:\/\//.test(p.url)) {
      try {
        const u = new URL(p.url);
        urls.add(u.origin + u.pathname.replace(/[A-Za-z0-9_-]{28,}/g, "[id]"));
      } catch {}
    }
    if (
      type?.includes("HOST_RESOLVER") &&
      p.host &&
      !/localhost|127\.0\.0\.1/.test(p.host)
    )
      domains.add(p.host);
    if (
      type === "TCP_CONNECT_ATTEMPT" &&
      p.address &&
      !/127\.0\.0\.1|\[::1\]/.test(p.address)
    )
      connections.add(p.address);
  }
  const out = {
    seconds: 30,
    workerLoaded: [...early, ...tabs].some(
      (x) => x.type === "service_worker" && x.url === workerURL,
    ),
    mode:
      "clean profile and launcher preferences; incognito off; " +
      (headed ? "Xvfb" : "headless") +
      "; idle new tab; Chromium netlog",
    engine: path.basename(path.dirname(engine)),
    date: new Date().toISOString(),
    pages: tabs.filter((x) => x.type === "page").map((x) => x.title),
    urls: [...urls],
    hosts: [...domains],
    externalTCP: [...connections],
    events: raw.events.length,
  };
  fs.mkdirSync("artifacts", { recursive: true });
  fs.writeFileSync(
    "artifacts/network" + (headed ? "-gui" : "") + ".json",
    JSON.stringify(out, null, 2),
  );
  console.log(out);
} finally {
  if (proc.exitCode === null) proc.kill();
  fs.rmSync(dir, {
    recursive: true,
    force: true,
    maxRetries: 6,
    retryDelay: 400,
  });
}
