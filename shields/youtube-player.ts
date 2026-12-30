import { youtubePage } from "../core/video-site";
import { filterPlayer, filterPlayerText, filterReply } from "./youtube-data";
import { playerStream } from "./youtube-stream";

// This script runs in the page at document_start. No extension privileges,
// messages, identifiers, storage or outgoing requests are needed.
function initialPlayer() {
  const key = "ytInitialPlayerResponse";
  const original = Object.getOwnPropertyDescriptor(window, key);
  if (original && (!original.configurable || !original.writable)) return;
  let current: unknown = original?.value;
  filterPlayer(current);
  // The first inline script can both assign and consume the player response
  // before DOMContentLoaded. Keep its object identity and synchronous order.
  Object.defineProperty(window, key, {
    configurable: true,
    enumerable: original?.enumerable ?? true,
    get: () => current,
    set(value: unknown) {
      current = value;
      filterPlayer(value);
    },
  });
}

function playerURL(raw: string) {
  if (!raw.includes("/youtubei/v1/")) return false;
  try {
    const url = new URL(raw, document.baseURI);
    return (
      url.origin === location.origin &&
      (url.pathname === "/youtubei/v1/player" ||
        url.pathname === "/youtubei/v1/get_watch")
    );
  } catch {
    return false;
  }
}

// Reading the body property alone must not consume the stream. Only set up
// a transform when the player actually acquires its default stream reader.
function watchBody(response: Response) {
  const stream = response.body;
  if (!stream || stream.locked || Object.hasOwn(stream, "getReader")) return;
  const native = stream.getReader;
  Object.defineProperty(stream, "getReader", {
    configurable: true,
    writable: true,
    value(
      this: ReadableStream<Uint8Array>,
      options?: ReadableStreamGetReaderOptions,
    ) {
      if (this !== stream || this.locked || options?.mode !== undefined)
        return Reflect.apply(native, this, arguments);
      return this.pipeThrough(playerStream()).getReader();
    },
  });
}

// Subsequent videos can start in the same tab without a new document.
// Limit the change to readers on this one response. Do not consume its
// body early, replace the Response, or change any browser prototypes.
function playerReaders(response: Response) {
  try {
    if (
      response.status !== 200 ||
      response.redirected ||
      !playerURL(response.url) ||
      !/^application\/json(?:;|$)/i.test(
        response.headers.get("content-type") ?? "",
      )
    )
      return response;
    watchBody(response);
    const { json, text, clone } = response;
    Object.defineProperties(response, {
      json: {
        configurable: true,
        writable: true,
        value(this: Response) {
          const result = Reflect.apply(json, this, arguments);
          return this !== response
            ? result
            : result.then((value: unknown) => {
                filterReply(value);
                return value;
              });
        },
      },
      text: {
        configurable: true,
        writable: true,
        value(this: Response) {
          const result = Reflect.apply(text, this, arguments);
          return this !== response ? result : result.then(filterPlayerText);
        },
      },
      clone: {
        configurable: true,
        writable: true,
        value(this: Response): Response {
          const result = Reflect.apply(clone, this, arguments);
          // A native clone tees the stream, replacing both branches.
          if (this === response) watchBody(response);
          return this !== response ? result : playerReaders(result);
        },
      },
    });
  } catch {
    // Some site integrations return an immutable response.
  }
  return response;
}

function nextPlayers() {
  const fetch = window.fetch;
  window.fetch = function (input) {
    const reply = Reflect.apply(fetch, this, arguments);
    try {
      const raw =
        typeof input === "string"
          ? input
          : input instanceof Request
            ? input.url
            : input instanceof URL
              ? input.href
              : "";
      if (playerURL(raw)) return reply.then(playerReaders);
    } catch {
      // Keep native success and failure behavior for unfamiliar inputs.
    }
    return reply;
  };
}

if (
  window === window.top &&
  youtubePage(new URL(location.href)) &&
  !/^\/(?:embed|tv|account|signin)(?:[/?_]|$)/.test(location.pathname)
) {
  initialPlayer();
  nextPlayers();
}
