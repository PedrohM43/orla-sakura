export const focusModes = ["together", "page", "player", "app"] as const;
export type FocusMode = (typeof focusModes)[number];
export const soundModes = ["original", "page", "player", "silent"] as const;
export type FocusSource = (typeof soundModes)[number];
export type FocusState = {
  mode: FocusMode;
  page: string;
  app?: string;
  player: boolean;
  canFollow: boolean;
  follow: boolean;
  listening?: FocusSource;
};
export type FocusChoice = {
  focus?: FocusMode;
  followSound?: boolean;
  listening?: FocusSource;
  savedSound?: FocusSource;
  soundPage?: number;
  soundPlayer?: string;
};

export function focusAvailable(
  mode: unknown,
  player: boolean,
  app: boolean,
): mode is FocusMode {
  return (
    (app || player) &&
    (mode === "together" ||
      mode === "page" ||
      (mode === "app" && app) ||
      (mode === "player" && player))
  );
}

export function pageName(address?: string) {
  if (!address?.startsWith("http")) return "Orla";
  try {
    const host = new URL(address).hostname;
    if (/(^|\.)youtube\.com$/.test(host) || host === "youtu.be")
      return "YouTube";
    if (/(^|\.)twitch\.tv$/.test(host)) return "Twitch";
  } catch {}
  return "Página";
}

// A focus change is a short-lived choice inside one window. The stored
// panel size, pinning, player preferences and app selection stay untouched.
// Bind sound to this pair of tabs. Opening a third page must not silence it.
export function bindSound(state: FocusChoice, page: number, player: string) {
  if (state.soundPage !== page || state.soundPlayer !== player) {
    clearSound(state);
    state.soundPage = page;
    state.soundPlayer = player;
  }
}
export function clearSound(state: FocusChoice) {
  delete state.listening;
  delete state.savedSound;
  delete state.soundPage;
  delete state.soundPlayer;
}
export function setSource(state: FocusChoice, source: FocusSource) {
  state.listening = source;
  if (!state.focus) state.savedSound = source;
}
export function chooseFocus(state: FocusChoice, mode: FocusMode) {
  if (mode === "together") {
    delete state.focus;
    if (state.savedSound && state.savedSound !== "original")
      state.listening = state.savedSound;
    else clearSound(state);
    return;
  }
  state.focus = mode;
  if (
    state.followSound &&
    state.listening !== "silent" &&
    (mode === "player" || mode === "page")
  )
    state.listening = mode;
  // Reading or replying in the app keeps the previously selected audio.
}

export function focusWidth(
  mode: FocusMode | undefined,
  available: number,
  preferred: number,
  withApp: boolean,
) {
  if (mode === "page") {
    const small = Math.min(
      withApp ? 284 : 256,
      Math.max(withApp ? 232 : 186, Math.round(available * 0.23)),
    );
    return Math.min(small, Math.max(0, preferred - 32));
  }
  if (mode === "player" || mode === "app") {
    const film = mode === "player";
    const fraction = film ? 0.59 : 0.5;
    return Math.min(
      film ? 1280 : 1050,
      Math.max(preferred + 84, Math.round(available * fraction)),
    );
  }
  return preferred;
}
