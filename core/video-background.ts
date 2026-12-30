import { downloadFailed, restrictedVideo } from "./video-file";
import {
  estimatedBytes,
  liveStream,
  overQueueLimit,
  unavailableStream,
  type StreamJob,
} from "./video-provider";
import {
  videoConnection,
  videoOfflineError,
  type VideoCommand,
  type VideoJob,
  type VideoReply,
} from "./video-job-api";
import { receiveVideo } from "./video-transport";

type Entry = {
  owner: string;
  view: VideoJob;
  source?: StreamJob;
  controller: AbortController;
};
const jobs = new Map<string, Entry>();
const terminal = (j: VideoJob) =>
  ["done", "failed", "canceled"].includes(j.phase);
let idleTimer: ReturnType<typeof setTimeout>;
function cleanupLater() {
  clearTimeout(idleTimer);
  if (!jobs.size)
    idleTimer = setTimeout(() => {
      void chrome.runtime
        .sendMessage({ cmd: "orla-video-release-doc" })
        .catch(() => {});
    }, 1800);
}
function retire(entry: Entry) {
  entry.source = undefined;
  setTimeout(
    () => {
      jobs.delete(entry.view.key);
      cleanupLater();
    },
    entry.view.phase === "failed" ? 300000 : 5000,
  );
}
async function run(entry: Entry) {
  const { view, controller } = entry;
  view.phase = "loading";
  try {
    const { blob, format } = await receiveVideo(
      entry.source!,
      view,
      controller.signal,
    );
    controller.signal.throwIfAborted();
    view.phase = "saving";
    const url = URL.createObjectURL(blob);
    try {
      const result = await chrome.runtime.sendMessage({
        cmd: "orla-video-write",
        blob: url,
        format,
        title: view.title,
      });
      if (result?.canceled) {
        view.phase = "canceled";
        return;
      }
      if (!result?.ok) throw Error(downloadFailed);
      view.percent = 100;
      view.phase = "done";
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch (error) {
    if (controller.signal.aborted) view.phase = "canceled";
    else {
      view.phase = "failed";
      const message = error instanceof Error ? error.message : "";
      // Do not display network errors, media URLs or third-party messages.
      view.error = [
        overQueueLimit,
        liveStream,
        restrictedVideo,
        unavailableStream,
        downloadFailed,
      ].includes(message)
        ? message
        : videoOfflineError;
    }
  } finally {
    retire(entry);
    pump();
  }
}
function pump() {
  let active = 0,
    reserved = 0;
  for (const { view, source } of jobs.values())
    if (source && view.phase !== "waiting") {
      ++active;
      reserved += estimatedBytes(source.picture, source.audio);
    }
  for (const entry of jobs.values()) {
    const { view, source } = entry;
    if (view.phase !== "waiting" || !source) continue;
    const bytes = estimatedBytes(source.picture, source.audio);
    if (active >= 2 || (active && reserved + bytes > 512 * 1024 ** 2)) break;
    ++active;
    reserved += bytes;
    void run(entry);
  }
}
function command(m: VideoCommand): VideoReply {
  if (m.op === "idle") return { idle: jobs.size === 0 };
  if (m.op === "list")
    return {
      jobs: [...jobs.values()]
        .map((e) => e.view)
        .filter((v) => v.phase !== "done" && v.phase !== "canceled"),
    };
  if (m.op === "start") {
    const { stream, owner } = m;
    if (
      [...jobs.values()].some(
        (j) => j.source?.id === stream.id && j.source.height === stream.height,
      )
    )
      return { error: "Este vídeo já está na fila com essa qualidade." };
    if ([...jobs.values()].filter((j) => !terminal(j.view)).length >= 8)
      return { error: "Há oito vídeos na fila. Aguarde um deles terminar." };
    clearTimeout(idleTimer);
    const key = crypto.randomUUID();
    const view: VideoJob = {
      key,
      title: stream.title,
      height: stream.height,
      percent: 0,
      phase: "waiting",
      bytes: 0,
    };
    jobs.set(key, {
      owner,
      view,
      source: stream,
      controller: new AbortController(),
    });
    pump();
    return { job: view };
  }
  if (m.op === "get" || m.op === "cancel") {
    const entry = jobs.get(m.key);
    if (!entry || (m.owner && m.owner !== entry.owner)) return {};
    if (m.op === "cancel") {
      if (terminal(entry.view)) {
        jobs.delete(m.key);
        cleanupLater();
      } else if (entry.view.phase !== "saving") {
        entry.controller.abort();
        if (entry.view.phase === "waiting") {
          entry.view.phase = "canceled";
          retire(entry);
          pump();
        }
      }
    }
    return { job: entry.view };
  }
  return { error: videoOfflineError };
}
let connection: chrome.runtime.Port | undefined;
function connect() {
  // Other Orla surfaces may still exist when the worker goes to sleep.
  // Only the worker can request a new link to this private document.
  connection?.disconnect();
  const port = chrome.runtime.connect({ name: videoConnection });
  connection = port;
  port.onDisconnect.addListener(() => {
    if (connection === port) connection = undefined;
  });
  port.onMessage.addListener(({ id, message }) => {
    try {
      port.postMessage({ id, reply: command(message) });
    } catch {
      port.postMessage({ id, reply: { error: videoOfflineError } });
    }
  });
}
chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (s.id !== chrome.runtime.id || s.tab || m?.cmd !== videoConnection) return;
  connect();
  reply({ ok: true });
});
cleanupLater();
