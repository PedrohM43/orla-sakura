import { belongsHere } from "./context";
import { trustedUI } from "./frame";
import { videoFilename } from "./video-file";
import { downloadAssembled } from "./video-downloads";
import {
  videoDocument,
  videoOfflineError,
  videoConnection,
  type VideoCommand,
  type VideoReply,
} from "./video-job-api";
import {
  estimatedBytes,
  inspectPlayer,
  mediaHost,
  selectStream,
  streamChoices,
  changedStream,
  unavailableStream,
} from "./video-provider";
import { youtubeItem } from "./video-site";

const pageUrl = chrome.runtime.getURL(videoDocument);
const serialized = <T>(run: () => Promise<T>) =>
  navigator.locks.request("orla-video-document", run);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type Sender = chrome.runtime.MessageSender;
let remote: chrome.runtime.Port | undefined;
let waking: Promise<void> | undefined;
const pending = new Map<string, (reply: VideoReply) => void>();
function link(port: chrome.runtime.Port) {
  const s = port.sender;
  if (
    port.name !== videoConnection ||
    s?.id !== chrome.runtime.id ||
    s.url !== pageUrl ||
    s.tab
  )
    return;
  let closed = false;
  port.onDisconnect.addListener(() => {
    closed = true;
    if (remote !== port) return;
    remote = undefined;
    for (const finish of pending.values()) finish({ error: videoOfflineError });
  });
  port.onMessage.addListener(({ id, reply }) => {
    if (remote === port) pending.get(id)?.(reply);
  });
  void activeDocument().then((doc) => {
    // Chromium can omit documentId on a tabless offscreen Port. Match
    // its private URL, extension ID and the actual offscreen context.
    if (closed || !doc || (s.documentId && doc.documentId !== s.documentId))
      return;
    remote = port;
  });
}

// A private port authenticated against the current offscreen document
// keeps the stream descriptors out of extension storage and page messages.
async function contact(message: VideoCommand): Promise<VideoReply> {
  if (!remote)
    await (waking ??= (async () => {
      await chrome.runtime
        .sendMessage({ cmd: videoConnection })
        .catch(() => {});
      for (let i = 0; i < 60 && !remote; i++) await sleep(25);
    })().finally(() => {
      waking = undefined;
    }));
  if (!remote) throw Error(videoOfflineError);
  const id = crypto.randomUUID();
  return new Promise<VideoReply>((resolve, reject) => {
    const expired = setTimeout(
      () => pending.get(id)?.({ error: videoOfflineError }),
      3500,
    );
    pending.set(id, (reply) => {
      clearTimeout(expired);
      pending.delete(id);
      if (reply?.error) reject(Error(reply.error));
      else resolve(reply);
    });
    try {
      remote!.postMessage({ id, message });
    } catch {
      pending.get(id)?.({ error: videoOfflineError });
    }
  });
}
async function activeDocument() {
  const [active] = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [pageUrl],
  });
  return active;
}
export async function requestStream(
  s: Sender,
  request: {
    cmd: string;
    src: string;
    id: string;
    title: string;
    height?: number;
    playing?: number;
  },
) {
  if (
    !s.tab?.id ||
    !s.documentId ||
    !s.tab.url ||
    s.frameId !== 0 ||
    !belongsHere(s.tab) ||
    s.origin !== new URL(s.tab.url).origin ||
    youtubeItem(new URL(s.tab.url)) !== request.id ||
    typeof request.src !== "string" ||
    !request.src.startsWith("blob:" + s.origin + "/") ||
    request.src.length > 256 ||
    typeof request.title !== "string" ||
    request.title.length > 512
  )
    throw Error(changedStream);
  const [{ result }] = await chrome.scripting
    .executeScript({
      target: { tabId: s.tab.id, documentIds: [s.documentId] },
      world: "MAIN",
      func: inspectPlayer,
      args: [request.id, request.src],
      injectImmediately: true,
    })
    .catch(() => [{ result: "changed" as const }]);
  if (result === undefined) throw Error(unavailableStream);
  const mediaId =
    result && typeof result === "object"
      ? mediaHost(result.declared)?.searchParams.get("id")
      : null;
  // Ask only this content script for the matching entry. Signed media
  // addresses never travel in runtime broadcasts to other extension pages.
  const loaded = mediaId
    ? await chrome.tabs
        .sendMessage(
          s.tab.id,
          {
            cmd: "orla-video-resource",
            id: request.id,
            src: request.src,
            mediaId,
          },
          { documentId: s.documentId },
        )
        .catch(() => null)
    : null;
  const choices = streamChoices(result, request.id, request.title, loaded);
  if (!choices.length) return { legacy: true };
  if (request.cmd === "orla-video-options")
    return {
      options: choices.map((x) => ({
        height: x.height,
        bytes: estimatedBytes(x.picture, x.audio),
      })),
    };
  const stream = selectStream(choices, request.height, request.playing);
  const owner = s.documentId;
  return serialized(async () => {
    if (!(await activeDocument()))
      await chrome.offscreen.createDocument({
        url: videoDocument,
        reasons: [chrome.offscreen.Reason.BLOBS],
        justification:
          "Montar o arquivo de vídeo solicitado, mesmo depois de fechar a aba.",
      });
    const { job } = await contact({ op: "start", stream, owner });
    if (!job) throw Error(videoOfflineError);
    return { job };
  });
}

