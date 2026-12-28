import type { Chapter } from "./player-api";

export function timeCode(raw: string) {
  const parts = raw.trim().match(/^(?:(\d{1,3}):)?(\d{1,3}):([0-5]\d)$/);
  if (!parts) return;
  const mins = Number(parts[2]);
  if (parts[1] && mins >= 60) return;
  return Number(parts[1] || 0) * 3600 + mins * 60 + Number(parts[3]);
}
export function chapterList(items: Chapter[], length: number) {
  const seen = new Set<number>();
  return items
    .filter((it) => {
      if (
        !Number.isFinite(it.at) ||
        it.at < 0 ||
        (length > 0 && it.at >= length) ||
        !it.label.trim() ||
        seen.has(it.at)
      )
        return false;
      seen.add(it.at);
      return true;
    })
    .sort((a, b) => a.at - b.at)
    .slice(0, 120)
    .map(({ at, label }) => ({
      at,
      label: label
        .replace(/[\u0000-\u001f\u007f]+/g, " ")
        .trim()
        .slice(0, 120),
    }));
}
export function chaptersFor(video: HTMLVideoElement) {
  let activated: TextTrack | undefined;
  function release() {
    if (activated?.mode === "hidden") activated.mode = "disabled";
    activated = undefined;
  }
  function read() {
    const items: Chapter[] = [];
    for (const track of Array.from(video.textTracks)) {
      if (track.kind !== "chapters") continue;
      if (track.mode === "disabled" && !activated) {
        track.mode = "hidden";
        activated = track;
      }
      for (const cue of Array.from(track.cues || []).slice(0, 120)) {
        if ("text" in cue && typeof cue.text === "string")
          items.push({ at: cue.startTime, label: cue.text });
      }
      if (items.length) break;
    }
    // Read only published markers for this exact video, on explicit opt-in.
    if (
      !items.length &&
      /(^|\.)youtube\.com$/i.test(location.hostname) &&
      location.pathname === "/watch"
    ) {
      const id = new URL(location.href).searchParams.get("v");
      const list = document.querySelectorAll(
        "#description a[href*='t='], ytd-watch-metadata #description-inline-expander a[href*='t=']",
      );
      for (const link of Array.from(list).slice(0, 160)) {
        if (!(link instanceof HTMLAnchorElement)) continue;
        const u = new URL(link.href, location.href);
        if (
          !id ||
          u.origin !== location.origin ||
          u.searchParams.get("v") !== id
        )
          continue;
        const at = timeCode(link.textContent || "");
        if (at === undefined) continue;
        const label = link.nextSibling?.textContent
          ?.trim()
          .split(/[\r\n]/)[0]
          ?.replace(/^[\s–—\-:|]+/, "");
        if (label) items.push({ at, label });
      }
    }
    return chapterList(items, video.duration);
  }
  return { read, release };
}
