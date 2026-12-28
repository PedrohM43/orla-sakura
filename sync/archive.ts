import { derive, open, seal, type Envelope } from "./crypto";
import { validLink, type Link } from "../core/settings";
import { entries, type Login } from "./vault";
export type Snapshot = {
  created: number;
  bookmarks: Link[];
  history: Link[];
  extensions: { id: string; name: string }[];
  logins: Login[];
};
function safeLinks(links: { title?: string; url?: string }[]) {
  if (!Array.isArray(links) || links.length > 10000)
    throw Error("Lista inválida.");
  return links.flatMap((l) => {
    try {
      if (l.url && /^https?:\/\//i.test(l.url))
        return [
          {
            url: validLink(l.url),
            title: String(l.title || l.url).slice(0, 500),
          },
        ];
    } catch {}
    return [];
  });
}
export async function snapshot(logins: Login[], pass: string) {
  const bookmarks = await chrome.bookmarks.search({});
  const history = await chrome.history.search({
    text: "",
    startTime: 0,
    maxResults: 5000,
  });
  const known = (await chrome.storage.local.get("extensionList"))
    .extensionList as { id: string; name: string }[] | undefined;
  const installed = (await chrome.management.getAll())
    .filter((x) => x.type === "extension" && x.id !== chrome.runtime.id)
    .map(({ name, id }) => ({ name, id }));
  const extensions = [
    ...new Map(
      [...(known || []), ...installed].map((item) => [item.id, item]),
    ).values(),
  ];
  const payload: Snapshot = {
    created: Date.now(),
    bookmarks: safeLinks(bookmarks),
    history: safeLinks(history),
    extensions,
    logins,
  };
  return seal(payload, await derive(pass), "sync");
}
export async function inspect(file: Envelope, pass: string): Promise<Snapshot> {
  const s = await open(file, await derive(pass, file.salt), "sync");
  if (!Number.isFinite(s.created) || !Array.isArray(s.extensions))
    throw Error("Dados inválidos.");
  return {
    created: s.created,
    bookmarks: safeLinks(s.bookmarks),
    history: safeLinks(s.history),
    logins: entries(s.logins),
    extensions: s.extensions.filter(
      (x: any) => /^[a-p]{32}$/.test(x.id) && typeof x.name === "string",
    ),
  };
}
export async function merge(s: Snapshot) {
  const existing = new Set(
    (await chrome.bookmarks.search({})).map((b) => b.url),
  );
  const visited = new Set(
    (
      await chrome.history.search({ text: "", startTime: 0, maxResults: 10000 })
    ).map((h) => h.url),
  );
  for (const b of s.bookmarks)
    if (!existing.has(b.url)) {
      await chrome.bookmarks.create(b);
      existing.add(b.url);
    }
  for (const h of [...s.history].reverse())
    if (!visited.has(h.url)) {
      await chrome.history.addUrl({ url: h.url });
      visited.add(h.url);
    }
  await chrome.storage.local.set({ extensionList: s.extensions });
}
