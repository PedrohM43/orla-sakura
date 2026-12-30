import { sessionStore } from "./session";
import { belongsHere } from "./context";
import { trustedUI } from "./frame";

type Tab = chrome.tabs.Tab;
export type Division = {
  windowId: number;
  splitId: number;
  left: number;
  right: number;
  fixed: number;
};

type Command =
  | { kind: "start"; active: number; target: number; link?: string }
  | { kind: "replace"; pair: Division; target: number }
  | { kind: "invert" | "fix" | "undo"; pair: Division };

const stale = "As abas mudaram. Escolha a divisão de novo.";
const invalid =
  "Escolha outra aba do mesmo grupo, com a mesma fixação e sem outra divisão.";
const key = (windowId: number) => "orla-split:" + windowId;
export const inSplit = (tab: Tab) => (tab.splitViewId ?? -1) >= 0;
export const compatible = (anchor: Tab, tab: Tab) =>
  tab.id !== undefined &&
  tab.id !== anchor.id &&
  tab.windowId === anchor.windowId &&
  tab.groupId === anchor.groupId &&
  tab.pinned === anchor.pinned &&
  !inSplit(tab);

// Only local numeric identifiers survive a panel remount. The user can have
// more than one pair per window. Never persist URLs, page titles or history.
async function fixedTabs(windowId: number): Promise<Record<string, number>> {
  const name = key(windowId);
  return ((await sessionStore().get(name))[name] ?? {}) as Record<
    string,
    number
  >;
}
async function remember(windowId: number, pair?: Division) {
  const [saved, tabs] = await Promise.all([
    fixedTabs(windowId),
    chrome.tabs.query({ windowId }),
  ]);
  const next: Record<string, number> = {};
  for (const tab of tabs) {
    if (!inSplit(tab) || tab.id === undefined) continue;
    const id = tab.splitViewId!;
    if ((pair && id === pair.splitId ? pair.fixed : saved[id]) === tab.id)
      next[id] = tab.id;
  }
  if (Object.keys(next).length)
    await sessionStore().set({ [key(windowId)]: next });
  else await sessionStore().remove(key(windowId));
}

export async function division(tabs: Tab[]): Promise<Division | undefined> {
  const current = tabs.find((tab) => tab.active);
  if (!current || !inSplit(current)) return;
  const { windowId, splitViewId: splitId } = current;
  const pair = tabs
    .filter((t) => t.windowId === windowId && t.splitViewId === splitId)
    .sort((a, b) => a.index - b.index);
  if (pair.length !== 2 || pair[0].index + 1 !== pair[1].index) return;
  const left = pair[0].id;
  const right = pair[1].id;
  if (left === undefined || right === undefined || splitId === undefined)
    return;
  const fixed = (await fixedTabs(windowId))[splitId] === right ? right : left;
  return { windowId, splitId, left, right, fixed };
}

// The surface can be unmounted as soon as the browser unsplits the two
// pages. Keep the complete operation in the worker, including recovery.
export async function runSplit(windowId: number, action: Command) {
  const reply = await chrome.runtime.sendMessage({
    cmd: "orla-split",
    windowId,
    action,
  });
  if (!reply?.ok)
    throw Error(reply?.error || "O painel perdeu a conexão com a janela.");
}

function matches(expected: Tab[], actual: Tab[]) {
  return (
    expected.length === actual.length &&
    expected.every((a, i) => {
      const b = actual[i];
      return (
        a.id === b.id &&
        a.windowId === b.windowId &&
        a.pinned === b.pinned &&
        a.groupId === b.groupId &&
        (a.splitViewId ?? -1) === (b.splitViewId ?? -1)
      );
    })
  );
}

const ordered = async (windowId: number) =>
  (await chrome.tabs.query({ windowId })).sort((a, b) => a.index - b.index);

