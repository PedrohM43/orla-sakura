// Inspect only the closed shadow of the disposable, offline test page.
// Input still travels through Chromium as trusted physical pointer events.
import { setTimeout as wait } from "node:timers/promises";
const clients = new WeakMap();
let windowButton;
// Only the Windows integration harness has an out-of-document menu.
export function nativeButtons(driver) {
  windowButton = driver;
}
export async function railButton(
  page,
  name,
  click = true,
  timeout = 9000,
  cssClass,
) {
  if (windowButton) {
    const result = await windowButton(name, click);
    if (result) return result;
  }
  const session =
    clients.get(page) || (await page.context().newCDPSession(page));
  clients.set(page, session);
  const end = performance.now() + timeout;
  let labels = [];
  while (performance.now() < end) {
    const { root } = await session.send("DOM.getDocument", {
      depth: -1,
      pierce: true,
    });
    const pending = [root];
    labels = [];
    while (pending.length) {
      const node = pending.pop();
      pending.push(...(node.children || []), ...(node.shadowRoots || []));
      const attrs = node.attributes || [];
      const label = attrs.indexOf("aria-label");
      if (node.nodeName !== "BUTTON" || label < 0) continue;
      labels.push(attrs[label + 1]);
      if (attrs[label + 1] !== name) continue;
      if (
        cssClass &&
        !attrs[attrs.indexOf("class") + 1]?.split(" ").includes(cssClass)
      )
        continue;
      const nodeId = node.nodeId;
      try {
        if (click) await session.send("DOM.scrollIntoViewIfNeeded", { nodeId });
        const { model } = await session.send("DOM.getBoxModel", { nodeId });
        const [x1, y1, , , x2, y2] = model.border;
        if (click)
          await page.mouse.click((x1 + x2) / 2, (y1 + y2) / 2, {
            button: click === "right" ? "right" : "left",
          });
        return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
      } catch {
        // A hidden list selector and a visible preference switch can have
        // the same accessible name. Keep looking for a visible match.
        continue;
      }
    }
    await wait(75);
  }
  throw Error(
    "Controle ausente: " + name + ". Encontrados: " + labels.join(", "),
  );
}

// Evaluated inside an extension test page. Match both browser-assigned
// identifiers so unrelated popups can never satisfy these assertions.
export async function displayedPane({ url, homeId, article }) {
  const owner = await chrome.windows.getCurrent({ populate: true });
  const key = "panes:" + owner.id;
  const ws = (await chrome.storage.session.get(key))[key];
  if (
    !ws ||
    ws.visible.length !== 1 ||
    owner.tabs.some((t) => t.splitViewId >= 0)
  )
    return false;
  const item = ws.items.find((x) => ws.visible.includes(x.id));
  if (!item || owner.tabs.some((t) => t.id === item.tab)) return false;
  if (homeId && !owner.tabs.some((t) => t.id === homeId)) return false;
  if (article && !owner.tabs.some((t) => t.url === article)) return false;
  const win = await chrome.windows.get(item.win, { populate: true });
  const [tab] = win.tabs;
  return (
    win.type === "popup" &&
    win.state !== "minimized" &&
    win.tabs.length === 1 &&
    tab?.id === item.tab &&
    tab.url?.startsWith(url) &&
    tab.id
  );
}

export async function parkedPanes({ ids, homeId, article }) {
  const owner = await chrome.windows.getCurrent({ populate: true });
  if (owner.tabs.some((t) => t.splitViewId >= 0 || ids?.includes(t.id)))
    return false;
  if (homeId && !owner.tabs.some((t) => t.id === homeId && t.active))
    return false;
  if (article && !owner.tabs.some((t) => t.url === article && t.active))
    return false;
  const key = "panes:" + owner.id;
  const ws = (await chrome.storage.session.get(key))[key];
  if (!ws || ws.visible.length || ws.base) return false;
  const parked = await Promise.all(
    ws.items.map((x) => chrome.windows.get(x.win, { populate: true })),
  );
  return (
    parked.every(
      (w) =>
        w.type === "popup" && w.state === "minimized" && w.tabs.length === 1,
    ) &&
    (!ids ||
      ids.every((id) =>
        parked.some((w) => w.tabs[0].id === id && !w.tabs[0].discarded),
      ))
  );
}

// A newly painted extension iframe can have a DOM before Chromium routes
// pointer events to its renderer. Move the pointer first and verify hover
// inside that frame. A click is sent exactly once, never retried.
export async function clickInPanel(control) {
  const limit = performance.now() + 6000;
  do {
    await control.hover({ timeout: 6000 });
    if (await control.evaluate((el) => el.matches(":hover"))) {
      await control.click({ timeout: 6000 });
      return;
    }
    await wait(32);
  } while (performance.now() < limit);
  throw Error("O controle do painel não recebeu o ponteiro.");
}
