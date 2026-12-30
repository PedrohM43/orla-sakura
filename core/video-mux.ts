import {
  BlobSource,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  MP4,
  Mp4OutputFormat,
  Output,
  StreamTarget,
  WEBM,
  WebMOutputFormat,
  type InputTrack,
  type StreamTargetChunk,
} from "mediabunny";
import {
  clearInit,
  saveLimit,
  missingPart as incomplete,
  type MediaScope,
  type VideoJoin,
} from "./video-site";
import { restrictedVideo } from "./video-file";

// Loaded only into the isolated extension world, after "Baixar vídeo".
// The ordinary playback buffers contain encoded samples. Copy the packets
// and timestamps locally without using a camera, a decoder or an encoder.
const incompatible = "Não foi possível juntar estas faixas de áudio e vídeo.";
const source = (blob: Blob) =>
  new Input({
    formats: [MP4, WEBM],
    source: new BlobSource(blob, { maxCacheSize: 4 * 1024 * 1024 }),
  });

function destination(signal: AbortSignal, limit: number) {
  // Muxers can go back to patch a header (e.g. MP4 mdat sizes). Keep
  // immutable slices, not a growing JS ArrayBuffer with two full copies.
  let file = new Blob();
  const target = new StreamTarget(
    new WritableStream<StreamTargetChunk>({
      write({ position, data }) {
        signal.throwIfAborted();
        const end = position + data.byteLength;
        if (
          !Number.isSafeInteger(end) ||
          position < 0 ||
          end > limit + 16 * 1024 * 1024 ||
          position - file.size > 1024 * 1024
        )
          throw Error(incompatible);
        const head =
          position > file.size
            ? new Blob([file, new Uint8Array(position - file.size)])
            : file.slice(0, position);
        file = new Blob([
          head,
          data as Uint8Array<ArrayBuffer>,
          file.slice(end),
        ]);
      },
    }),
    { chunked: true, chunkSize: 2 * 1024 * 1024 },
  );
  return { target, result: (mime: string) => file.slice(0, file.size, mime) };
}

async function copyPackets(
  track: InputTrack,
  add: (
    packet: import("mediabunny").EncodedPacket,
    first: boolean,
  ) => Promise<void>,
  duration: number,
  signal: AbortSignal,
  report?: (position: number) => void,
) {
  const sink = new EncodedPacketSink(track);
  let count = 0,
    end = 0,
    start = Infinity,
    lastYield = performance.now();
  for await (const packet of sink.packets()) {
    signal.throwIfAborted();
    const t = packet.timestamp,
      seconds = packet.duration;
    if (
      !Number.isFinite(t + seconds) ||
      seconds < 0 ||
      t < -0.5 ||
      t > duration + 0.5 ||
      t > end + 0.5 ||
      (!count && track.isVideoTrack() && packet.type !== "key") ||
      ++count > 2_000_000
    )
      throw Error(incomplete);
    start = Math.min(start, t);
    end = Math.max(end, t + seconds);
    await add(packet, count === 1);
    if (count % 50 === 0 && performance.now() - lastYield > 30) {
      report?.(Math.min(duration, end));
      await new Promise((resolve) => setTimeout(resolve, 0));
      lastYield = performance.now();
    }
  }
  if (
    !count ||
    start > 0.25 ||
    end < duration - Math.min(0.35, duration * 0.08) ||
    end > duration + 0.75
  )
    throw Error(incomplete);
}

// A bounded, extension-owned background job can use larger disk-backed
// Blobs. Content scripts always use the smaller foreground allowance.
export const joinTracks = async (
  limit: number,
  ...[picture, sound, duration, signal, progress]: Parameters<VideoJoin>
) => {
  signal.throwIfAborted();
  if (
    !Number.isFinite(duration) ||
    duration <= 0 ||
    picture.size + (sound?.size || 0) > limit
  )
    throw Error(incomplete);
  for (const part of sound ? [picture, sound] : [picture]) {
    if (
      !clearInit(
        new Uint8Array(await part.slice(0, 1048576).arrayBuffer()),
        part.type,
      )
    )
      throw Error(restrictedVideo);
  }
  const visual = source(picture),
    audio = sound ? source(sound) : visual;
  let output: Output | undefined;
  try {
    const video = await visual.getPrimaryVideoTrack(),
      voice = await audio.getPrimaryAudioTrack();
    if (!video || !voice) throw Error(incomplete);
    const v = await video.getCodec(),
      a = await voice.getCodec();
    const vc = await video.getDecoderConfig(),
      ac = await voice.getDecoderConfig();
    if (!v || !a || !vc || !ac) throw Error(incompatible);
    const mp4 = new Mp4OutputFormat({ fastStart: false });
    const format =
      mp4.getSupportedVideoCodecs().includes(v) &&
      mp4.getSupportedAudioCodecs().includes(a)
        ? mp4
        : new WebMOutputFormat();
    if (
      !format.getSupportedVideoCodecs().includes(v) ||
      !format.getSupportedAudioCodecs().includes(a)
    )
      throw Error(incompatible);
    const out = destination(signal, limit);
    output = new Output({ target: out.target, format });
    const vs = new EncodedVideoPacketSource(v),
      as = new EncodedAudioPacketSource(a);
    output.addVideoTrack(vs);
    output.addAudioTrack(as);
    await output.start();
    const internal = new AbortController();
    const stop = AbortSignal.any([signal, internal.signal]);
    try {
      await Promise.all([
        copyPackets(
          video,
          (p, first) => vs.add(p, first ? { decoderConfig: vc } : undefined),
          duration,
          stop,
          progress,
        ).finally(() => vs.close()),
        copyPackets(
          voice,
          (p, first) => as.add(p, first ? { decoderConfig: ac } : undefined),
          duration,
          stop,
        ).finally(() => as.close()),
      ]);
    } finally {
      internal.abort();
    }
    signal.throwIfAborted();
    await output.finalize();
    signal.throwIfAborted();
    const blob = out.result(format.mimeType);
    if (blob.size < 128) throw Error(incomplete);
    return blob;
  } catch (error) {
    if (output?.state === "started") await output.cancel().catch(() => {});
    signal.throwIfAborted();
    if (error instanceof Error && error.message === incomplete) throw error;
    throw Error(incompatible);
  } finally {
    visual.dispose();
    if (audio !== visual) audio.dispose();
  }
};
export const joinVideo: VideoJoin = (...args) => joinTracks(saveLimit, ...args);
(globalThis as MediaScope).__orlaJoinVideo = joinVideo;
