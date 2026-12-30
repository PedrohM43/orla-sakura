import { filterPlayer } from "./youtube-data";

// get_watch is a streamed JSON array. Its first object is normally the
// player, followed later by recommendations. Release a complete first
// object immediately, without buffering the rest or splitting UTF-8 text.
// The player endpoint can also return just that single object.
const maxBytes = 2 * 1024 * 1024;
export function playerStream() {
  let pending: Uint8Array[] = [];
  let length = 0;
  let depth = 0;
  let start = -1;
  let quoted = false;
  let escaped = false;
  let done = false;
  type Output = TransformStreamDefaultController<Uint8Array>;
  function pass(out: Output) {
    for (const bytes of pending) out.enqueue(bytes);
    pending = [];
    done = true;
  }
  function emit(out: Output, end: number) {
    const all = new Uint8Array(length);
    let at = 0;
    for (const bytes of pending) {
      all.set(bytes, at);
      at += bytes.length;
    }
    try {
      const decode = new TextDecoder("utf-8", { fatal: true });
      const prefix = decode.decode(all.subarray(0, start));
      if (!/^\s*(?:\)\]\}'\r?\n)?\s*\[?\s*$/.test(prefix)) return pass(out);
      const text = decode.decode(all.subarray(start, end));
      const part = JSON.parse(text);
      if (!filterPlayer(prefix.includes("[") ? part?.playerResponse : part))
        return pass(out);
      const bytes = new TextEncoder().encode(JSON.stringify(part));
      if (start > 0) out.enqueue(all.subarray(0, start));
      out.enqueue(bytes);
      if (end < length) out.enqueue(all.subarray(end));
      pending = [];
      done = true;
    } catch {
      pass(out);
    }
  }
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(bytes, out) {
      if (done) return out.enqueue(bytes);
      if (length + bytes.length > maxBytes || pending.length >= 1024) {
        pass(out);
        return out.enqueue(bytes);
      }
      pending.push(bytes);
      const offset = length;
      length += bytes.length;
      for (let i = 0; i < bytes.length; i++) {
        const c = bytes[i];
        if (start < 0) {
          if (offset + i > 64) return pass(out);
          if (c !== 123) continue;
          start = offset + i;
        }
        if (quoted) {
          if (escaped) escaped = false;
          else if (c === 92) escaped = true;
          else if (c === 34) quoted = false;
        } else if (c === 34) quoted = true;
        else if (c === 123) depth++;
        else if (c === 125 && --depth === 0) return emit(out, offset + i + 1);
      }
    },
    flush(out) {
      if (!done) pass(out);
    },
  });
}
