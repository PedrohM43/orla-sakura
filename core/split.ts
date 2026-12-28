// Pin buttons and the tab list share Chromium's split constraints. Never
// unpin, dissolve a group, or close a tab opened by the user to make a pair.
type Target = { id: number } | { url: string };
const split = (tab: chrome.tabs.Tab) => (tab.splitViewId ?? -1) >= 0;
const same = (a: chrome.tabs.Tab, b: chrome.tabs.Tab) =>
  a.groupId === b.groupId && a.pinned === b.pinned && !split(b);
const change = "As abas mudaram. Escolha a divisão de novo.";
let working = false;
export async function beside(activeId: number, target: Target) {
  if (working) return;
  if (!chrome.tabs.createSplit || !chrome.tabs.unsplit)
    throw new Error("Este motor não oferece divisão de abas.");
  working = true;
  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const active = tabs.find((t) => t.id === activeId);
    if (!active || !active.active || split(active)) throw new Error(change);
    const { windowId } = active;
    const link = "url" in target ? target.url : undefined;
    if (link !== undefined) {
      const url = new URL(link);
      if (
        !["https:", "http:"].includes(url.protocol) ||
        url.username ||
        url.password
      )
        throw new Error("Confira o endereço do link.");
    }
    const candidates = tabs.filter(
      (t) =>
        t.id !== activeId &&
        ("id" in target
          ? t.id === target.id
          : t.url === target.url && !t.pendingUrl),
    );
    const existing = candidates.find((t) => same(active, t));
    if (
      !existing &&
      ("id" in target ||
        candidates.length ||
        active.groupId !== -1 ||
        active.pinned)
    )
      throw new Error(
        "Escolha abas do mesmo grupo, com a mesma fixação e sem outra divisão.",
      );
    let moved = false;
    let id = existing?.id;
    let pair: number | undefined;
    const position =
      active.index + (existing && existing.index < active.index ? 0 : 1);
    try {
      if (existing && id !== undefined) {
        if (existing.index !== position) {
          await chrome.tabs.move(id, { index: position });
          moved = true;
        }
      } else if (link !== undefined) {
        // Open the actual URL only after the split succeeds.
        id = (
          await chrome.tabs.create({
            active: false,
            index: position,
            windowId,
            url: "about:blank",
          })
        ).id;
      }
      if (id === undefined) throw Error(change);
      const [a, b] = await Promise.all([
        chrome.tabs.get(activeId),
        chrome.tabs.get(id),
      ]);
      if (
        !a.active ||
        split(a) ||
        !same(a, b) ||
        a.windowId !== windowId ||
        b.windowId !== windowId ||
        a.index + 1 !== b.index ||
        (existing && link && (b.url !== link || b.pendingUrl)) ||
        (!existing && (b.pendingUrl || b.url) !== "about:blank")
      )
        throw Error(change);
      pair = await chrome.tabs.createSplit([activeId, id]);
      if (!existing && link) await chrome.tabs.update(id, { url: link });
    } catch {
      if (id !== undefined) {
        const current = await chrome.tabs.get(id).catch(() => null);
        if (
          current &&
          current.windowId === windowId &&
          current.index === position
        ) {
          if (
            existing &&
            moved &&
            same(active, current) &&
            !current.active &&
            tabOrder(tabs, activeId, id) ===
              tabOrder(await chrome.tabs.query({ windowId }), activeId, id)
          )
            await chrome.tabs
              .move(id, { index: existing.index })
              .catch(() => {});
          if (
            !existing &&
            (current.pendingUrl || current.url) === "about:blank" &&
            !current.pinned &&
            current.groupId === -1 &&
            (!split(current) || current.splitViewId === pair)
          ) {
            if (pair !== undefined && current.splitViewId === pair)
              await chrome.tabs.unsplit(pair).catch(() => {});
            const blank = await chrome.tabs.get(id).catch(() => null);
            if (
              blank &&
              !split(blank) &&
              !blank.active &&
              !blank.pinned &&
              blank.windowId === windowId &&
              blank.groupId === -1 &&
              (blank.pendingUrl || blank.url) === "about:blank"
            )
              await chrome.tabs.remove(id).catch(() => {});
          }
        }
      }
      throw new Error(
        "Não foi possível combinar as abas. Confira os grupos e tente novamente.",
      );
    }
  } finally {
    working = false;
  }
}

// Restore the original position only while the other tabs keep their order.
function tabOrder(tabs: chrome.tabs.Tab[], active: number, target: number) {
  return tabs
    .filter((t) => t.id !== target)
    .map((t) =>
      [
        t.id,
        t.groupId,
        t.pinned,
        t.splitViewId,
        t.id === active && t.active,
      ].join(":"),
    )
    .join("|");
}
