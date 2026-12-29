import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

export function sourceCommit() {
  const specified = process.env.ORLA_SOURCE_REVISION;
  if (specified !== undefined) {
    if (!/^[0-9a-f]{40}$/.test(specified))
      throw Error(
        "ORLA_SOURCE_REVISION precisa do identificador completo do commit.",
      );
    return specified;
  }
  // An extracted archive may be inside another Git repository. Never stamp
  // its parent's revision, or call a modified checkout a clean release.
  if (!fs.existsSync(".git")) return null;
  try {
    const git = (...args) =>
      execFileSync("git", args, {
        encoding: "utf8",
        stdio: "pipe",
        windowsHide: true,
      }).trim();
    if (git("status", "--porcelain", "--untracked-files=no")) return null;
    const commit = git("rev-parse", "HEAD");
    return /^[0-9a-f]{40}$/.test(commit) ? commit : null;
  } catch {
    return null;
  }
}

export function verifyPanel(folder, version, commit) {
  const expected = Buffer.from(
    (commit ? version + "+" + commit : version) + "\0",
    "utf16le",
  );
  for (const file of ["Orla.Painel.exe", "Orla.Painel.dll"]) {
    if (!fs.readFileSync(path.join(folder, file)).includes(expected))
      throw Error(
        file +
          " não corresponde à revisão das fontes. Execute npm run build novamente.",
      );
  }
}
