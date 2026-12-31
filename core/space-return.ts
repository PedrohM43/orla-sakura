import { belongsHere } from "./context";
import { sessionStore } from "./session";

// Tab IDs are meaningful only for this browser session. A null origin means
// the new tab itself became the board, so its own home view can be restored.
export type ReturnPoint = { board: number; origin: number | null };
export const returnKey = (owner: number) => "orla.spaceReturn:" + owner;
type Tab = Pick<
  chrome.tabs.Tab,
  "id" | "windowId" | "incognito" | "url" | "pendingUrl"
>;

export function validOrigin(
  tab: Tab,
  owner: number,
  board: number,
  boardURL: string,
) {
  return (
    tab.id !== undefined &&
    tab.id !== board &&
    tab.windowId === owner &&
    belongsHere(tab) &&
    tab.url !== boardURL &&
    tab.pendingUrl !== boardURL
  );
}

export async function returnPoint(owner: number) {
  const key = returnKey(owner);
  const value = (await sessionStore().get(key))[key] as
    Partial<ReturnPoint> | undefined;
  if (
    value &&
    Number.isInteger(value.board) &&
    (value.origin === null || Number.isInteger(value.origin))
  )
    return value as ReturnPoint;
}

export async function forgetReturnTab(owner: number, tab: number) {
  const point = await returnPoint(owner);
  if (point && (tab === point.origin || tab === point.board))
    await sessionStore().remove(returnKey(owner));
}
