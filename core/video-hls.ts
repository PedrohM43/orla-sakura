import {
  isDASH,
  localLink,
  mimeType,
  noVideoFile,
  restrictedVideo,
} from "./video-file";
import { dashList } from "./video-dash";
import { saveLimit } from "./video-site";

// RFC 8216, finite clear presentations only. Keep every child within the
// declared origin. No interception, credential forwarding or key requests.
type Part = { url: string; range?: { start: number; end: number } };
type TrackList = { parts: Part[]; format: "ts" | "mp4" };
type Playlist = { variant: string; audio?: string } | TrackList;
const tooLarge = "O vídeo em partes é grande demais para preparar nesta aba.";
const live =
  "A transmissão ainda está ao vivo. Tente baixar quando o site publicar o vídeo completo.";
const separated =
  "Esta combinação de faixas não está disponível. Escolha outra qualidade.";
const badPart =
  "O site não entregou todas as partes do vídeo. Nenhum arquivo foi salvo.";
const mib = 1024 * 1024;
const maxSize = 2048 * mib;
const maxPart = 64 * mib;

export function isHLS(url: URL, type?: string) {
  return /\.m3u8?$/i.test(url.pathname) || mimeType(type).endsWith("mpegurl");
}

function part(url: string, bytes?: string, previous?: Part): Part {
  if (!bytes) return { url };
  const match = /^(\d+)(?:@(\d+))?$/.exec(bytes);
  if (!match) throw Error(noVideoFile);
  const size = Number(match[1]);
  const start =
    match[2] !== undefined
      ? Number(match[2])
      : previous?.url === url && previous.range
        ? previous.range.end + 1
        : NaN;
  const end = start + size - 1;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    !size ||
    size > maxPart
  )
    throw Error(noVideoFile);
  return { url, range: { start, end } };
}
function checkedLines(text: string) {
  if (text.length > mib) throw Error(tooLarge);
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines[0] !== "#EXTM3U") throw Error(noVideoFile);
  if (
    lines.some(
      (line) =>
        /^#EXT-X-(?:SESSION-)?KEY:/i.test(line) &&
        line !== "#EXT-X-KEY:METHOD=NONE",
    )
  )
    throw Error(restrictedVideo);
  if (
    lines.some((line) =>
      /^#EXT-X-(?:I-FRAMES-ONLY|GAP|DISCONTINUITY|SKIP|PART:|DEFINE:)/i.test(
        line,
      ),
    )
  )
    throw Error(noVideoFile);
  return lines;
}
function variants(lines: string[]) {
  const choices: {
    path: string;
    audio?: string;
    height: number;
    bandwidth: number;
  }[] = [];
  const groups = new Map<string, { uri?: string; preferred: boolean }>();
  for (const line of lines) {
    if (
      !line.startsWith("#EXT-X-MEDIA:") ||
      !/[,:]TYPE=AUDIO(?:,|$)/i.test(line)
    )
      continue;
    const key = line.match(/[,:]GROUP-ID="([^"]+)"/i)?.[1];
    if (!key) continue;
    const preferred = /,DEFAULT=YES(?:,|$)/i.test(line);
    if (groups.has(key) && !preferred) continue;
    const uri = line.match(/[,:]URI="([^"]+)"/i)?.[1];
    if (line.includes("URI=") && !uri) throw Error(noVideoFile);
    groups.set(key, { uri, preferred });
  }
  for (let i = 0; i < lines.length; i++) {
    const info = lines[i];
    if (!info.startsWith("#EXT-X-STREAM-INF:")) continue;
    const path = lines[i + 1];
    if (!path || path.startsWith("#") || /[,:]VIDEO=/i.test(info)) continue;
    const codecs = info.match(/CODECS="([^"]+)"/i)?.[1];
    if (
      codecs &&
      !/(?:avc[13]|hvc1|hev1|vp0?[89]|av01|mp4v|theora)/i.test(codecs)
    )
      continue;
    const bandwidth = Number(info.match(/[:,]BANDWIDTH=(\d+)/i)?.[1] ?? 0);
    const height = Number(
      info.match(/[,:]RESOLUTION=\d+x(\d{1,5})(?:,|$)/i)?.[1] ?? 0,
    );
    const audio = info.match(/[,:]AUDIO="([^"]+)"/i)?.[1];
    if (/[,:]AUDIO=/i.test(info) && (!audio || !groups.has(audio))) continue;
    choices.push({
      path,
      bandwidth,
      height,
      audio: audio ? groups.get(audio)?.uri : undefined,
    });
  }
  return choices.sort(
    (a, b) => b.height - a.height || b.bandwidth - a.bandwidth,
  );
}
export function playlist(text: string, base: URL, height?: number): Playlist {
  const lines = checkedLines(text);
  if (lines.some((line) => line.startsWith("#EXT-X-STREAM-INF:"))) {
    const best = variants(lines).find(
      (v) => height === undefined || height === v.height,
    );
    if (!best) throw Error(separated);
    const variant = localLink(best.path, base);
    return best.audio
      ? { variant, audio: localLink(best.audio, base) }
      : { variant };
  }
  if (!lines.includes("#EXT-X-ENDLIST")) throw Error(live);
  const parts: Part[] = [];
  let bytes: string | undefined;
  let mapped = false,
    waiting = false;
  for (const line of lines) {
    if (line.startsWith("#EXT-X-MAP:")) {
      const init = line.match(/[:,]URI="([^"]+)"/)?.[1];
      if (!init || parts.length || waiting) throw Error(noVideoFile);
      mapped = true;
      parts.push(
        part(localLink(init, base), line.match(/,BYTERANGE="([^"]+)"/)?.[1]),
      );
    } else if (line.startsWith("#EXTINF:")) {
      const seconds = Number(line.slice(8).split(",")[0]);
      if (waiting || !Number.isFinite(seconds) || seconds <= 0)
        throw Error(badPart);
      waiting = true;
    } else if (line.startsWith("#EXT-X-BYTERANGE:")) {
      if (!waiting || bytes !== undefined) throw Error(noVideoFile);
      bytes = line.slice(line.indexOf(":") + 1);
      if (!bytes) throw Error(noVideoFile);
    } else if (!line.startsWith("#")) {
      if (!waiting) throw Error(noVideoFile);
      parts.push(part(localLink(line, base), bytes, parts.at(-1)));
      if (parts.length > 8192) throw Error(tooLarge);
      bytes = undefined;
      waiting = false;
    }
  }
  if (waiting || parts.length <= Number(mapped)) throw Error(badPart);
  return { parts, format: mapped ? "mp4" : "ts" };
}

