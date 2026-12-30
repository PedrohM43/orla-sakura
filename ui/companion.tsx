import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { createPortal, flushSync } from "react-dom";
import {
  ArrowUp,
  Check,
  Copy,
  LoaderCircle,
  Pause,
  Pencil,
  Play,
  Square,
  Trash2,
  X,
} from "lucide-react";
import {
  assistantSite,
  character,
  greeting,
  localContext,
  raining,
  type ChatTurn,
  type Companion,
} from "../core/companion";
import { friendLayout } from "../core/companion-layout";
import { controlPane } from "../core/pane-api";
import { change } from "../core/settings";
import { type Friend, useFriend, usePortraits } from "./companion-store";
import {
  useGlance,
  useReducedMotion,
  useVisibleTab,
  useWalk,
} from "./companion-motion";
import { MascotArt, MascotPaints } from "./mascot-art";
import { askLocal } from "./companion-local";
import type { Ambience } from "./ambience";
import type { Props } from "./common";

type Layout = ReturnType<typeof friendLayout>;
type ViewProps = Props & { view: Ambience; modal: boolean };
function Spark() {
  return (
    <svg className="friend-spark" viewBox="0 0 32 32" aria-hidden="true">
      <path
        fill="currentColor"
        d="M16 0C17.4 11 21 14.6 32 16 21 17.4 17.4 21 16 32 14.6 21 11 17.4 0 16 11 14.6 14.6 11 16 0Z"
      />
    </svg>
  );
}
function LocalChat({
  layout,
  prefs,
  image,
  close,
  edit,
  trigger,
}: {
  layout: Layout;
  prefs: Companion;
  image?: string;
  close: () => void;
  edit: () => void;
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const [text, type] = useState("");
  const [messages, update] = useState<ChatTurn[]>([]);
  const [pending, setPending] = useState("");
  const [slow, setSlow] = useState(false);
  const [problem, warn] = useState("");
  const [copied, copy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const current = useRef<AbortController | null>(null);
  const [partial, limit] = useState(false);
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    return () => current.current?.abort();
  }, []);
  useEffect(() => {
    setSlow(false);
    if (!pending) return;
    const timer = window.setTimeout(() => setSlow(true), 9000);
    return () => window.clearTimeout(timer);
  }, [pending]);
  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [messages, pending, problem, slow]);
  const cancel = () => {
    current.current?.abort();
    current.current = null;
    type(pending);
    setPending("");
    warn("");
    box.current?.focus();
  };
  function reset() {
    cancel();
    update([]);
    type("");
    limit(false);
    copy(false);
  }
  async function send() {
    const question = text.trim();
    if (!question || current.current) return;
    const ctrl = new AbortController();
    current.current = ctrl;
    setPending(question);
    type("");
    warn("");
    limit(false);
    copy(false);
    try {
      const reply = await askLocal(
        {
          action: "chat",
          model: prefs.model,
          turns: localContext(messages, question),
        },
        ctrl.signal,
      );
      if (ctrl.signal.aborted || reply.type !== "answer") return;
      update([
        ...messages.slice(-18),
        { role: "user", content: question },
        { role: "assistant", content: reply.text },
      ]);
      limit(reply.partial);
    } catch (e) {
      if (ctrl.signal.aborted) return;
      type(question);
      warn(
        e instanceof Error
          ? e.message
          : "Não consegui responder. Tente de novo.",
      );
    } finally {
      if (ctrl === current.current) {
        current.current = null;
        setPending("");
        box.current?.focus({ preventScroll: true });
      }
    }
  }
  return (
    <section
      className="friend-chat"
      role="dialog"
      aria-label={"Conversa com " + prefs.name}
      style={{
        left: layout.chatLeft,
        bottom: layout.chatBottom,
        width: layout.chatWidth,
        maxHeight: "min(476px,calc(100% - " + (layout.chatBottom + 12) + "px))",
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          close();
          trigger.current?.focus({ preventScroll: true });
        }
      }}
    >
      <div className="friend-chat-bar">
        {image ? (
          <img alt="" src={image} />
        ) : (
          <MascotArt id={character(prefs.avatar).id} />
        )}
        <div>
          <b dir="auto">{prefs.name}</b>
          <small title={prefs.model}>Local · {prefs.model}</small>
        </div>
        <button
          aria-label="Personalizar Meu Muse"
          title="Personalizar"
          onClick={edit}
        >
          <Pencil />
        </button>
        <button
          aria-label="Limpar conversa"
          title="Limpar conversa"
          onClick={reset}
        >
          <Trash2 />
        </button>
        <button aria-label="Fechar conversa" title="Fechar" onClick={close}>
          <X />
        </button>
      </div>
      <div className="friend-chat-body" ref={body}>
        {!messages.length && !pending && (
          <p>
            O que você quer saber? Só o texto desta conversa é enviado ao Ollama
            neste PC.
          </p>
        )}
        <div role="log" aria-live="polite">
          {messages.map((t, i) => (
            <div key={i} className={"friend-message " + t.role} dir="auto">
              {t.content}
            </div>
          ))}
          {pending && (
            <>
              <div className="friend-message user">{pending}</div>
              <p className="friend-wait">
                <LoaderCircle className="friend-spinner" />
                {slow
                  ? "O Ollama ainda está preparando a resposta. Você pode parar e editar a pergunta."
                  : "Pensando…"}
              </p>
            </>
          )}
        </div>
        {partial && <small>A resposta atingiu o limite de tamanho.</small>}
        {messages.length > 0 && !pending && (
          <button
            className="friend-copy"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  messages[messages.length - 1].content,
                );
                copy(true);
              } catch {
                warn("Selecione o texto para copiar.");
              }
            }}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? "Copiado" : "Copiar resposta"}
          </button>
        )}
        {problem && <p role="alert">{problem}</p>}
      </div>
      <form
        className="friend-compose"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          ref={box}
          rows={1}
          maxLength={1600}
          readOnly={!!pending}
          placeholder={"Pergunte a " + prefs.name}
          aria-label="Mensagem para o mascote"
          value={text}
          onChange={(e) => type(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              void send();
            }
          }}
        />
        {pending ? (
          <button
            type="button"
            key="stop"
            aria-label="Parar resposta"
            onClick={cancel}
          >
            <Square />
          </button>
        ) : (
          <button
            type="submit"
            key="send"
            aria-label="Enviar mensagem"
            disabled={!text.trim()}
          >
            <ArrowUp />
          </button>
        )}
      </form>
    </section>
  );
}