async function saveOutput(blob: string, title: string, format: string) {
  if (
    typeof blob !== "string" ||
    !blob.startsWith("blob:" + chrome.runtime.getURL("")) ||
    !/^[\da-f-]{36}$/.test(blob.slice(blob.lastIndexOf("/") + 1)) ||
    typeof title !== "string" ||
    !["mp4", "webm"].includes(format)
  )
    throw Error(videoOfflineError);
  const id = await downloadAssembled(blob, videoFilename(title, format));
  // Keep the Blob alive through a Save As prompt and the final disk write.
  while (true) {
    const [item] = await chrome.downloads.search({ id });
    if (item?.state === "complete") return { ok: true };
    if (!item || item.state === "interrupted")
      return { ok: false, canceled: item?.error === "USER_CANCELED" };
    await sleep(450);
  }
}
export function trackVideoQueue() {
  chrome.runtime.onConnect.addListener(link);
  chrome.runtime.onMessage.addListener((m, s, reply) => {
    if (s.id !== chrome.runtime.id || (s.tab && !belongsHere(s.tab))) return;
    let task: Promise<unknown>;
    if (
      (m?.cmd === "orla-video-write" || m?.cmd === "orla-video-release-doc") &&
      s.url === pageUrl &&
      !s.tab
    ) {
      task = (async () => {
        const doc = await activeDocument();
        if (!doc || (s.documentId && doc.documentId !== s.documentId))
          throw Error(videoOfflineError);
        if (m.cmd === "orla-video-write")
          return saveOutput(m.blob, m.title, m.format);
        return serialized(async () => {
          if (
            (await activeDocument())?.documentId === doc.documentId &&
            (await contact({ op: "idle" })).idle
          )
            await chrome.offscreen.closeDocument();
          return { ok: true };
        });
      })();
    } else if (m?.cmd === "orla-video-jobs") {
      task = (async () => {
        const ui = await trustedUI(s);
        if (
          !ui &&
          (!s.tab?.id ||
            !s.documentId ||
            s.frameId !== 0 ||
            !s.tab.url ||
            s.origin !== new URL(s.tab.url).origin ||
            !youtubeItem(new URL(s.tab.url)))
        )
          throw Error(videoOfflineError);
        if (!(await activeDocument())) return { jobs: [] };
        if (ui && m.op === "list") return contact({ op: "list" });
        if (
          !["get", "cancel"].includes(m.op) ||
          typeof m.key !== "string" ||
          !/^[a-f0-9-]{36}$/.test(m.key)
        )
          throw Error(videoOfflineError);
        return contact({
          op: m.op,
          key: m.key,
          owner: ui ? undefined : s.documentId,
        });
      })();
    } else return;
    task.then(reply, () => reply({ error: videoOfflineError }));
    return true;
  });
}