async function read({ url, range }: Part, limit: number, signal: AbortSignal) {
  const abort = AbortSignal.any([signal, AbortSignal.timeout(45000)]);
  const response = await fetch(url, {
    headers: range
      ? { Range: "bytes=" + range.start + "-" + range.end }
      : undefined,
    signal: abort,
    redirect: "error",
    credentials: "same-origin",
    mode: "cors",
    referrerPolicy: "no-referrer",
  });
  if (
    response.status !== (range ? 206 : 200) ||
    !response.body ||
    (range &&
      !response.headers
        .get("Content-Range")
        ?.startsWith("bytes " + range.start + "-" + range.end + "/"))
  ) {
    await response.body?.cancel();
    throw Error(badPart);
  }
  const size = Number(response.headers.get("content-length"));
  if (size > limit) {
    await response.body.cancel();
    throw Error(tooLarge);
  }
  // Cap decoded bytes even if Content-Length is missing or misleading.
  let count = 0;
  const bounded = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        count += chunk.byteLength;
        if (count > limit) throw Error(tooLarge);
        controller.enqueue(chunk);
      },
    }),
  );
  const blob = await new Response(bounded).blob();
  if (!blob.size || (range && blob.size !== range.end - range.start + 1))
    throw Error(badPart);
  return blob;
}

async function validate(
  data: Blob,
  format: "mp4" | "ts",
  init: boolean,
  audio: boolean,
) {
  const header = await data.slice(0, init ? mib : 65536).arrayBuffer();
  if (format === "ts") {
    const bytes = new Uint8Array(header);
    if (data.size % 188 || bytes.length < 376) throw Error(badPart);
    for (let i = 0; i + 4 <= bytes.length; i += 188) {
      if (bytes[i] !== 0x47) throw Error(badPart);
      if (bytes[i + 3] & 0xc0) throw Error(restrictedVideo);
    }
    return;
  }
  const tags = new TextDecoder("latin1").decode(header);
  if (init) {
    if (
      tags.slice(4, 8) !== "ftyp" ||
      !tags.includes("moov") ||
      !tags.includes(audio ? "soun" : "vide")
    )
      throw Error(badPart);
    if (/(?:pssh|sinf|encv|enca|tenc)/.test(tags)) throw Error(restrictedVideo);
  } else if (!tags.includes("moof") || !tags.includes("mdat"))
    throw Error(badPart);
}

