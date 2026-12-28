import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const app = ["Orla-fork", "Orla", "Orla-Debian", "Orla-custom"]
  .map((folder) =>
    path.resolve(
      "release",
      folder,
      "Orla" + (process.platform === "win32" ? ".exe" : ""),
    ),
  )
  .find((p) => fs.existsSync(p));
if (!app)
  throw Error("Primeiro execute o script de build para sua plataforma.");
spawn(app, [process.argv[2] || "pessoal"], { stdio: "inherit" });
