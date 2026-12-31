import fs from "node:fs";
import { createHash } from "node:crypto";
import { build } from "esbuild";
import { Resvg } from "@resvg/resvg-js";
import { railIcons, playerIcons } from "./rail-icons.mjs";
import {
  baseRules,
  builtinRules,
  strictRules,
  aggressiveRules,
} from "../shields/policy.ts";
function fileDigest(file) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

// Build the interface independently of executable packaging. The destination
// already holds the validated filter lists, fonts, model and static icons.
export async function bundleInterface(
  dest,
  { preview = false, spacesPreview = false } = {},
) {
  const out = dest.replace(/[\\/]+$/, "");
  for (const suffix of ["html", "js"]) {
    const name = "prepare-private." + suffix;
    fs.copyFileSync("extensions/" + name, out + "/" + name);
  }
  for (const ext of ["html", "css", "js"])
    fs.copyFileSync("ui/inicio-orla." + ext, out + "/inicio-orla." + ext);
  fs.copyFileSync("assets/mark.svg", out + "/mark.svg");
  fs.copyFileSync("assets/sakura.png", out + "/sakura.png");
  fs.copyFileSync("assets/luar.png", out + "/luar.png");
  for (const file of [
    "solar.png",
    "garoa.png",
    "chuva-noturna.png",
    "bruma.png",
    "lume.png",
  ])
    fs.copyFileSync("assets/" + file, out + "/" + file);
  for (const font of ["inter", "manrope"])
    fs.copyFileSync(
      "node_modules/@fontsource-variable/" +
        font +
        "/files/" +
        font +
        "-latin-wght-normal.woff2",
      out + "/" + font + ".woff2",
    );
  const menuArt = await railIcons();
  const manifest = JSON.parse(fs.readFileSync("extensions/manifest.json"));
  // The native rail uses the very same local artwork as the HTML fallback.
  const images = {};
  for (const [name, svg] of Object.entries(menuArt)) {
    const src = (
      svg.includes("xmlns=")
        ? svg
        : svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')
    ).replaceAll("currentColor", name === "wave" ? "#d8adff" : "#faf5ff");
    images[name] = new Resvg(src, {
      fitTo: { mode: "width", value: 90 },
      font: { loadSystemFonts: false },
    })
      .render()
      .asPng()
      .toString("base64");
  }
  fs.writeFileSync(out + "/menu-icons.json", JSON.stringify(images));
  if (process.platform === "win32") {
    // Only Windows ships the local WebView2 endpoint.
    manifest.optional_permissions = manifest.optional_permissions.filter(
      (p) => p !== "nativeMessaging",
    );
    manifest.permissions.push("nativeMessaging");
  }
  if (preview) manifest.version_name = "Orla · Prévia de interface";
  if (spacesPreview) manifest.version_name = "Orla · Espaços unificados";
  // Chromium records a confirmed new-tab choice against the extension ID.
  // Keep the same public identity even when an unpacked build moves.
  const identity = JSON.parse(fs.readFileSync("extensions/identity.json"));
  const id = createHash("sha256")
    .update(Buffer.from(identity.key, "base64"))
    .digest("hex")
    .slice(0, 32)
    .replace(/[a-f0-9]/g, (n) => String.fromCharCode(97 + parseInt(n, 16)));
  if (id !== identity.id || id !== "fnhkbhnpccokhpiiemdoolfeiamefcbh")
    throw Error("A chave pública mudou a identidade da extensão do Orla.");
  manifest.key = identity.key;
  const summary = JSON.parse(
    fs.readFileSync(out + "/rules/summary.json", "utf8"),
  );
  const extraRules = Object.keys(summary)
    .filter((k) => summary[k].standalone)
    .map((k) => k + "_standalone");
  manifest.declarative_net_request = {
    rule_resources: [
      "base",
      "builtin",
      "ads",
      "privacy",
      "portuguese",
      "community",
      "regional",
      "servers",
      "threat",
      "strict",
      "aggressive",
      ...extraRules,
    ].map((id) => ({
      id,
      enabled: !["strict", "aggressive", ...extraRules].includes(id),
      path: "rules/" + id + ".json",
    })),
  };
  for (const [id, rules] of Object.entries({
    base: baseRules,
    builtin: builtinRules,
    strict: strictRules,
    aggressive: aggressiveRules,
  }))
    fs.writeFileSync(
      out + "/rules/" + id + ".json",
      JSON.stringify(rules.map((rule, i) => ({ ...rule, id: i + 1 }))),
    );
  await build({
    entryPoints: [
      "core/worker.ts",
      "core/content.ts",
      "core/player-source.ts",
      "core/video-feed.ts",
      "core/video-mux.ts",
      "core/video-background.ts",
      "core/site-rail.ts",
      "core/gestures.ts",
      "core/reader.ts",
      "shields/fingerprint.ts",
      "shields/strict.ts",
      "shields/picker.ts",
      "shields/youtube-player.ts",
      "ui/app.tsx",
    ],
    bundle: true,
    minify: true,
    legalComments: "eof",
    target: "chrome155",
    format: "iife",
    outdir: out,
    entryNames: "[name]",
    define: {
      __ORLA_SPACES_PREVIEW__: JSON.stringify(spacesPreview),
      "process.env.NODE_ENV": '"production"',
      __ORLA_SHIELD_ALLOW__: fs.readFileSync(out + "/rules/allow.json", "utf8"),
      __ORLA_SHIELD_LISTS__: fs.readFileSync(
        out + "/rules/summary.json",
        "utf8",
      ),
      __ORLA_PICKER_CSS__: JSON.stringify(
        fs.readFileSync("ui/picker.css", "utf8"),
      ),
      __ORLA_PANEL_NAME__: JSON.stringify(
        spacesPreview
          ? "org.orla.painel.espacos090"
          : preview
            ? "org.orla.painel.previa"
            : "org.orla.painel",
      ),
      __ORLA_ART__: JSON.stringify(menuArt),
      __ORLA_PLAYER_ART__: JSON.stringify(playerIcons()),
      __ORLA_SCENE_CSS__: JSON.stringify(
        fs.readFileSync("ui/scene-bar.css", "utf8"),
      ),
      __ORLA_FOCUS_CSS__: JSON.stringify(
        fs.readFileSync("ui/focus.css", "utf8"),
      ),
      __ORLA_PLAYER_CSS__: JSON.stringify(
        fs.readFileSync("ui/player.css", "utf8"),
      ),
      __ORLA_VIDEO_MENU_CSS__: JSON.stringify(
        fs.readFileSync("ui/video-menu.css", "utf8"),
      ),
      __ORLA_RAIL_CSS__: JSON.stringify(
        fs.readFileSync("ui/site-rail.css", "utf8"),
      ),
    },
    jsx: "automatic",
  });
  // Chromium can keep the registration of an unpacked extension across
  // launches. Give each worker revision its own entry point at the root
  // without changing the extension ID, profile or storage namespace.
  const digest = fileDigest(out + "/worker.js").slice(0, 16);
  // Chromium can retain a stopped MV3 worker if an unpacked extension
  // changes worker URL without also changing its manifest version. Keep
  // a fourth version component only for local previews. Never renumber
  // an unchanged worker or alter a distribution's version.
  if (preview || spacesPreview) {
    const previous = fs.existsSync(out + "/manifest.json")
      ? JSON.parse(fs.readFileSync(out + "/manifest.json"))
      : undefined;
    const prefix = manifest.version + ".";
    let revision = 1;
    if (
      previous?.version_name === manifest.version_name &&
      previous.version?.startsWith(prefix)
    ) {
      const current = Number(previous.version.slice(prefix.length));
      if (Number.isInteger(current) && current > 0 && current <= 65535) {
        const unchanged =
          previous.background?.service_worker ===
          `orla-worker-${previous.version}-${digest}.js`;
        revision = unchanged ? current : current + 1;
      }
    }
    if (revision > 65535) throw Error("Inicie outra versão de prévia.");
    manifest.version = prefix + revision;
  }
  const entry = `orla-worker-${manifest.version}-${digest}.js`;
  const loader = [
    'self.addEventListener("install", e => e.waitUntil(self.skipWaiting()));',
    'importScripts("worker.js");',
    "",
  ].join("\n");
  for (const name of fs.readdirSync(out)) {
    if (
      /^orla-worker-\d+(?:\.\d+){1,3}-[a-f0-9]{16}\.js$/.test(name) &&
      name !== entry &&
      fs.readFileSync(out + "/" + name, "utf8") === loader
    )
      fs.unlinkSync(out + "/" + name);
  }
  fs.writeFileSync(out + "/" + entry, loader);
  manifest.background.service_worker = entry;
  fs.writeFileSync(out + "/manifest.json", JSON.stringify(manifest, null, 2));
  fs.writeFileSync(
    out + "/video-background.html",
    '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Downloads · Orla</title><script defer src="video-background.js"></script></html>',
  );
  for (const view of ["index", "panel", "rail", "surface"])
    fs.writeFileSync(
      out + "/" + view + ".html",
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${view === "index" ? "Nova aba" : "Painel"} · Orla</title><link rel="icon" href="icon32.png"><link rel="stylesheet" href="style.css"><script defer src="app.js"></script></head><body><div id="app"></div></body></html>`,
    );
  fs.writeFileSync(
    out + "/style.css",
    [
      "style",
      "sakura",
      "muse",
      "workspace",
      "spaces",
      "control",
      "drawer",
      "music",
      "rail-editor",
      "appearance",
      "companion",
      "mascot",
      "shield",
    ]
      .map((f) => fs.readFileSync("ui/" + f + ".css", "utf8"))
      .join("\n"),
  );
  fs.copyFileSync("shields/lists/README.md", out + "/rules/NOTICE.txt");
}
