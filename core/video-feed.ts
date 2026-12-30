import {
  clearInit,
  feedEvent,
  mediaInit,
  partLimit,
  partType,
  watchVideo,
  youtubeItem,
  youtubePage,
} from "./video-site";

// This small adapter runs in the site's JS world. Each hook is attached to
// a MediaSource created in this document. It has no extension APIs, no
// network interception, no storage and no ability to initiate downloads.
function observeMedia() {
  if (
    window !== top ||
    typeof MediaSource === "undefined" ||
    !youtubePage(new URL(location.href))
  )
    return;
  const create = URL.createObjectURL;
  if (Object.hasOwn(create, "__orlaMedia")) return;
  function bind(source: MediaSource, src: string) {
    let stopped = false;
    let video: HTMLVideoElement | undefined;
    let item: string | undefined;
    const add = source.addSourceBuffer;
    const disable = () => {
      stopped = true;
      video = undefined;
    };
    source.addEventListener("sourceclose", disable, { once: true });
    function addTrack(this: MediaSource, type: string) {
      const track = Reflect.apply(add, this, arguments) as SourceBuffer;
      try {
        const mime = type.split(";", 1)[0].trim().toLowerCase();
        if (this !== source || stopped || !partType.test(mime)) return track;
        let initial = true;
        const append = track.appendBuffer;
        function submit(data: BufferSource) {
          if (stopped) return;
          const id = youtubeItem(new URL(location.href));
          if (!id || (item && item !== id)) return disable();
          item = id;
          video ??= Array.from(document.querySelectorAll("video")).find(
            (v) => (v.currentSrc || v.src) === src && watchVideo(v),
          );
          if (
            !video?.isConnected ||
            !watchVideo(video) ||
            (video.currentSrc || video.src) !== src ||
            video.duration === Infinity ||
            !data.byteLength ||
            data.byteLength > partLimit
          )
            return disable();
          const bytes = ArrayBuffer.isView(data)
            ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
            : new Uint8Array(data);
          if ((initial || mediaInit(bytes)) && !clearInit(bytes, mime))
            return disable();
          initial = false;
          // The browser has accepted this exact compressed fragment for
          // playback. Send an immutable local view, never the player's URL.
          const part = new Blob([bytes as Uint8Array<ArrayBuffer>], {
            type: mime,
          });
          const accepted = !video.dispatchEvent(
            new CustomEvent(feedEvent, { detail: part, cancelable: true }),
          );
          if (!accepted) disable();
        }
        function appendPart(this: SourceBuffer, data: BufferSource) {
          const result = Reflect.apply(append, this, arguments);
          if (this === track && !stopped) {
            try {
              submit(data);
            } catch {
              disable();
            }
          }
          return result;
        }
        Object.defineProperty(track, "appendBuffer", {
          value: appendPart,
          writable: true,
          configurable: true,
        });
      } catch {
        disable();
      }
      return track;
    }
    Object.defineProperty(source, "addSourceBuffer", {
      value: addTrack,
      writable: true,
      configurable: true,
    });
  }
  function createObjectURL(this: typeof URL, object: Blob | MediaSource) {
    const url = Reflect.apply(create, this, arguments);
    try {
      if (object instanceof MediaSource) bind(object, url);
    } catch {}
    return url;
  }
  Object.defineProperty(createObjectURL, "__orlaMedia", { value: true });
  URL.createObjectURL = createObjectURL;
}
observeMedia();
