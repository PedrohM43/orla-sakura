import { useEffect, useState } from "react";
import { returnKey, returnPoint, validOrigin } from "../core/space-return";
import { sessionStore } from "../core/session";
import { belongsHere } from "../core/context";

async function resolveOrigin(owner: number) {
  const [board, point] = await Promise.all([
    chrome.tabs.getCurrent(),
    returnPoint(owner),
  ]);
  if (
    !board?.id ||
    board.windowId !== owner ||
    !belongsHere(board) ||
    point?.board !== board.id
  )
    return;
  if (point.origin === null) return { board, tab: null };
  const tab = await chrome.tabs.get(point.origin);
  if (
    validOrigin(
      tab,
      owner,
      board.id,
      chrome.runtime.getURL("index.html#espacos"),
    )
  )
    return { board, tab };
}

export function useSpaceReturn(
  owner: number,
  home: () => void,
  toast: (text: string) => void,
) {
  const [target, setTarget] = useState<number | null>();
  useEffect(() => {
    let seq = 0;
    const refresh = async () => {
      const request = ++seq;
      const result = await resolveOrigin(owner).catch(() => undefined);
      if (request === seq)
        setTarget(result?.tab === null ? null : result?.tab.id);
    };
    const changed = (records: Record<string, unknown>) => {
      if (records[returnKey(owner)]) void refresh();
    };
    const storage = sessionStore();
    storage.onChanged.addListener(changed);
    document.addEventListener("visibilitychange", refresh);
    void refresh();
    return () => {
      ++seq;
      storage.onChanged.removeListener(changed);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [owner]);

  const goHome = async () => {
    const point = await returnPoint(owner);
    if (point && point.board === (await chrome.tabs.getCurrent())?.id)
      await sessionStore().remove(returnKey(owner));
    home();
  };
  const goBack = async () => {
    try {
      const result = await resolveOrigin(owner);
      if (!result?.board.active) throw Error();
      if (result.tab === null && target === null) await goHome();
      else if (target && target === result.tab?.id)
        await chrome.tabs.update(target, { active: true });
      else throw Error();
    } catch {
      setTarget(undefined);
      toast("A aba anterior não está mais nesta janela.");
    }
  };
  return {
    available: target !== undefined,
    goBack,
    goHome,
    home: target === null,
  };
}
