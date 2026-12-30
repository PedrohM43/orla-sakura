// In split mode the browser runs one worker per browsing context. Keep
// explicit checks at tab, window and message boundaries as well.
export const isPrivate =
  typeof chrome !== "undefined" &&
  chrome.extension?.inIncognitoContext === true;

export function belongsHere(entry: { incognito?: boolean }) {
  return (entry.incognito === true) === isPrivate;
}

export const contentScope = isPrivate ? "incognito_session_only" : "regular";
