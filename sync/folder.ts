import { inspect, merge, snapshot, type Snapshot } from "./archive";
import { loadFile, type Login } from "./vault";

// Each device writes only its own encrypted snapshot. The storage provider
// transports opaque files. This is a union merge, not a deletion protocol.
export function union(items: Snapshot[]): Snapshot {
  const merged: Snapshot = {
    bookmarks: [],
    history: [],
    extensions: [],
    logins: [],
    created: 0,
  };
  const bookmarks = new Map(),
    history = new Map(),
    extensions = new Map(),
    logins = new Map();
  for (const data of items.slice().sort((a, b) => a.created - b.created)) {
    merged.created = Math.max(merged.created, data.created);
    for (const row of data.bookmarks) bookmarks.set(row.url, row);
    for (const row of data.history) history.set(row.url, row);
    for (const row of data.extensions) extensions.set(row.id, row);
    for (const row of data.logins)
      logins.set(JSON.stringify([row.site, row.user, row.password]), row);
  }
  if (
    logins.size > 5000 ||
    bookmarks.size > 10000 ||
    history.size > 10000 ||
    extensions.size > 2000
  )
    throw Error("Dados demais para mesclar com segurança.");
  return {
    ...merged,
    bookmarks: [...bookmarks.values()],
    history: [...history.values()],
    extensions: [...extensions.values()],
    logins: [...logins.values()],
  };
}
export async function syncFolder(
  password: string,
  current: Login[],
  save: (next: Login[]) => Promise<void>,
  isCurrent: () => boolean,
) {
  if (!("showDirectoryPicker" in window))
    throw Error("Abra o cofre pela nova aba para selecionar uma pasta.");
  const folder: FileSystemDirectoryHandle = await (
    window as any
  ).showDirectoryPicker({ mode: "readwrite", id: "orla-sync" });
  const valid = /^orla-[a-f0-9-]{36}\.json$/;
  await navigator.locks.request("orla-folder", async () => {
    let { device } = await chrome.storage.local.get("device");
    if (typeof device !== "string" || !valid.test(device)) {
      device = "orla-" + crypto.randomUUID() + ".json";
      await chrome.storage.local.set({ device });
    }
    const files: Snapshot[] = [];
    const unlocked = () => {
      if (!isCurrent())
        throw Error("Cofre bloqueado. Desbloqueie para sincronizar.");
    };
    for await (const handle of (folder as any).values()) {
      if (handle.kind !== "file" || !valid.test(handle.name)) continue;
      unlocked();
      if (files.length >= 12)
        throw Error("O limite é de 12 dispositivos por pasta.");
      files.push(
        await inspect(await loadFile(await handle.getFile(), "sync"), password),
      );
    }
    unlocked();
    const all = union([
      ...files,
      {
        created: Date.now(),
        logins: current,
        history: [],
        bookmarks: [],
        extensions: [],
      },
    ]);
    if (
      !confirm(
        "Mesclar dados de " +
          files.length +
          " arquivos e gravar uma cópia criptografada deste perfil? O arquivo inclui senhas, histórico, favoritos e a lista de extensões.",
      )
    )
      return;
    unlocked();
    if (files.length) {
      await save(all.logins);
      await merge(all);
    }
    unlocked();
    const payload = await snapshot(all.logins, password);
    unlocked();
    const target = await folder.getFileHandle(device as string, {
      create: true,
    });
    const writer = await target.createWritable();
    try {
      await writer.write(JSON.stringify(payload));
      unlocked();
      await writer.close();
    } catch (e) {
      await writer.abort().catch(() => {});
      throw e;
    }
  });
}
