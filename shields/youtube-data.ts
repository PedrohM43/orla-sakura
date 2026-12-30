// Only remove separate ad schedules. Never change playback eligibility,
// media, stream URLs, heartbeat parameters or any other player state.
const schedules = ["adPlacements", "adSlots", "playerAds"];

function field(value: unknown, key: string): unknown {
  if (!value || typeof value !== "object") return;
  return Object.getOwnPropertyDescriptor(value, key)?.value;
}

function playable(value: unknown) {
  const id = field(field(value, "videoDetails"), "videoId");
  const streams = field(value, "streamingData");
  if (
    field(field(value, "playabilityStatus"), "status") !== "OK" ||
    typeof id !== "string" ||
    !/^[\w-]{11}$/.test(id) ||
    !streams ||
    typeof streams !== "object" ||
    Array.isArray(streams) ||
    field(streams, "licenseInfos") ||
    field(streams, "drmParams")
  )
    return false;

  let media = [
    "serverAbrStreamingUrl",
    "hlsManifestUrl",
    "dashManifestUrl",
  ].some((key) => typeof field(streams, key) === "string");
  for (const group of ["formats", "adaptiveFormats"]) {
    const formats = field(streams, group);
    if (formats === undefined) continue;
    if (!Array.isArray(formats) || formats.length > 512) return false;
    for (let i = 0; i < formats.length; i++) {
      const format = field(formats, String(i));
      if (!format || typeof format !== "object") return false;
      if (field(format, "drmFamilies") || field(format, "drmTrackType"))
        return false;
      media = true;
    }
  }
  return media;
}

export function filterPlayer(value: unknown): boolean {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return false;
    const remove: string[] = [];
    for (const key of schedules) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d) continue;
      if (!d.configurable || !Array.isArray(d.value)) return false;
      remove.push(key);
    }
    if (!remove.length || !playable(value)) return false;
    for (const key of remove) Reflect.deleteProperty(value, key);
    return true;
  } catch {
    // Unknown object shape or a page-defined descriptor. Leave playback alone.
    return false;
  }
}

export function filterReply(value: unknown): boolean {
  if (!Array.isArray(value)) return filterPlayer(value);
  // get_watch multiplexes a player response and watch-next recommendations.
  // Look only in direct playerResponse fields, never in recommendations.
  if (value.length > 16) return false;
  let changed = false;
  for (const part of value) {
    if (filterPlayer(field(part, "playerResponse"))) changed = true;
  }
  return changed;
}

export function filterPlayerText(text: string): string {
  if (
    text.length > 4 * 1024 * 1024 ||
    !/"(?:adPlacements|adSlots|playerAds)"\s*:/.test(text)
  )
    return text;
  try {
    const prefix = /^\)\]\}'\r?\n/.exec(text)?.[0] ?? "";
    const data: unknown = JSON.parse(text.slice(prefix.length));
    if (filterReply(data)) return prefix + JSON.stringify(data);
  } catch {
    // Preserve the exact original body if it is not a normal player response.
  }
  return text;
}
