import { SabrStream } from "googlevideo/sabr-stream";
import { buildSabrFormat, Logger } from "googlevideo/utils";
import { mediaFormat, mimeType, restrictedVideo } from "./video-file";
import { joinTracks } from "./video-mux";
import {
  estimatedBytes,
  liveStream,
  mediaHost,
  overQueueLimit,
  queueLimit,
  unavailableStream,
  type StreamJob,
} from "./video-provider";
import type { VideoJob } from "./video-job-api";

Logger.getInstance().setLogLevels();

// The browser is the only HTTP client. It can only contact an HTTPS media
// endpoint for the selected item, with no cookies, referrer or redirects.
export async function receiveVideo(
  item: StreamJob,
  progress: VideoJob,
  signal: AbortSignal,
) {
  const source = mediaHost(item.url);
  if (!source) throw Error(unavailableStream);
  const limit = estimatedBytes(item.picture, item.audio);
  if (limit > queueLimit) throw Error(overQueueLimit);
  const picture = buildSabrFormat(item.picture),
    audio = buildSabrFormat(item.audio);
  const cancel = new AbortController();
  const stop = AbortSignal.any([signal, cancel.signal]);
  const fail = (reason: string) => cancel.abort(Error(reason));
  let requests = 0;
  const task = new SabrStream({
    videoId: item.id,
    formats: [picture, audio],
    serverAbrStreamingUrl: source.href,
    videoPlaybackUstreamerConfig: item.config,
    clientInfo: { clientName: 1, clientVersion: item.version },
    fetchFunction: async (input, init) => {
      stop.throwIfAborted();
      const url = mediaHost(String(input));
      if (
        !url ||
        url.searchParams.get("id") !== source.searchParams.get("id") ||
        init?.method !== "POST" ||
        ++requests > 8192
      )
        throw Error(unavailableStream);
      const result = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-protobuf",
          Accept: "application/vnd.yt-ump",
        },
        body: init.body,
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        signal: AbortSignal.any([
          stop,
          ...(init.signal ? [init.signal] : []),
          AbortSignal.timeout(60000),
        ]),
      });
      if (
        result.status !== 200 ||
        result.headers.get("content-type") !== "application/vnd.yt-ump"
      ) {
        await result.body?.cancel().catch(() => {});
        throw Error(unavailableStream);
      }
      return result;
    },
  });
  task.on("liveMetadataUpdate", () => fail(liveStream));
  task.on("streamProtectionStatusUpdate", (status) => {
    if (status.status === 3) fail(unavailableStream);
  });
  task.on("error", () => fail(unavailableStream));
  const abort = () => {
    void task.abort().catch(() => {});
  };
  stop.addEventListener("abort", abort, { once: true });
  // Convert bounded batches into immutable Blobs instead of retaining a
  // typed-array copy of the entire video on the JavaScript heap.
  async function read(stream: ReadableStream<ArrayBufferView>, type: string) {
    const reader = stream.getReader();
    const fragments: Blob[] = [];
    let chunks: BlobPart[] = [];
    let size = 0;
    try {
      for (;;) {
        stop.throwIfAborted();
        const { value, done } = await reader.read();
        if (done) break;
        if (!value.byteLength) continue;
        progress.bytes += value.byteLength;
        if (progress.bytes > queueLimit || fragments.length > 1024)
          throw Error(overQueueLimit);
        chunks.push(value as ArrayBufferView<ArrayBuffer>);
        size += value.byteLength;
        if (size >= 4 * 1024 ** 2 || chunks.length >= 512) {
          fragments.push(new Blob(chunks));
          chunks = [];
          size = 0;
        }
        progress.percent = Math.min(
          94,
          Math.floor((94 * progress.bytes) / limit),
        );
      }
      stop.throwIfAborted();
      return new Blob([...fragments, ...chunks], { type });
    } finally {
      reader.releaseLock();
    }
  }
  let tracks: Blob[];
  try {
    stop.throwIfAborted();
    const { videoStream, audioStream } = task.start({
      isPostLiveDvr: false,
      videoFormat: picture,
      audioFormat: audio,
      maxRetries: 0,
      stallDetectionMs: 45000,
    });
    tracks = await Promise.all([
      read(videoStream, mimeType(picture.mimeType)),
      read(audioStream, mimeType(audio.mimeType)),
    ]);
    stop.throwIfAborted();
  } catch (e) {
    stop.throwIfAborted();
    throw e;
  } finally {
    stop.removeEventListener("abort", abort);
    cancel.abort();
    await task.abort().catch(() => {});
  }
  signal.throwIfAborted();
  progress.phase = "joining";
  progress.percent = 95;
  const blob = await joinTracks(
    queueLimit,
    tracks[0],
    tracks[1],
    item.duration,
    signal,
    (t) => {
      progress.percent = Math.min(99, 95 + Math.floor((t * 4) / item.duration));
    },
  );
  const format = mediaFormat(blob.type);
  if (!format) throw Error(restrictedVideo);
  return { blob, format };
}