// Chromium uses physical tab-strip order. Move one existing tab next to
// the anchor, taking into account the slot it vacates before insertion.
// Neither the anchor nor the other tabs change their relative order.
async function combine(
  tabs: Tab[],
  anchor: Tab,
  moving: Tab,
  fixedOnLeft: boolean,
  previous?: Division,
  link?: string,
) {
  const { windowId } = anchor;
  const fixed = anchor.id!;
  const target = moving.id!;
  const activeId = tabs.find((t) => t.active)?.id;
  const left = fixedOnLeft ? fixed : target;
  const right = fixedOnLeft ? target : fixed;
  const plain = tabs.map((t) =>
    previous && t.splitViewId === previous.splitId
      ? { ...t, splitViewId: -1 }
      : t,
  );
  const arranged = plain.filter((t) => t.id !== target);
  const position =
    arranged.findIndex((t) => t.id === fixed) + (fixedOnLeft ? 1 : 0);
  arranged.splice(
    position,
    0,
    plain.find((t) => t.id === target)!,
  );
  const needsMove = moving.index !== position;
  const check = async (order: Tab[]) => {
    const current = await ordered(windowId);
    const focused = current.find((t) => t.active)?.id;
    const selected = current.find((t) => t.id === target);
    if (
      !matches(order, current) ||
      focused === undefined ||
      (focused !== activeId &&
        focused !== previous?.left &&
        focused !== previous?.right) ||
      (link !== undefined &&
        (!selected || selected.url !== link || selected.pendingUrl))
    )
      throw Error(stale);
  };

  if (previous) await chrome.tabs.unsplit(previous.splitId);
  let splitId: number;
  let moved = false;
  try {
    if (needsMove) {
      await check(plain);
      await chrome.tabs.move(target, { index: position });
      moved = true;
    }
    await check(arranged);
    splitId = await chrome.tabs.createSplit([left, right]);
  } catch {
    // Only undo our own move. A concurrent drag, group change or close
    // invalidates the saved positions and must never be overwritten.
    if (moved && matches(arranged, await ordered(windowId)))
      await chrome.tabs.move(target, { index: moving.index }).catch(() => {});
    if (previous && matches(plain, await ordered(windowId))) {
      const restored = await chrome.tabs
        .createSplit([previous.left, previous.right])
        .catch(() => undefined);
      if (restored !== undefined)
        await remember(windowId, { ...previous, splitId: restored });
    }
    throw Error(
      "Não foi possível combinar as páginas. Confira as abas e tente de novo.",
    );
  }
  await remember(windowId, { windowId, splitId, left, right, fixed });
  if (previous && target !== previous.left && target !== previous.right) {
    // Bring the replacement into view without stealing focus from a new
    // selection the user made while the browser was rearranging the pair.
    const current = await ordered(windowId);
    const active = current.find((t) => t.active);
    if (
      active &&
      (active.id === previous.left || active.id === previous.right) &&
      current.some((t) => t.id === target && t.splitViewId === splitId)
    )
      await chrome.tabs.update(target, { active: true });
  }
}

async function handle(windowId: number, action: Command) {
  const tabs = await ordered(windowId);
  const active = tabs.find((t) => t.active);
  if (!active || !belongsHere(active) || active.id === undefined)
    throw Error(stale);
  if (action.kind === "start") {
    if (active.id !== action.active || inSplit(active)) throw Error(stale);
    const next = tabs.find((t) => t.id === action.target);
    if (!next || !compatible(active, next)) throw Error(invalid);
    return combine(tabs, active, next, true, undefined, action.link);
  }
  const pair = await division(tabs);
  const expected = action.pair;
  if (
    !pair ||
    pair.splitId !== expected?.splitId ||
    pair.windowId !== expected.windowId ||
    pair.left !== expected.left ||
    pair.right !== expected.right ||
    pair.fixed !== expected.fixed
  )
    throw Error(stale);
  const fixedOnLeft = pair.fixed === pair.left;
  const other = fixedOnLeft ? pair.right : pair.left;
  if (action.kind === "fix")
    return remember(windowId, { ...pair, fixed: other });
  if (action.kind === "undo") {
    await chrome.tabs.unsplit(pair.splitId);
    return remember(windowId);
  }
  const fixed = tabs.find((t) => t.id === pair.fixed)!;
  if (action.kind === "invert")
    return combine(
      tabs,
      fixed,
      tabs.find((t) => t.id === other)!,
      !fixedOnLeft,
      pair,
    );
  if (action.kind === "replace") {
    const next = tabs.find((t) => t.id === action.target);
    if (!next || !compatible(fixed, next)) throw Error(invalid);
    return combine(tabs, fixed, next, fixedOnLeft, pair);
  }
  throw Error(stale);
}

export function trackSplits() {
  chrome.windows.onRemoved.addListener((windowId) => {
    void sessionStore().remove(key(windowId));
  });
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.cmd !== "orla-split" || sender.id !== chrome.runtime.id)
      return;
    const { windowId, action } = message;
    void (async () => {
      if (
        !Number.isInteger(windowId) ||
        windowId < 0 ||
        !action ||
        (sender.tab && !belongsHere(sender.tab)) ||
        (sender.tab && sender.tab.windowId !== windowId) ||
        !(await trustedUI(sender))
      )
        throw Error(stale);
      if (!chrome.tabs.createSplit || !chrome.tabs.unsplit)
        throw Error("Este navegador não oferece divisão de páginas.");
      const win = await chrome.windows.get(windowId);
      if (!belongsHere(win) || win.type !== "normal") throw Error(stale);
      await navigator.locks.request(
        key(windowId),
        { ifAvailable: true },
        async (lock) => {
          if (!lock) throw Error("Aguarde o ajuste das páginas.");
          await handle(windowId, action);
        },
      );
    })()
      .then(() => reply({ ok: true }))
      .catch((error) =>
        reply({
          error: error instanceof Error ? error.message : stale,
        }),
      );
    return true;
  });
}
