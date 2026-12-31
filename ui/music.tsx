import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  ArrowUpRight,
  AudioLines,
  ChevronDown,
  ChevronLeft,
  CirclePlay,
  Cloud,
  Compass,
  Disc3,
  EyeOff,
  Headphones,
  Heart,
  ListMusic,
  Maximize2,
  Minimize2,
  Music2,
  PanelBottom,
  PanelLeft,
  Pause,
  Play,
  Repeat2,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  controlMusic,
  matchesService,
  services,
  serviceById,
  type MusicState,
  type MusicCommand,
  type MusicData,
  type Service,
  type MusicMode,
} from "../core/music-api";
import { stamp } from "../core/player-api";
import type { Action } from "../core/pane-api";

type Props = {
  mode: "player" | "footer" | "quick";
  state?: MusicState;
  canReturn?: boolean;
  act: (a: Action) => Promise<void>;
};
function SymbolOf({ service }: { service: Service }) {
  const Icon = {
    spotify: AudioLines,
    deezer: Headphones,
    youtube: CirclePlay,
    apple: Music2,
    soundcloud: Cloud,
    amazon: Disc3,
  }[service.id];
  return (
    <span
      className={"song-brand " + service.id}
      style={{ "--brand": service.color } as CSSProperties}
      aria-hidden="true"
    >
      {service.id === "spotify" ? (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="#100d17"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <circle cx="12" cy="12" r="11.5" fill="var(--brand)" stroke="none" />
          <path d="M5 8q7.5-2.5 14 1.2M6 12q6-2 12 1M7 16q5-1.5 10 .9" />
        </svg>
      ) : (
        <Icon />
      )}
    </span>
  );
}
function Cover({ src }: { src?: string }) {
  const [failed, mark] = useState("");
  return (
    <div className="song-cover">
      {src && src !== failed ? (
        <img
          alt=""
          src={src}
          referrerPolicy="no-referrer"
          crossOrigin="anonymous"
          onError={() => mark(src)}
        />
      ) : (
        <Disc3 aria-hidden="true" />
      )}
    </div>
  );
}
const waves = Array.from(
  { length: 84 },
  (_, i) =>
    25 +
    Math.round(
      Math.abs(Math.sin(i * 53.21) * Math.cos(0.09 * i) * 45) +
        Math.abs(Math.sin(i * 4.77) * 28),
    ),
);
function useMedia(state: MusicState | undefined) {
  const [data, set] = useState<MusicData>();
  const [loaded, done] = useState(false);
  const seq = useRef(0);
  const reload = useRef<() => void>(() => {});
  useEffect(() => {
    set(undefined);
    done(false);
    if (!state?.provider) return;
    let live = true,
      timer = 0;
    const read = async () => {
      if (!live) return;
      window.clearTimeout(timer);
      if (document.hidden) return;
      const tag = ++seq.current;
      const next = await controlMusic();
      if (!live || tag !== seq.current) return;
      set(next || undefined);
      done(true);
      timer = window.setTimeout(read, next?.paused === false ? 1000 : 1900);
    };
    reload.current = read;
    document.addEventListener("visibilitychange", read);
    void read();
    return () => {
      live = false;
      seq.current++;
      reload.current = () => {};
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [state?.provider, state?.tab]);
  const command = async (action: MusicCommand, v = 0) => {
    const key = ++seq.current;
    if (action === "seek" || action === "volume") {
      set((old) =>
        old ? { ...old, [action === "seek" ? "time" : "volume"]: v } : old,
      );
    }
    const result = await controlMusic(action, v);
    if (seq.current !== key) return;
    if (result) set(result);
    window.setTimeout(() => {
      if (seq.current === key) reload.current();
    }, 140);
  };
  return { data, loaded, command };
}
export function Music({ mode, state, act, canReturn = false }: Props) {
  const player = mode === "player",
    quick = mode === "quick",
    footer = mode === "footer";
  const service = serviceById(state?.provider);
  const [chooser, select] = useState(false);
  const [zoom, expand] = useState(false);
  const beforeMute = useRef(0.7);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [onWindows, windows] = useState(true);
  const { data, command, loaded } = useMedia(state);
  const showing = player && (!service || chooser);
  useEffect(() => {
    if (!showing) return;
    let live = true;
    void Promise.all([
      chrome.tabs.query({ currentWindow: true }),
      chrome.runtime.getPlatformInfo(),
    ])
      .then(([tabs, platform]) => {
        if (!live) return;
        setOpenTabs(
          services
            .filter((s) =>
              tabs.some((tab) => !tab.discarded && matchesService(s, tab.url)),
            )
            .map((s) => s.id),
        );
        windows(platform.os === "win");
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [showing]);
  const setMode = (dest: MusicMode | "end" | "dismiss") =>
    void act({ type: "musicMode", mode: dest });
  useEffect(() => {
    if (!quick && !zoom && !chooser) return;
    const outside = (e: PointerEvent) => {
      if (
        quick &&
        e.isTrusted &&
        e.target instanceof Element &&
        !e.target.closest('.music-slot,.music-frame,[aria-label="Orla Music"]')
      )
        setMode("dismiss");
    };
    const close = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      if (zoom) expand(false);
      else if (chooser) select(false);
      else if (quick) setMode("dismiss");
    };
    document.addEventListener("keydown", close, true);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      document.removeEventListener("keydown", close, true);
      document.removeEventListener("pointerdown", outside, true);
    };
  });
  const open = (s: Service, use: "panel" | "tab" | "open") => {
    select(false);
    void act({ type: "musicService", provider: s.id, use });
  };
  const supports = (cmd: MusicCommand) => !!data?.supported?.includes(cmd);
  const elapsed = Math.max(0, data?.time || 0),
    length = data?.length || 0;
  const progress = length ? Math.min(1, elapsed / length) : 0;
  const volume = Math.round((data?.volume ?? 0) * 100);
  const playing = !!data?.available && !data.paused;
  const remaining = data?.queue?.map(({ duration }) =>
    duration && /^\d{1,3}(:[0-5]\d){1,2}$/.test(duration)
      ? duration.split(":").reduce((sum, value) => sum * 60 + Number(value), 0)
      : 0,
  );
  const queueTime =
    remaining?.length && remaining.every((n) => n > 0)
      ? " · " + stamp(remaining.reduce((a, b) => a + b, 0))
      : "";
  const transport = (
    action: MusicCommand,
    title: string,
    icon: ReactNode,
    cls = "",
  ) => {
    const available = supports(action);
    return (
      <button
        type="button"
        className={"song-control " + cls}
        title={available ? title : "Controle indisponível neste serviço"}
        aria-label={title}
        disabled={!available}
        aria-pressed={
          ["like", "shuffle", "repeat"].includes(action)
            ? data?.active.includes(action)
            : undefined
        }
        onClick={() => void command(action)}
      >
        {icon}
      </button>
    );
  };
  const browse = (back = false) => {
    if (!service) return;
    expand(false);
    void act({ type: "musicBrowse", provider: service.id, back });
  };
  const modes = (
    <div className="song-modes">
      {player && service && !chooser && (
        <button
          className="song-browse"
          title={canReturn ? "Voltar à página" : "Navegar no " + service.name}
          aria-label={canReturn ? "Voltar à página" : "Navegar"}
          onClick={() => browse(canReturn)}
        >
          {canReturn ? <ChevronLeft /> : <Compass />}
          <span>{canReturn ? "Voltar à página" : "Navegar"}</span>
        </button>
      )}
      {!player && (
        <button
          title="No Player"
          aria-label="No Player"
          onClick={() => setMode("player")}
        >
          <PanelLeft />
          <span>No Player</span>
        </button>
      )}
      {!footer && service && (
        <button
          title="Rodapé"
          aria-label="Rodapé"
          onClick={() => setMode("footer")}
        >
          <PanelBottom />
          <span>Rodapé</span>
        </button>
      )}
      {!quick && (
        <button
          title={service ? "Ocultar" : "Fechar"}
          aria-label={service ? "Ocultar" : "Fechar"}
          onClick={() => setMode("hidden")}
        >
          {service ? (
            <>
              <EyeOff />
              <span>Ocultar</span>
            </>
          ) : (
            <X />
          )}
        </button>
      )}
    </div>
  );
  const top = (
    <div className="song-head">
      {service ? (
        <button
          aria-label={chooser ? "Voltar ao Player" : "Voltar aos serviços"}
          title={chooser ? "Voltar ao Player" : "Voltar aos serviços"}
          className="song-back"
          onClick={() => {
            expand(false);
            select(!chooser);
          }}
        >
          <ChevronLeft />
        </button>
      ) : (
        <Headphones />
      )}
      <strong>Orla Music</strong>
      {modes}
    </div>
  );
  if (showing || !service)
    return (
      <section className="songs song-player" aria-label="Orla Music">
        {top}
        <div className="song-choose">
          <div className="song-hero">
            <div className="song-lp" />
            <div className="song-square">
              <AudioLines />
            </div>
          </div>
          <h2>Onde você quer ouvir?</h2>
          <p>
            Escolha o serviço, dê play e use <b>Voltar ao Player</b>. A música
            acompanha suas abas.
          </p>
          <div className="song-services">
            {services.map((p) => {
              const connected = openTabs.includes(p.id);
              return (
                <div key={p.id}>
                  <button
                    onClick={() =>
                      open(p, connected ? "tab" : onWindows ? "panel" : "open")
                    }
                  >
                    <SymbolOf service={p} />
                    <span>
                      {p.name}
                      {connected && <small>Conectar aba aberta</small>}
                    </span>
                    {!onWindows && !connected ? (
                      <ArrowUpRight />
                    ) : (
                      <ChevronLeft className="song-right" />
                    )}
                  </button>
                  {connected && onWindows && (
                    <button
                      title={"Abrir " + p.name + " no painel"}
                      aria-label={"Abrir " + p.name + " no painel"}
                      onClick={() => open(p, "panel")}
                    >
                      <PanelLeft />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {service && (
            <button className="song-stop" onClick={() => setMode("end")}>
              Pausar e desconectar
            </button>
          )}
        </div>
      </section>
    );
  const title =
    data?.title ||
    (!loaded
      ? "Conectando…"
      : data?.available
        ? "Reprodução em curso"
        : "Escolha uma música");
  const artist = data?.artist || data?.album || service.name;
  const cover = <Cover src={data?.cover} />;
  const tag = (
    <button
      className="song-service"
      title="Trocar serviço"
      aria-label="Trocar serviço"
      onClick={() => (player ? select(true) : setMode("player"))}
    >
      <SymbolOf service={service} />
      <span>{service.name}</span>
      <ChevronDown />
    </button>
  );
  const line = (
    <div className="song-meta">
      {!player && cover}
      <div className="song-names" aria-live="polite">
        <strong dir="auto" title={title}>
          {title}
        </strong>
        <span dir="auto">{artist}</span>
      </div>
      {player && transport("like", "Curtir faixa", <Heart />, "song-heart")}
      {player && tag}
      {quick && transport("like", "Curtir faixa", <Heart />, "song-heart")}
    </div>
  );
  const seek = (
    <div className="song-time">
      <div className="song-wave">
        {!quick && (
          <div aria-hidden="true">
            {waves.map((height, i) => (
              <i
                key={i}
                className={i / waves.length < progress ? "filled" : ""}
                style={{ height: height + "%" }}
              />
            ))}
          </div>
        )}
        <input
          type="range"
          aria-label="Posição da música"
          aria-valuetext={stamp(elapsed)}
          min={0}
          max={length || 1}
          value={elapsed}
          step={0.1}
          disabled={!supports("seek")}
          onChange={(e) => void command("seek", Number(e.target.value))}
        />
      </div>
      <span>{stamp(elapsed)}</span>
      <span>{length ? stamp(length) : "–:––"}</span>
    </div>
  );
  const buttons = (
    <div className="song-buttons">
      {player && transport("shuffle", "Ordem aleatória", <Shuffle />)}
      {transport("previous", "Faixa anterior", <SkipBack />)}
      {transport(
        "toggle",
        playing ? "Pausar música" : "Reproduzir música",
        playing ? <Pause /> : <Play />,
        "song-play",
      )}
      {transport("next", "Próxima faixa", <SkipForward />)}
      {player && transport("repeat", "Repetir", <Repeat2 />)}
    </div>
  );
  const vol = (
    <div className="song-volume">
      <button
        aria-label={volume ? "Silenciar música" : "Ativar som da música"}
        disabled={!supports("volume")}
        onClick={() => {
          if (volume) beforeMute.current = volume / 100;
          void command("volume", volume ? 0 : beforeMute.current);
        }}
      >
        {volume ? <Volume2 /> : <VolumeX />}
      </button>
      <input
        type="range"
        aria-label="Volume da música"
        min="0"
        max="100"
        value={volume}
        disabled={!supports("volume")}
        onChange={(e) => void command("volume", Number(e.target.value) / 100)}
      />
      {!footer && <span>{supports("volume") ? volume + "%" : "—"}</span>}
    </div>
  );
  const library = () => (state?.tab ? open(service, "open") : browse());
  return (
    <section
      aria-label="Orla Music"
      className={
        "songs song-" +
        mode +
        (playing ? " playing" : "") +
        (zoom ? " expanded" : "")
      }
    >
      {player && top}
      {quick && (
        <div className="song-quick-head">
          <SymbolOf service={service} />
          <strong>{service.name} · Em segundo plano</strong>
          <button
            aria-label="Fechar controles"
            onClick={() => setMode("dismiss")}
          >
            <X />
          </button>
        </div>
      )}
      <div className="song-main">
        {player && (
          <div className="song-stage">
            {data?.cover && <div className="song-blur">{cover}</div>}
            <div className="song-sleeve">
              <div className="song-lp">{cover}</div>
              {cover}
            </div>
            <button
              className="song-zoom"
              aria-label={zoom ? "Reduzir capa" : "Ampliar capa"}
              onClick={() => expand(!zoom)}
            >
              {zoom ? <Minimize2 /> : <Maximize2 />}
            </button>
            <button
              className="song-library"
              title={"Abrir " + service.name}
              aria-label={"Abrir " + service.name}
              onClick={library}
            >
              <AudioLines />
            </button>
          </div>
        )}
        {line}
        {seek}
        {buttons}
        {vol}
        {footer && tag}
        {!player && modes}
        {player && (
          <div className="song-bottom">
            {data?.queue?.length ? (
              <>
                <div className="song-next">
                  <ListMusic />A seguir
                  <span>
                    {data.queue.length}{" "}
                    {data.queue.length > 1 ? "faixas" : "faixa"}
                    {queueTime}
                  </span>
                </div>
                {data.queue.map((track, i) => (
                  <button
                    className="song-row"
                    key={i}
                    disabled={!supports("queue")}
                    onClick={() => void command("queue", i)}
                  >
                    {track.cover ? (
                      <Cover src={track.cover} />
                    ) : (
                      <span className="song-number">{i + 1}</span>
                    )}
                    <span className="song-names">
                      <strong dir="auto">{track.title}</strong>
                      <span dir="auto">{track.artist}</span>
                    </span>
                    <time>{track.duration}</time>
                    {supports("queue") && <Play />}
                  </button>
                ))}
              </>
            ) : null}
            {loaded && !data?.available && (
              <p>
                Inicie a reprodução em {service.name}. Se o painel não aceitar o
                login ou a faixa, use a aba do serviço.
              </p>
            )}
            <button className="song-open" onClick={library}>
              <SymbolOf service={service} />
              Abrir {service.name}
              {state?.tab ? <ArrowUpRight /> : <PanelLeft />}
            </button>
            {!state?.tab && (
              <button
                className="song-open alt"
                onClick={() => open(service, "open")}
              >
                Usar {service.name} em uma aba <ArrowUpRight />
              </button>
            )}
            <button className="song-stop" onClick={() => setMode("end")}>
              Pausar e desconectar
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