function Character({
  friend,
  view,
  p,
  show,
  toast,
  modal,
}: ViewProps & { friend: Friend }) {
  const { prefs, images } = friend;
  const anchor = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [home, place] = useState<Layout>();
  const [paused, pause] = useState(false);
  const [inside, enter] = useState(false);
  const [focused, focus] = useState(false);
  const [tapped, tap] = useState(false);
  const reduced = useReducedMotion();
  const visible = useVisibleTab();
  const moving = prefs.motion && !paused && !reduced && visible && !modal;
  const [hot, hover] = useState(false);
  const [rest, idle] = useState(false);
  const [chat, talk] = useState(false);
  const [busy, wait] = useState(false);
  const [enable, promptDock] = useState(false);
  const ownWallpaper = p.sceneMode === "photo" && !!view.photo;
  const rainy =
    raining(view.weather?.forecast, view.now) ||
    (!ownWallpaper && (view.scene === 6 || view.scene === 7));
  const hour = new Date(view.now).getHours();
  const night = hour >= 18 || hour < 6;
  const role = hot ? "happy" : rest ? "rest" : rainy ? "rain" : "base";
  const pictures = usePortraits(images);
  const custom = prefs.avatar === "custom";
  const base = custom ? pictures.base : undefined;
  const picture = custom || !images.base ? (pictures[role] ?? base) : undefined;
  const { layout, trip } = useWalk(
    scene,
    home,
    prefs.avatar,
    !moving ||
      inside ||
      focused ||
      hot ||
      rest ||
      chat ||
      enable ||
      busy ||
      tapped,
  );
  useGlance(
    trigger,
    moving && !!layout && !layout.compact && !rest && !picture && !trip,
  );
  const source = assistantSite(prefs.assistant);
  const label = source
    ? "Abrir " + (source.id === "muse" ? "Muse.ai" : source.name) + " no painel"
    : "Conversar com " + prefs.name;
  const edit = () => show("companion");
  const spring = view.scene === 3 && !ownWallpaper;
  useEffect(() => {
    pause(false);
    idle(false);
  }, [prefs]);
  // Resizing into the footer unmounts the button without a pointerleave.
  // Do not keep a stale hover/focus lock when the full character returns.
  useEffect(() => {
    if (!visible || home?.compact) {
      enter(false);
      focus(false);
      hover(false);
    }
  }, [visible, home?.compact]);
  useEffect(() => {
    if (!tapped) return;
    const timer = window.setTimeout(() => tap(false), 780);
    return () => clearTimeout(timer);
  }, [tapped]);
  useEffect(() => {
    if (modal) promptDock(false);
  }, [modal]);
  useEffect(() => {
    if (!visible || modal || (!moving && !images.rest)) {
      idle(false);
      return;
    }
    let timer = 0;
    let asleep = false;
    let last = 0;
    function motion() {
      if (asleep || performance.now() - last > 1000) active();
    }
    function active() {
      last = performance.now();
      if (asleep) {
        idle(false);
        asleep = false;
      }
      if (timer) window.clearTimeout(timer);
      if (!document.hidden)
        timer = window.setTimeout(() => {
          idle(true);
          asleep = true;
        }, 65000);
    }
    active();
    document.addEventListener("pointerdown", active, { passive: true });
    document.addEventListener("pointermove", motion, { passive: true });
    document.addEventListener("keydown", active);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerdown", active);
      document.removeEventListener("pointermove", motion);
      document.removeEventListener("keydown", active);
    };
  }, [moving, visible, modal, images.rest]);
  useLayoutEffect(() => {
    const root = anchor.current?.parentElement;
    const main = root?.querySelector("main");
    const foot = root?.querySelector(".theme-tools");
    if (!root || !main || !foot) return;
    const measure = () => {
      const rect = root.getBoundingClientRect();
      const result = friendLayout(
        prefs,
        rect.width,
        rect.height,
        main.getBoundingClientRect().bottom - rect.top,
        foot.getBoundingClientRect().top - rect.top,
        spring,
      );
      place((prev) =>
        prev && JSON.stringify(prev) === JSON.stringify(result) ? prev : result,
      );
    };
    // ResizeObserver runs between layout and paint. Commit the new perch
    // there, before a short window can show the previous, taller layout.
    const resize = new ResizeObserver(() => flushSync(measure));
    resize.observe(root);
    resize.observe(main);
    resize.observe(foot);
    measure();
    return () => resize.disconnect();
  }, [prefs, spring]);
  async function activate(allow = false) {
    if (busy) return;
    if (moving && !allow) tap(true);
    if (!source) {
      if (!prefs.model) {
        edit();
        return;
      }
      talk(!chat);
      return;
    }
    if (!p.dock && !allow) {
      promptDock(true);
      return;
    }
    wait(true);
    try {
      if (!p.dock) await change({ dock: true });
      promptDock(false);
      const r = await controlPane({ type: "companion", id: source.id });
      if (r.drawer !== "app" && r.drawer !== "muse")
        throw Error("Selecione a nova aba e tente abrir a conversa outra vez.");
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Não consegui abrir o painel agora.",
      );
    } finally {
      wait(false);
    }
  }
  const portal = document.getElementById("orla-friend-slot");
  const face = (
    <button
      className="friend-face"
      ref={trigger}
      type="button"
      title={label}
      aria-label={label}
      data-round={(custom && prefs.round) || layout?.mini || layout?.compact}
      data-tap={tapped && moving ? "" : undefined}
      aria-busy={busy}
      aria-expanded={source ? undefined : chat}
      onClick={() => void activate()}
      onPointerEnter={() => hover(true)}
      onPointerLeave={() => hover(false)}
      onFocus={() => hover(true)}
      onBlur={() => hover(false)}
    >
      {picture ? (
        <img draggable={false} alt="" src={picture} />
      ) : (
        <MascotArt id={character(prefs.avatar).id} animated={moving} />
      )}
    </button>
  );
  const pencil = (
    <button
      type="button"
      onClick={edit}
      className="friend-pencil"
      title="Personalizar Meu Muse"
      aria-label="Personalizar Meu Muse"
    >
      <Pencil />
    </button>
  );
  const text = greeting(view.now, prefs.nickname);
  const pauseLabel = paused ? "Retomar animações" : "Pausar animações";
  return (
    <div className="friend-anchor" ref={anchor}>
      {layout && (
        <>
          {layout.compact && portal ? (
            createPortal(face, portal)
          ) : (
            <div
              className="friend-scene"
              ref={scene}
              onPointerEnter={() => enter(true)}
              onPointerLeave={() => enter(false)}
              onFocus={(e) => focus(e.target.matches(":focus-visible"))}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) focus(false);
              }}
              data-mode={prefs.mode}
              data-direction={layout.direction}
              data-walking={trip?.gait}
              data-heading={
                trip ? (trip.to.x > layout.x ? "right" : "left") : undefined
              }
              data-mini={layout.mini}
              data-motion={moving}
              data-effect={rainy ? "rain" : night ? "night" : "day"}
              data-state={role}
              style={
                {
                  left: layout.x,
                  bottom: layout.bottom,
                  width: layout.size,
                  height: layout.size,
                  "--speech": layout.bubbleWidth + "px",
                  "--stride": trip ? trip.period + "ms" : undefined,
                } as CSSProperties
              }
            >
              {face}
              {layout.mini
                ? pencil
                : !chat && (
                    <>
                      <div className="friend-speech" inert={!!trip}>
                        <button
                          className="friend-hello"
                          onClick={() => void activate()}
                          title={label}
                          aria-label={
                            "Saudação de " + prefs.name + ". " + label
                          }
                        >
                          <span>
                            <Spark />
                            <b dir="auto">{prefs.name}</b>
                          </span>
                          <strong>{text}</strong>
                        </button>
                        {prefs.motion && !reduced && (
                          <button
                            type="button"
                            className="friend-pause"
                            onClick={() => pause(!paused)}
                            title={pauseLabel}
                            aria-label={pauseLabel}
                          >
                            {paused ? <Play /> : <Pause />}
                          </button>
                        )}
                        {pencil}
                        <svg
                          className="friend-tail"
                          aria-hidden="true"
                          viewBox="0 0 26 29"
                        >
                          <path d="M4 0 C5 10 13 19 24 23 Q16 27 2 24" />
                        </svg>
                      </div>
                      <span className="friend-light" aria-hidden="true">
                        <Spark />
                        <Spark />
                        <Spark />
                      </span>
                      {prefs.mode === "scene" && (
                        <span className="friend-atmosphere" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                          <i />
                          <i />
                        </span>
                      )}
                      {moving && role === "rest" && !picture && (
                        <span className="friend-zzz" aria-hidden="true">
                          zᶻ
                        </span>
                      )}
                    </>
                  )}
            </div>
          )}
          {enable && (
            <div
              className="friend-enable"
              style={{
                left: layout.chatLeft,
                bottom: layout.chatBottom,
                width: layout.chatWidth,
              }}
            >
              <p>A conversa abre na barra lateral. Quer ativá-la?</p>
              <button
                className="friend-save"
                onClick={() => void activate(true)}
              >
                Ativar barra e abrir
              </button>
              <button onClick={() => promptDock(false)}>Cancelar</button>
            </div>
          )}
          {chat && !source && (
            <LocalChat
              prefs={prefs}
              image={base}
              layout={layout}
              close={() => talk(false)}
              edit={edit}
              trigger={trigger}
            />
          )}
        </>
      )}
    </div>
  );
}
export function CompanionView(props: ViewProps) {
  const value = useFriend(!chrome.extension.inIncognitoContext);
  if (
    chrome.extension.inIncognitoContext ||
    (!value?.prefs.enabled && !props.modal)
  )
    return null;
  return (
    <>
      <MascotPaints />
      {value?.prefs.enabled && (
        <Character
          {...props}
          friend={value}
          key={value.prefs.assistant + ":" + value.prefs.model}
        />
      )}
    </>
  );
}