const manifest = async (url: URL, signal: AbortSignal) =>
  (await read({ url: url.href }, mib, signal)).text();
export async function manifestHeights(
  url: URL,
  type: string,
  signal: AbortSignal,
) {
  const text = await manifest(url, signal);
  if (isDASH(url, type)) return dashList(text, url).heights;
  return [
    ...new Set(
      variants(checkedLines(text))
        .filter((x) => {
          if (!x.height) return false;
          try {
            localLink(x.path, url);
            if (x.audio) localLink(x.audio, url);
            return true;
          } catch {
            return false;
          }
        })
        .map((x) => x.height),
    ),
  ];
}
type Lists = { video: TrackList; audio?: TrackList; duration?: number };
async function hlsLists(
  text: string,
  url: URL,
  signal: AbortSignal,
  height?: number,
): Promise<Lists> {
  const list = playlist(text, url, height);
  if (!("variant" in list)) return { video: list };
  async function child(path: string) {
    const u = new URL(path);
    const data = await manifest(u, signal);
    const parsed = playlist(data, u);
    if ("variant" in parsed) throw Error(noVideoFile);
    const duration = checkedLines(data)
      .filter((x) => x.startsWith("#EXTINF:"))
      .reduce((sum, line) => sum + Number(line.slice(8).split(",", 1)[0]), 0);
    return { parsed, duration };
  }
  const { parsed: video, duration } = await child(list.variant);
  if (!list.audio) return { video };
  const { parsed: audio, duration: soundDuration } = await child(list.audio);
  if (
    video.format !== "mp4" ||
    audio.format !== "mp4" ||
    !Number.isFinite(duration) ||
    Math.abs(duration - soundDuration) > 0.5
  )
    throw Error(separated);
  return { video, audio, duration };
}
export async function preparePlaylist(
  url: URL,
  type: string,
  signal: AbortSignal,
  report: (done: number, total: number, label?: string) => void,
  height?: number,
) {
  const text = await manifest(url, signal);
  const { video, audio, duration }: Lists = isDASH(url, type)
    ? dashList(text, url, height)
    : await hlsLists(text, url, signal, height);
  const count = video.parts.length + (audio?.parts.length || 0);
  if (count > 8192) throw Error(tooLarge);
  const limit = audio ? saveLimit : maxSize;
  let total = 0,
    done = 0;
  const group = new AbortController();
  const stop = AbortSignal.any([signal, group.signal]);
  const load = async ({ parts, format }: TrackList, sound: boolean) => {
    const files: Blob[] = [];
    for (let i = 0; i < parts.length; i += 3) {
      stop.throwIfAborted();
      report(done, count, "Baixando partes do vídeo");
      // A small fetch window overlaps latency and preserves manifest order.
      const batch = await Promise.all(
        parts.slice(i, i + 3).map(async (item, j) => {
          const init = format === "mp4" && i + j === 0;
          const remaining = limit - total;
          if (remaining <= 0) throw Error(tooLarge);
          const data = await read(
            item,
            Math.min(init && parts.length > 1 ? mib : maxPart, remaining),
            stop,
          );
          if ((total += data.size) > limit) throw Error(tooLarge);
          await validate(data, format, init, sound);
          stop.throwIfAborted();
          report(++done, count, "Baixando partes do vídeo");
          return data;
        }),
      );
      files.push(...batch);
    }
    return new Blob(files, {
      type: sound ? "audio/mp4" : format === "mp4" ? "video/mp4" : "video/mp2t",
    });
  };
  try {
    const blob = await load(video, false);
    const voice = audio ? await load(audio, true) : undefined;
    signal.throwIfAborted();
    return { blob, format: video.format, voice, duration };
  } finally {
    group.abort();
  }
}
