import { localLink, noVideoFile, restrictedVideo } from "./video-file";
import { liveStream } from "./video-provider";

// Static, clear ISO-BMFF only. XML is parsed as data. No external entities,
// XLink, license requests, script evaluation or remote manifest expansion.
function children(node: Element, name: string) {
  return Array.from(node.children).filter((e) => e.localName === name);
}
function only(node: Element, name: string) {
  const nodes = children(node, name);
  if (nodes.length > 1) throw Error(noVideoFile);
  return nodes.at(0);
}
function integer(value: string | null, fallback?: number) {
  if (value === null && fallback !== undefined) return fallback;
  if (
    !value ||
    !/^\d{1,16}$/.test(value) ||
    !Number.isSafeInteger(Number(value))
  )
    throw Error(noVideoFile);
  return Number(value);
}
function seconds(value: string | null) {
  const t = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(value ?? "");
  if (!t) throw Error(noVideoFile);
  return Number(t[1] || 0) * 3600 + Number(t[2] || 0) * 60 + Number(t[3] || 0);
}

export function dashPath(
  pattern: string,
  id: string,
  rate: number,
  index: number,
  time: number,
) {
  if (!pattern || pattern.length > 4096 || !/^[a-zA-Z0-9_.-]{1,100}$/.test(id))
    throw Error(noVideoFile);
  const values: Record<string, string | number> = {
    RepresentationID: id,
    Bandwidth: rate,
    Number: index,
    Time: time,
  };
  // Reject unknown tokens instead of requesting a malformed filename.
  const result = pattern.replace(
    /\$(RepresentationID|Bandwidth|Number|Time)(?:%0(\d{1,2})d)?\$/g,
    (_, key: string, width?: string) => {
      if (Number(width) > 16) throw Error(noVideoFile);
      return String(values[key]).padStart(Number(width) || 0, "0");
    },
  );
  if (result.includes("$")) throw Error(noVideoFile);
  return result;
}
type Entry = { nodes: Element[]; id: string; height: number; rate: number };

function sequence(rep: Entry, base: URL, duration: number) {
  const attributes = new Map<string, string>();
  let timeline: Element | undefined;
  for (const node of rep.nodes) {
    const child = only(node, "BaseURL");
    if (child) base = new URL(localLink(child.textContent.trim(), base));
    const template = only(node, "SegmentTemplate");
    if (!template) continue;
    for (const a of template.attributes) attributes.set(a.name, a.value);
    timeline = only(template, "SegmentTimeline") ?? timeline;
  }
  const parts: { url: string }[] = [];
  const attr = (key: string) => attributes.get(key) ?? null;
  const scale = integer(attr("timescale"), 1);
  const init = attr("initialization");
  const media = attr("media");
  if (!attributes.size && /\.(?:mp4|m4a)$/i.test(base.pathname)) {
    return { format: "mp4" as const, parts: [{ url: base.href }] };
  }
  if (
    !init ||
    !media ||
    !scale ||
    integer(attr("presentationTimeOffset"), 0) !== 0
  )
    throw Error(noVideoFile);
  let index = integer(attr("startNumber"), 1),
    time = 0,
    chars = 0;
  function add(pattern: string) {
    const address = localLink(
      dashPath(pattern, rep.id, rep.rate, index, time),
      base,
    );
    chars += address.length;
    if (parts.length >= 8192 || chars > 8 * 1024 * 1024)
      throw Error(noVideoFile);
    parts.push({ url: address });
  }
  add(init);
  function group(count: number, ticks: number) {
    if (
      !ticks ||
      count < 1 ||
      count + parts.length > 8192 ||
      !Number.isSafeInteger(count) ||
      !Number.isSafeInteger(index + count) ||
      !Number.isSafeInteger(time + ticks * count)
    )
      throw Error(noVideoFile);
    for (let n = 0; n < count; n++) {
      add(media!);
      index++;
      time += ticks;
    }
  }
  if (timeline) {
    for (const s of children(timeline, "S")) {
      if (integer(s.getAttribute("t"), time) !== time) throw Error(noVideoFile);
      group(integer(s.getAttribute("r"), 0) + 1, integer(s.getAttribute("d")));
    }
  } else {
    const ticks = integer(attr("duration"));
    group(Math.ceil((duration * scale) / ticks), ticks);
  }
  if (parts.length < 2 || time / scale < duration - 0.35)
    throw Error(noVideoFile);
  return { format: "mp4" as const, parts };
}

export function dashList(text: string, base: URL, height?: number) {
  if (
    text.length > 1024 ** 2 ||
    /<!DOCTYPE|<!ENTITY|<\?xml-stylesheet|xlink:href/i.test(text)
  )
    throw Error(noVideoFile);
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const root = doc.documentElement;
  if (
    root.localName !== "MPD" ||
    doc.getElementsByTagNameNS("*", "parsererror").length
  )
    throw Error(noVideoFile);
  if (doc.getElementsByTagNameNS("*", "ContentProtection").length)
    throw Error(restrictedVideo);
  if ((root.getAttribute("type") ?? "static") !== "static")
    throw Error(liveStream);
  if (
    ["SegmentBase", "SegmentList"].some(
      (n) => doc.getElementsByTagNameNS("*", n).length,
    )
  )
    throw Error(noVideoFile);
  const period = only(root, "Period");
  if (
    !period ||
    (period.hasAttribute("start") &&
      seconds(period.getAttribute("start")) !== 0)
  )
    throw Error(noVideoFile);
  const duration = seconds(
    period.getAttribute("duration") ??
      root.getAttribute("mediaPresentationDuration"),
  );
  if (!Number.isFinite(duration) || duration <= 0 || duration > 86400)
    throw Error(noVideoFile);
  const images: Entry[] = [],
    sounds: Entry[] = [];
  for (const track of children(period, "AdaptationSet")) {
    for (const file of children(track, "Representation")) {
      const attr = (k: string) => file.getAttribute(k) ?? track.getAttribute(k);
      const mime = attr("mimeType");
      if (mime !== "video/mp4" && mime !== "audio/mp4") continue;
      (mime === "video/mp4" ? images : sounds).push({
        nodes: [root, period, track, file],
        id: file.getAttribute("id") ?? "0",
        rate: integer(attr("bandwidth"), 0),
        height: integer(attr("height"), 0),
      });
    }
  }
  images.sort((a, b) => b.height - a.height || b.rate - a.rate);
  sounds.sort((a, b) => b.rate - a.rate);
  const image = images.find(
    (entry) => height === undefined || entry.height === height,
  );
  if (!image || !sounds.length) throw Error(noVideoFile);
  return {
    heights: [...new Set(images.map((i) => i.height).filter(Boolean))],
    video: sequence(image, base, duration),
    audio: sequence(sounds[0], base, duration),
    duration,
  };
}
