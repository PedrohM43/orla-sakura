import { belongsHere } from "./context";
import {
  downloadFailed,
  downloadVideoLabel,
  isPlaylist,
  mediaURL,
  noVideoFile,
  responseFormat,
  videoFilename,
} from "./video-file";

const menu = "orla-download-video";
type Request = {
  title: string;
  type: string;
  decide: (error?: string) => void;
};
// Only match our own explicit HTTP downloads while the browser negotiates
// the file name. Nothing here is persisted or shared with the player UI.
const pending = new Map<string, Request>();
const assembled = new Map<string, string>();

export async function downloadAssembled(blob: string, filename: string) {
  // An onDeterminingFilename listener can replace downloads.download's
  // suggestion with a Blob UUID. Supply the same safe name in both places.
  assembled.set(blob, filename);
  try {
    const id = await chrome.downloads.download({
      url: blob,
      filename,
      conflictAction: "uniquify",
    });
    return id;
  } catch (error) {
    assembled.delete(blob);
    throw error;
  } finally {
    setTimeout(() => assembled.delete(blob), 30000);
  }
}

export async function downloadFile(
  url: unknown,
  title: unknown,
  type: unknown,
) {
  const parsed = mediaURL(url);
  if (
    !parsed ||
    typeof title !== "string" ||
    title.length > 512 ||
    typeof type !== "string" ||
    type.length > 128 ||
    isPlaylist(parsed, type)
  )
    throw Error(noVideoFile);
  const key = parsed.href;
  if (pending.has(key))
    throw Error("O download deste vídeo já está começando.");
  const check = new Promise<string | undefined>((decide) => {
    pending.set(key, { title, type, decide });
  });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    // Chromium handles redirects, large files, conflicts, prompts and the
    // user's download folder. Do not buffer the video or forward cookies.
    await chrome.downloads
      .download({ url: key, conflictAction: "uniquify" })
      .catch(() => {
        throw Error(downloadFailed);
      });
    timeout = setTimeout(() => pending.get(key)?.decide(downloadFailed), 12000);
    const error = await check;
    if (error) throw Error(error);
  } finally {
    clearTimeout(timeout);
    pending.delete(key);
  }
}

export function trackVideoDownloads() {
  chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
    const local = assembled.get(item.url);
    if (local && item.byExtensionId === chrome.runtime.id && belongsHere(item)) {
      assembled.delete(item.url);
      suggest({ filename: local, conflictAction: "uniquify" });
      return;
    }
    const request =
      item.byExtensionId === chrome.runtime.id && belongsHere(item)
        ? pending.get(item.url)
        : undefined;
    if (!request) return suggest();
    const url = mediaURL(item.finalUrl || item.url);
    const format = url && responseFormat(item.mime, url, request.type);
    if (format) {
      suggest({
        filename: videoFilename(request.title, format),
        conflictAction: "uniquify",
      });
      request.decide();
      return;
    }
    // Stop before Chrome finalizes an expired link, a login page, an
    // executable or a streaming manifest under a misleading video suffix.
    void chrome.downloads
      .cancel(item.id)
      .catch(() => {})
      .finally(() => {
        request.decide(noVideoFile);
        suggest();
      });
    return true;
  });

  // When the browser owns the context menu (e.g. native fullscreen), use
  // the same element checks as the Orla menu. Never download info.srcUrl
  // blindly or pass a URL to another tab.
  chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create(
      {
        id: menu,
        title: downloadVideoLabel,
        contexts: ["video"],
        documentUrlPatterns: ["http://*/*", "https://*/*"],
      },
      () => {
        void chrome.runtime.lastError;
      },
    );
  });
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (
      info.menuItemId !== menu ||
      !tab?.id ||
      !belongsHere(tab) ||
      info.mediaType !== "video"
    )
      return;
    void chrome.tabs
      .sendMessage(
        tab.id,
        { cmd: "orla-video-native-download" },
        { frameId: info.frameId ?? 0 },
      )
      .catch(() => {});
  });
}
