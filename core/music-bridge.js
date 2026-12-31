// Self-contained, shared by the extension's isolated world and the packaged
// WebView. Only media metadata, first-party player controls and the visible
// queue are read. Never return page HTML, account data or audio URLs.
export function musicBridge(provider, command, value) {
  const hosts = {
    spotify: ["open.spotify.com"],
    deezer: ["www.deezer.com", "deezer.com"],
    youtube: ["music.youtube.com"],
    apple: ["music.apple.com"],
    soundcloud: ["soundcloud.com"],
    amazon: ["music.amazon.com", "music.amazon.com.br"],
  };
  if (
    location.protocol !== "https:" ||
    location.port ||
    window !== top ||
    !Object.hasOwn(hosts, provider) ||
    !hosts[provider].includes(location.hostname)
  )
    return null;
  const spec = {
    spotify: {
      root: '[data-testid="now-playing-bar"],footer[aria-label]',
      title:
        '[data-testid="context-item-link"],[data-testid="now-playing-widget"] a[href^="/track/"]',
      artist:
        '[data-testid="context-item-info-artist"],[data-testid="now-playing-widget"] a[href^="/artist/"]',
      cover: '[data-testid="cover-art-image"]',
      toggle: '[data-testid="control-button-playpause"]',
      next: '[data-testid="control-button-skip-forward"]',
      previous: '[data-testid="control-button-skip-back"]',
      shuffle: '[data-testid="control-button-shuffle"]',
      repeat: '[data-testid="control-button-repeat"]',
      like: '[data-testid="add-button"],[data-testid="control-button-heart"]',
      time: '[data-testid="playback-position"]',
      length: '[data-testid="playback-duration"]',
      queue: '[data-testid="queue-panel"] [data-testid="tracklist-row"]',
    },
    deezer: {
      root: '.player-bottom,[data-testid="player"]',
      title: '[data-testid="item_title"],.track-title a',
      artist: 'a[href*="/artist/"]',
      toggle:
        '[data-testid="play_button_pause"],[data-testid="play_button_play"]',
      next: '[data-testid="next_track_button"]',
      previous: '[data-testid="previous_track_button"]',
      shuffle: '[data-testid="shuffle_button"]',
      repeat: '[data-testid="repeat_button"]',
      like: '[data-testid="favorite_button"]',
      queue: '.queuelist [data-testid="track"]',
    },
    youtube: {
      root: "ytmusic-player-bar",
      title: ".title",
      artist: ".byline a,.byline",
      cover: "#song-image img,.image",
      toggle: "#play-pause-button",
      next: ".next-button",
      previous: ".previous-button",
      shuffle: ".shuffle",
      repeat: ".repeat",
      like: "#button-shape-like button,#like-button",
      queue: "ytmusic-player-queue #contents ytmusic-player-queue-item",
    },
    apple: {
      root: "amp-chrome-player,.web-chrome-playback-controls,.web-chrome",
      title: ".web-chrome-playback-lcd__song-name",
      artist: ".web-chrome-playback-lcd__sub-copy",
      toggle:
        '[data-testid="play-pause"],.playback-play__play,.playback-play__pause',
      next: ".playback-next",
      previous: ".playback-previous",
      shuffle: ".shuffle-button",
      repeat: ".repeat-button",
    },
    soundcloud: {
      root: ".playControls",
      title:
        '.playbackSoundBadge__titleLink span[aria-hidden="true"],.playbackSoundBadge__titleLink',
      artist: ".playbackSoundBadge__lightLink",
      toggle: ".playControl",
      next: ".skipControl__next",
      previous: ".skipControl__previous",
      shuffle: ".shuffleControl",
      repeat: ".repeatControl",
      like: ".playbackSoundBadge__like",
      queue: ".queue__items .queueItem",
    },
    amazon: {
      root: "music-horizontal-item[player],music-player,#transport",
      title: '[id="transport-track-title"]',
      artist: "#transport-artist",
      toggle: "#playButton",
      next: "#nextButton",
      previous: "#previousButton",
      shuffle: "#shuffleButton",
      repeat: "#repeatButton",
    },
  }[provider];
  const text = (node) =>
    node?.textContent?.trim().replace(/\s+/g, " ").slice(0, 130) || "";
  const root = document.querySelector(spec.root);
  const field = (key) => (spec[key] ? root?.querySelector(spec[key]) : null);
  const seconds = (s) =>
    /^\d{1,3}(:\d{1,2}){1,2}$/.test(s)
      ? s.split(":").reduce((n, v) => n * 60 + Number(v), 0)
      : 0;
  const media = Array.from(document.querySelectorAll("audio,video")).filter(
    (el) => el.readyState > 0 || !el.paused,
  );
  const audio =
    media.find((el) => !el.paused && !el.ended) ||
    media.find((el) => el.duration > 0) ||
    media[0];
  const meta = navigator.mediaSession?.metadata;
  const paused =
    audio?.paused ??
    (navigator.mediaSession?.playbackState !== "playing" &&
      !field("toggle")?.classList.contains("playing") &&
      !/pause|pausar/i.test(field("toggle")?.getAttribute("aria-label") || ""));
  const buttons = {};
  const active = [];
  for (const name of [
    "previous",
    "next",
    "toggle",
    "like",
    "shuffle",
    "repeat",
  ]) {
    const b = field(name);
    if (
      !b ||
      b.disabled ||
      b.getAttribute("aria-disabled") === "true" ||
      !b.isConnected
    )
      continue;
    buttons[name] = b;
    if (
      b.getAttribute("aria-pressed") === "true" ||
      b.dataset.active === "true" ||
      b.classList.contains("m-active") ||
      b.classList.contains("active")
    )
      active.push(name);
  }
  const length = Number.isFinite(audio?.duration)
    ? audio.duration
    : seconds(text(field("length")));
  const rows = [];
  if (spec.queue) {
    for (const item of Array.from(document.querySelectorAll(spec.queue)).slice(
      0,
      30,
    )) {
      if (
        item.hidden ||
        item.getAttribute("aria-hidden") === "true" ||
        item.hasAttribute("selected") ||
        !item.getClientRects().length
      )
        continue;
      const link = item.querySelector(
        'a[href*="/track/"],.song-title,.queueItem__title,[data-testid="item_title"]',
      );
      const title = text(link);
      if (!title) continue;
      const trigger = item.querySelector(
        'button[data-testid="play-button"],#play-button,.playButton,.queueItem__playButton',
      );
      const art = item.querySelector("img")?.currentSrc || "";
      rows.push({
        trigger,
        title,
        cover: art.length <= 1400 ? art : "",
        artist: text(
          item.querySelector(
            'a[href*="/artist/"],.byline,.queueItem__username',
          ),
        ),
        duration: text(
          item.querySelector(
            ".duration,.time-status,[data-testid=track-duration]",
          ),
        ),
      });
      if (rows.length === 6) break;
    }
  }
  if (command === "pause") {
    if (audio && !audio.paused) audio.pause();
    else if (!paused) buttons.toggle?.click();
  } else if (command === "toggle" && !buttons.toggle && audio) {
    if (audio.paused) void audio.play().catch(() => {});
    else audio.pause();
  } else if (command === "volume" && audio && Number.isFinite(value)) {
    audio.volume = Math.min(1, Math.max(0, value));
    audio.muted = value === 0;
  } else if (
    command === "seek" &&
    audio &&
    Number.isFinite(value) &&
    Number.isFinite(audio.duration)
  ) {
    audio.currentTime = Math.min(audio.duration, Math.max(0, value));
  } else if (command === "queue" && Number.isInteger(value)) {
    rows[value]?.trigger?.click();
  } else if (Object.hasOwn(buttons, command)) buttons[command].click();
  const art = (meta?.artwork || []).filter((a) => a.src?.startsWith("https:"));
  const image = art.find((a) => parseInt(a.sizes, 10) >= 300) || art.at(-1);
  const cover = image?.src || field("cover")?.currentSrc || "";
  const available = !!(
    audio ||
    meta?.title ||
    field("title") ||
    buttons.toggle
  );
  const supported = Object.keys(buttons);
  if (audio) {
    if (!buttons.toggle) supported.push("toggle");
    supported.push("volume");
    if (Number.isFinite(audio.duration) && audio.duration > 0)
      supported.push("seek");
  }
  if (rows.length && rows.every((row) => row.trigger)) supported.push("queue");
  return {
    available,
    paused: audio?.paused ?? paused,
    title: (meta?.title || text(field("title"))).slice(0, 140),
    artist: (meta?.artist || text(field("artist"))).slice(0, 130),
    album: (meta?.album || "").slice(0, 120),
    cover: cover.length <= 1400 ? cover : "",
    time: audio?.currentTime || seconds(text(field("time"))),
    length,
    volume: audio?.muted ? 0 : (audio?.volume ?? 1),
    supported,
    active,
    queue: rows.map(({ artist, title, duration, cover }) => ({
      artist,
      title,
      duration,
      cover,
    })),
  };
}
