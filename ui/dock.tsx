import { sessionStore } from "../core/session";
import { isPrivate } from "../core/context";
import { editSpaces } from "../core/spaces";
import { createPortal } from "react-dom";

import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  type CSSProperties,
  type ReactNode,
  type KeyboardEvent,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  House,
  CornerUpLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns2,
  NotebookPen,
  Puzzle,
  ShieldCheck,
  Palette,
  History,
  Settings,
  PanelsTopLeft,
  PanelLeftClose,
  PanelRightClose,
  ArrowLeftToLine,
  ArrowRightToLine,
  Pin,
  PinOff,
  X,
  Plus,
  Minus,
  RefreshCw,
  SlidersHorizontal,
  Globe,
  LoaderCircle,
  PictureInPicture2,
  Sparkles,
  Folder,
  FolderOpen,
} from "lucide-react";
import {
  appOrigins,
  getApps,
  saveApps,
  type AppEdit,
  makeApp,
  socialApps,
} from "../core/apps";
import {
  appButton,
  controlPane,
  PaneUnavailable,
  paneKey,
  type RailState,
  type Action,
  type Drawer,
  type BrowserControl,
} from "../core/pane-api";
import {
  headerHeight,
  measure,
  arrange,
  iconWidth,
  floatingMovie,
} from "../core/pane-layout";
import {
  chooseVideo,
  commandPlayer,
  type PlayerInfo,
} from "../core/player-api";
import { createPlayer } from "../core/player-view";
import { Music2, AudioLines, Headphones } from "lucide-react";
import {
  musicLabel,
  activeMusic,
  appService,
  footerHeight,
} from "../core/music-api";
import { Music } from "./music";
import { createFocusBar } from "../core/focus-bar";
import { createSceneBar } from "../core/scene-bar";
import { SpaceNotes } from "./space-tools";
import type { SceneView } from "../core/scene-presets";
import type { FocusState, FocusMode } from "../core/focus";
import { change, clampPanelWidth } from "../core/settings";
import { listenForMuse } from "../core/side-panel";
import { Toggle, Row, usePrefs, type Props } from "./common";
import { BarSettings, PanelSessions } from "./options";
import { ShieldPanel } from "./shield";
import { AppIcon, Wave } from "./glyphs";
import { Muse } from "./muse";
import { Panel } from "./panel";
import { Layers as SpacesIcon, Gauge as ControlIcon } from "lucide-react";
import { OrlaControl } from "./orla-control";
import { railIcons } from "../core/rail-plan";
import { connectRailDrag, railClass } from "../core/rail-drag";
import { RailEditor } from "./rail-editor";

const inside = location.pathname === "/surface.html";
const native = location.pathname === "/panel.html";
import { useAmbience } from "./ambience";
const standalone = location.pathname === "/rail.html";
type Act = (action: Action) => Promise<void>;
const titleFor = (side: "left" | "right") =>
  side === "right"
    ? "Mover barra para a esquerda"
    : "Mover barra para a direita";
const switchEdge = (s: RailState): Action => ({
  type: "move",
  side: s.side === "right" ? "left" : "right",
});

// Preserve ordinary Tab navigation and browser shortcuts. Icons above and
// below the scrollable list participate in the same vertical sequence.
function navigateDock(e: KeyboardEvent<HTMLElement>) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented)
    return;
  if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
  const buttons = Array.from(
    e.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"),
  ).filter((el) => el.checkVisibility());
  const i = buttons.findIndex((el) => el === e.target);
  if (i < 0) return;
  e.preventDefault();
  const count = buttons.length;
  const next =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? count - 1
        : (i + (e.key === "ArrowDown" ? 1 : -1) + count) % count;
  buttons[next].focus({ preventScroll: true });
  buttons[next].scrollIntoView({ block: "nearest", inline: "nearest" });
}

function useApps() {
  const [items, setItems] = useState(socialApps);
  useEffect(() => {
    let ready = true;
    let revision = 0;
    const reload = () => {
      const current = ++revision;
      void getApps().then((next) => {
        if (ready && current === revision) setItems(next);
      });
    };
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes.apps) reload();
    };
    reload();
    chrome.storage.local.onChanged.addListener(changed);
    if (isPrivate) sessionStore().onChanged.addListener(changed);
    return () => {
      ready = false;
      chrome.storage.local.onChanged.removeListener(changed);
      if (isPrivate) sessionStore().onChanged.removeListener(changed);
    };
  }, []);
  return items;
}

function useDrawer(toast: Props["toast"]) {
  const [state, mark] = useState<RailState>();
  const [offline, warn] = useState(false);
  const serial = useRef(0);
  const load = useCallback(async () => {
    const rev = ++serial.current;
    try {
      const response = await controlPane({ type: "state" });
      if (rev === serial.current) {
        mark(response);
        warn(false);
      }
    } catch (e) {
      if (rev === serial.current && e instanceof PaneUnavailable) warn(true);
    }
  }, []);
  useEffect(() => {
    let alive = true,
      owner: number | undefined,
      stop: (() => void) | undefined;
    async function refresh() {
      // Hidden native hosts still listen for the next move or unhide action.
      if (document.hidden && !standalone) return;
      const id = (await chrome.windows.getCurrent()).id;
      if (!alive || id === undefined) return;
      if (id !== owner) {
        owner = id;
        stop?.();
        if (native)
          stop = listenForMuse(id, () => {
            void controlPane({ type: "muse" }).catch(() => {});
          });
      }
      await load();
    }
    const reload = () => {
      void refresh().catch(() => {});
    };
    const changed = (records: Record<string, chrome.storage.StorageChange>) => {
      if (
        owner !== undefined &&
        (records[paneKey(owner)] ||
          records["view-rev:" + owner] ||
          records["panelOpen:" + owner] ||
          records["nativeRail:" + owner])
      )
        reload();
    };
    sessionStore().onChanged.addListener(changed);
    chrome.tabs.onAttached.addListener(reload);
    document.addEventListener("visibilitychange", reload);
    window.addEventListener("pageshow", reload);
    reload();
    return () => {
      alive = false;
      serial.current++;
      stop?.();
      sessionStore().onChanged.removeListener(changed);
      chrome.tabs.onAttached.removeListener(reload);
      document.removeEventListener("visibilitychange", reload);
      window.removeEventListener("pageshow", reload);
    };
  }, [load]);
  const act: Act = async (action) => {
    const rev = ++serial.current;
    try {
      const next = await controlPane(action);
      if (action.type === "selectScene" && next.scenes?.appNotice)
        toast(next.scenes.appNotice);
      if (rev === serial.current) {
        mark(next);
        warn(false);
      }
    } catch (error) {
      if (error instanceof PaneUnavailable) warn(true);
      toast(
        error instanceof Error
          ? error.message
          : "Não foi possível atualizar o painel.",
      );
    }
  };
  return { state, act, offline, load };
}

function Small({
  title,
  children,
  onClick,
  active,
  disabled,
}: {
  title: string;
  children: ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="pane-tool"
      aria-label={title}
      title={title}
      aria-pressed={active}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
type Handle = { s: RailState; act: Act };
function Tools({ s, act }: Handle) {
  return (
    <>
      <Small
        title={
          s.pinned
            ? "Lado a lado · Mudar para sobreposição"
            : "Sobreposição · Mudar para lado a lado"
        }
        active={s.pinned}
        onClick={() => void act({ type: "fix" })}
      >
        {s.pinned ? <Pin /> : <PinOff />}
      </Small>
      <Small
        title={
          s.openSide === "left"
            ? "Abrir à direita dos ícones"
            : "Abrir à esquerda dos ícones"
        }
        onClick={() =>
          void act({
            type: "movePanel",
            side: s.openSide === "left" ? "right" : "left",
          })
        }
      >
        {s.openSide === "left" ? <ArrowRightToLine /> : <ArrowLeftToLine />}
      </Small>
    </>
  );
}
function Resize({ s, act }: Handle) {
  const [draft, set] = useState<number>();
  const drag = useRef<{ x: number; w: number } | null>(null);
  const sign = s.side === "left" ? 1 : -1;
  return (
    <div
      className="drawer-resize"
      role="separator"
      aria-label="Ajustar largura do painel"
      title="Arraste para redimensionar. Dois cliques restauram 350 px."
      aria-valuemin={300}
      aria-valuemax={740}
      aria-valuenow={draft ?? s.width}
      aria-orientation="vertical"
      tabIndex={0}
      onDoubleClick={() => void act({ type: "width", width: 350 })}
      onKeyDown={(e) => {
        if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const width =
          e.key === "Home"
            ? 300
            : e.key === "End"
              ? 740
              : s.width + sign * (e.key === "ArrowLeft" ? -20 : 20);
        void act({ type: "width", width });
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = {
          x: e.screenX,
          w: e.currentTarget.parentElement?.clientWidth || s.width,
        };
      }}
      onPointerMove={(e) => {
        if (drag.current)
          set(
            clampPanelWidth(
              drag.current.w + (e.screenX - drag.current.x) * sign,
            ),
          );
      }}
      onPointerCancel={() => {
        drag.current = null;
        set(undefined);
      }}
      onLostPointerCapture={() => {
        if (drag.current && draft !== undefined)
          void act({ type: "width", width: draft });
        drag.current = null;
        set(undefined);
      }}
    >
      {draft !== undefined && <span>{draft} px</span>}
    </div>
  );
}

function AppView({
  s,
  act,
  suspended,
}: {
  s: RailState;
  act: Act;
  suspended: boolean;
}) {
  const app = s.current!;
  const [zooming, setZoom] = useState(false);
  const slot = useRef<HTMLDivElement>(null);
  const status = s.status;
  const edge = s.side;
  const id = app.id;
  const error = status?.error;
  const navigate = (op: BrowserControl) => void act({ type: "navigate", op });
  useEffect(() => {
    if (inside) return;
    const area = slot.current;
    if (!area) return;
    let frame = 0;
    const sync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = suspended
          ? undefined
          : measure(area, edge, s.pair, 0, native || standalone);
        void controlPane({ type: "place", id, box }).catch(() => {});
      });
    };
    const observer = new ResizeObserver(sync);
    observer.observe(area);
    window.addEventListener("resize", sync);
    document.addEventListener("visibilitychange", sync);
    document.addEventListener("fullscreenchange", sync);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      document.removeEventListener("fullscreenchange", sync);
      window.removeEventListener("resize", sync);
    };
  }, [
    suspended,
    id,
    edge,
    s.openSide,
    s.showRail,
    s.width,
    s.pair,
    s.pinned,
    s.player?.id,
    s.player?.floating,
    error,
  ]);
  const failure: Record<string, string> = {
    platform: "Os apps integrados desta prévia estão disponíveis no Windows.",
    missing:
      "O componente local do painel não respondeu. Abra o Orla pelo iniciador e confira a instalação do painel.",
    window: "Selecione a janela do Orla e tente conectar o painel de novo.",
    engine:
      "Não foi possível iniciar o WebView2. Confira a instalação do componente do Windows.",
    navigation: "O site não carregou. Verifique sua conexão e tente novamente.",
    empty:
      "O serviço não abriu a janela de acesso. Volte ao aplicativo e escolha outra forma de entrar.",
    account:
      "A página de acesso do Google não respondeu. Volte ao X para escolher outra forma de entrar.",
    subview:
      "O serviço não carregou esta página. Volte ao aplicativo ou tente novamente.",
    layout: "Amplie a janela do Orla e tente de novo.",
    address: "Este endereço não pode ser exibido aqui.",
  };
  const host = status?.host || app.host;
  const musicService = appService(app.id);
  const returnToApp =
    status?.subview || (app.id === "x" && host === "accounts.google.com");
  return (
    <>
      <div
        className={"drawer-head" + (musicService ? " music-browser" : "")}
        style={{ height: headerHeight }}
      >
        {zooming ? (
          <div className="pane-zoom">
            <Small title="Voltar aos controles" onClick={() => setZoom(false)}>
              <ArrowLeft />
            </Small>
            <Small title="Diminuir zoom" onClick={() => navigate("smaller")}>
              <Minus />
            </Small>
            <output>{status?.zoom || 85}%</output>
            <Small title="Aumentar zoom" onClick={() => navigate("larger")}>
              <Plus />
            </Small>
            <Small
              title="Início do aplicativo"
              onClick={() => {
                setZoom(false);
                navigate("home");
              }}
            >
              <Globe />
            </Small>
          </div>
        ) : (
          <>
            <button
              className="drawer-name"
              title={host + " · Ajustar zoom"}
              aria-label={"Ajustar zoom de " + app.name}
              onClick={() => setZoom(true)}
            >
              <AppIcon {...app} />
              <span>
                <strong dir="auto">{app.name}</strong>
                <small dir="ltr">{host}</small>
              </span>
            </button>
            {!returnToApp && (
              <Small
                title="Voltar no aplicativo"
                disabled={!status?.canBack}
                onClick={() => navigate("back")}
              >
                <ArrowLeft />
              </Small>
            )}
            {musicService && !returnToApp && (
              <Small
                title="Avançar no aplicativo"
                disabled={!status?.canForward}
                onClick={() => navigate("forward")}
              >
                <ArrowRight />
              </Small>
            )}
            <Small
              title="Recarregar aplicativo"
              onClick={() => navigate("reload")}
            >
              <RefreshCw className={status?.loading ? "pane-busy" : ""} />
            </Small>
            {musicService && !returnToApp && (
              <Small
                title="Início do aplicativo"
                onClick={() => navigate("home")}
              >
                <House />
              </Small>
            )}
          </>
        )}
        {returnToApp ? (
          <button
            className="pane-tool pane-return"
            title={"Voltar ao " + app.name}
            aria-label={"Voltar ao " + app.name}
            onClick={() =>
              navigate(status?.subview || status?.canBack ? "back" : "home")
            }
          >
            <CornerUpLeft />
            <span>Voltar ao {app.name}</span>
          </button>
        ) : musicService ? (
          <button
            className="pane-tool pane-return"
            title="Voltar ao Player"
            aria-label="Voltar ao Player"
            onClick={() => void act({ type: "musicMode", mode: "player" })}
          >
            <Headphones />
            <span>
              <span className="music-return-verb">Voltar ao </span>Player
            </span>
          </button>
        ) : (
          <Tools s={s} act={act} />
        )}
        <Small
          title={
            status?.subview ? "Fechar visualização" : "Recolher aplicativo"
          }
          onClick={() =>
            status?.subview ? navigate("back") : void act({ type: "hide" })
          }
        >
          <X />
        </Small>
      </div>
      <div
        ref={slot}
        className="webview-slot"
        role="region"
        aria-label={app.name}
      >
        <div role="status" className="view-loading">
          {error ? (
            <>
              <AppIcon {...app} />
              <strong>{app.name}</strong>
              <span>
                {failure[error] || "O painel não conseguiu exibir este site."}
              </span>
              {error !== "platform" &&
                error !== "empty" &&
                error !== "account" && (
                  <button className="solid" onClick={() => navigate("reload")}>
                    Tentar de novo
                  </button>
                )}
            </>
          ) : (
            <>
              <LoaderCircle className="pane-busy" />
              <span>Abrindo {app.name}…</span>
            </>
          )}
        </div>
      </div>
    </>
  );
}

function Body({
  s,
  act,
  props,
  suspended = false,
}: Handle & { props: Props; suspended?: boolean }) {
  const kind = s.drawer;
  const app = kind === "app" ? s.current?.id : undefined;
  useEffect(() => {
    if (!inside || !kind) return;
    void chrome.runtime
      .sendMessage({ cmd: "orla-frame-rendered", app })
      .catch(() => {});
  }, [kind, app]);
  useEffect(() => {
    if (suspended || !kind) return;
    const key = (e: globalThis.KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        !e.altKey &&
        !e.defaultPrevented &&
        !e.isComposing &&
        !(
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement
        )
      ) {
        e.preventDefault();
        void act(
          s.focusActive
            ? { type: "focus", mode: "together" }
            : s.sceneActive
              ? { type: "scenes" }
              : { type: "hide" },
        );
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [suspended, kind, act, s.focusActive, s.sceneActive]);
  if (!kind) return null;
  const close = () => void act({ type: "hide" });
  const heading: Record<Drawer, string> = {
    music: musicLabel,
    notebook: "Caderno",
    control: "Orla Control",
    shield: "Bloqueador de anúncios",
    apps: "Aplicativos",
    options: "Barra lateral",
    history: "Histórico",
    panel: "Meu espaço",
    divide: "Meu espaço",
    app: "Aplicativo",
    muse: "Muse",
  };
  const Icon =
    kind === "notebook"
      ? NotebookPen
      : kind === "shield"
        ? ShieldCheck
        : kind === "apps"
          ? Plus
          : kind === "options"
            ? Settings
            : kind === "history"
              ? History
              : PanelsTopLeft;
  if (kind === "music")
    return (
      <Music
        mode="player"
        state={s.music}
        canReturn={s.musicReturn}
        act={act}
      />
    );
  if (kind === "app" && app)
    return <AppView key={app} s={s} act={act} suspended={suspended} />;
  if (kind === "muse")
    return (
      <Muse
        suspended={suspended}
        toast={props.toast}
        tools={<Tools s={s} act={act} />}
        onClose={close}
        onOpen={async () => {
          await controlPane({ type: "app", id: "muse", reveal: true });
        }}
      />
    );
  return (
    <>
      <div className="drawer-head">
        <div className="drawer-title">
          <Icon />
          <strong>{heading[kind]}</strong>
        </div>
        <Tools s={s} act={act} />
        <Small title="Recolher painel" onClick={close}>
          <X />
        </Small>
      </div>
      <div key={kind} className="body drawer-body">
        {kind === "notebook" ? (
          <section
            className="scene-book"
            key={s.spaceId}
            aria-label="Caderno da cena Trabalho"
          >
            <div className="book-cover" aria-hidden="true" />
            <div className="book-sheet">
              <div className="book-space">
                <NotebookPen size={15} /> Caderno · {s.spaceName}
              </div>
              <SpaceNotes
                space={{ id: s.spaceId ?? "personal" }}
                index={4}
                tasks
              />
              <SpaceNotes
                space={{ id: s.spaceId ?? "personal" }}
                index={4}
                tasks={false}
              />
            </div>
          </section>
        ) : kind === "control" ? (
          <OrlaControl p={props.p} />
        ) : kind === "shield" ? (
          <ShieldPanel {...props} />
        ) : kind === "apps" ? (
          <AppsManager {...props} compact />
        ) : kind === "options" ? (
          <>
            <BarSettings {...props} />
            {s.side !== props.p.railSide && (
              <Row
                action={() =>
                  void act({ type: "move", side: props.p.railSide })
                }
              >
                {props.p.railSide === "left" ? (
                  <PanelLeftClose />
                ) : (
                  <PanelRightClose />
                )}{" "}
                Restaurar posição da barra
              </Row>
            )}
            {s.openSide !== props.p.openSide && (
              <Row
                action={() =>
                  void act({ type: "movePanel", side: props.p.openSide })
                }
              >
                {props.p.openSide === "left" ? (
                  <ArrowLeftToLine />
                ) : (
                  <ArrowRightToLine />
                )}{" "}
                Restaurar direção de abertura
              </Row>
            )}
            <h3>Atalhos</h3>
            <Row action={() => void act({ type: "museTools" })}>
              <Sparkles />
              Ferramentas do Muse
            </Row>
            <Row action={() => void act({ type: "apps" })}>
              <Plus />
              Editar aplicativos
            </Row>
            <Row action={() => void act({ type: "history" })}>
              <History />
              Ver histórico
            </Row>
            <Row action={() => void act({ type: "toggle" })}>
              {s.side === "left" ? <ChevronsLeft /> : <ChevronsRight />}Ocultar
              a barra
            </Row>
            {!inside && (
              <Row action={() => props.show("appearance")}>
                <Palette />
                Editar tema
              </Row>
            )}
            {!inside && (
              <Row action={() => props.show("extensions")}>
                <Puzzle />
                Extensões e Chrome Web Store
              </Row>
            )}
            {!inside && (
              <Row action={() => props.show("options")}>
                <SlidersHorizontal />
                Personalizar o Orla
              </Row>
            )}
            <PanelSessions />
          </>
        ) : (
          <Panel
            {...props}
            startSection={
              kind === "divide"
                ? "divide"
                : kind === "history"
                  ? "history"
                  : "tabs"
            }
          />
        )}
      </div>
    </>
  );
}

// Only the authenticated extension surface calls this. It does not mount
// the home screen, commands palette, vault or other privileged settings.
export function Embedded({ music = false }: { music?: boolean }) {
  const p = usePrefs();
  const view = useAmbience(p);
  const [msg, say] = useState("");
  const timer = useRef(0);
  const toast = (text: string) => {
    window.clearTimeout(timer.current);
    say(text);
    timer.current = window.setTimeout(() => say(""), 3600);
  };
  const { state: s, act } = useDrawer(toast);
  if (!s || s.role === "off" || !s.showPanel || s.hidden) return null;
  if (music) {
    if (!s.music?.provider || (s.music.mode !== "footer" && !s.music.quick))
      return null;
    return (
      <div className="music-frame">
        <Music
          state={s.music}
          act={act}
          mode={s.music.quick ? "quick" : "footer"}
        />
      </div>
    );
  }
  const show = (name: string) => {
    if (
      name === "options" ||
      name === "apps" ||
      name === "panel" ||
      name === "history"
    )
      void act({ type: name });
    else toast("Abra a nova aba do Orla para acessar esta ferramenta.");
  };
  return (
    <div
      className={"root theme-" + p.theme + " inner-surface"}
      data-tone={view.tone}
      style={view.variables as CSSProperties}
    >
      <section className={"orla-drawer in-frame " + s.side}>
        <Body
          s={s}
          act={act}
          props={{ p, toast, show, dismiss: () => void act({ type: "hide" }) }}
        />
        <Resize s={s} act={act} />
        {msg && (
          <div className="orla-toast" role="status">
            {msg}
          </div>
        )}
      </section>
    </div>
  );
}

function Bar({
  s,
  act,
  shift,
  toast,
}: Handle & { shift: number; toast: Props["toast"] }) {
  const right = s.side === "right";
  const list = useRef<HTMLDivElement>(null);
  const send = useRef(act);
  send.current = act;
  useEffect(() => {
    if (!s.hidden && list.current && s.spaceId)
      return connectRailDrag(
        list.current,
        s.spaceId,
        (a) => void send.current(a),
      );
  }, [s.hidden, s.spaceId]);
  if (s.hidden)
    return (
      <button
        className={"reopen-bar " + s.side}
        aria-label="Mostrar barra do Orla"
        onClick={() => void act({ type: "toggle" })}
        title="Mostrar barra do Orla"
      >
        {right ? <ChevronLeft /> : <ChevronRight />}
      </button>
    );
  const btn = (
    title: string,
    icon: ReactNode,
    action: Action | (() => void),
    pressed?: boolean,
    cls = "dock-action",
  ) => (
    <button
      className={cls}
      type="button"
      title={
        typeof action !== "function" && action.type === "spaces"
          ? title + " · Botão direito para os layouts do Player"
          : title
      }
      aria-label={title}
      aria-pressed={pressed}
      onContextMenu={
        typeof action !== "function" && action.type === "spaces"
          ? (e) => {
              e.preventDefault();
              void act({ type: "scenes" });
            }
          : undefined
      }
      onClick={() =>
        typeof action === "function" ? action() : void act(action)
      }
    >
      {icon}
    </button>
  );
  return (
    <nav
      className={"app-rail integrated edge-" + s.side + railClass(s)}
      style={{ [s.side]: shift, flexBasis: iconWidth(s.slimRail, s.railPx) }}
      aria-label="Barra do Orla"
      onKeyDown={navigateDock}
    >
      {btn(
        "Início do Orla",
        <Wave />,
        { type: native || standalone ? "home" : "hide" },
        undefined,
        "dock-logo",
      )}
      {btn("Espaços de trabalho", <SpacesIcon />, { type: "spaces" })}
      {btn(
        "Meu espaço",
        <PanelsTopLeft />,
        { type: "panel" },
        s.drawer === "panel" || s.drawer === "divide",
      )}
      <div className="dock-line" />
      <div className="dock-scroll" ref={list}>
        {btn(
          s.heldVideo
            ? "Voltar ao vídeo"
            : s.player
              ? "Fechar o Orla Player e pausar"
              : "Orla Player",
          <PictureInPicture2 />,
          () => {
            if (s.heldVideo)
              return void act({ type: "musicMode", mode: "hidden" });
            if (!s.player) return toast(chooseVideo);
            void commandPlayer(s.player.id, { kind: "close" }).catch(() =>
              toast("O vídeo não está mais disponível."),
            );
          },
          !!s.player,
        )}
        {btn(
          musicLabel,
          s.music?.mode === "hidden" && s.music?.provider ? (
            <AudioLines />
          ) : (
            <Music2 />
          ),
          { type: "music" },
          activeMusic(s),
        )}
        {railIcons(s).map((app) => {
          const { action, pressed } = appButton(s, app.id);
          const open = s.expanded === app.id;
          return (
            <button
              key={app.id}
              type="button"
              draggable
              data-orla-item={app.id}
              title={
                app.name +
                " · " +
                (app.folder ? app.folder.items.length + " apps" : app.host)
              }
              aria-label={app.folder ? "Pasta " + app.name : app.name}
              aria-expanded={app.folder ? open : undefined}
              className={
                (app.folder
                  ? "dock-action folder"
                  : app.child
                    ? "social-button child"
                    : "social-button") +
                (s.resting.includes(app.id) ? " resting" : "")
              }
              aria-pressed={
                app.folder
                  ? open ||
                    !!(
                      s.drawer === "app" &&
                      s.current &&
                      app.folder.items.includes(s.current.id)
                    )
                  : pressed
              }
              onClick={() =>
                void act(app.folder ? { type: "folder", id: app.id } : action)
              }
              onContextMenu={(e) => {
                e.preventDefault();
                void act({ type: "apps" });
              }}
            >
              {app.folder ? (
                open ? (
                  <FolderOpen />
                ) : (
                  <Folder />
                )
              ) : (
                <AppIcon {...app} />
              )}
            </button>
          );
        })}
        {btn(
          "Adicionar aplicativo",
          <Plus />,
          { type: "apps" },
          s.drawer === "apps",
        )}
      </div>
      <div className="dock-bottom">
        {btn(
          "Orla Control",
          <ControlIcon />,
          { type: "control" },
          s.drawer === "control",
        )}
        {btn(
          s.pair ? "Gerenciar divisão" : "Dividir páginas",
          <Columns2 />,
          { type: "divide" },
          s.pair || s.drawer === "divide",
        )}
        {btn(
          titleFor(s.side),
          right ? <PanelLeftClose /> : <PanelRightClose />,
          switchEdge(s),
        )}
        {btn(
          "Bloqueador de anúncios",
          <ShieldCheck />,
          { type: "shield" },
          s.drawer === "shield",
        )}
        {btn("Extensões e Chrome Web Store", <Puzzle />, {
          type: "extensions",
        })}
        {btn(
          "Histórico",
          <History />,
          { type: "history" },
          s.drawer === "history",
        )}
        {btn(
          "Ocultar barra do Orla",
          right ? <ChevronsRight /> : <ChevronsLeft />,
          { type: "toggle" },
        )}
        {btn(
          "Configurações da barra",
          <Settings />,
          { type: "options" },
          s.drawer === "options",
        )}
      </div>
    </nav>
  );
}

function SceneBar({ state, act }: { state: SceneView; act: Act }) {
  const slot = useRef<HTMLDivElement>(null);
  const invoke = useRef(act);
  const render = useRef<ReturnType<typeof createSceneBar> | null>(null);
  useLayoutEffect(() => {
    const host = document.createElement("div");
    slot.current?.append(host);
    render.current = createSceneBar(host, (a) => invoke.current(a));
    return () => {
      host.remove();
      render.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    invoke.current = act;
    render.current?.(state);
  }, [act, state]);
  return <div className="dock-scenes" ref={slot} />;
}
function FocusBar({
  state,
  act,
}: {
  state: FocusState;
  act: (action: Action) => void;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const invoke = useRef(act);
  const render = useRef<ReturnType<typeof createFocusBar> | null>(null);
  useLayoutEffect(() => {
    const host = document.createElement("div");
    slot.current?.append(host);
    render.current = createFocusBar(host, (action) => invoke.current(action));
    return () => {
      host.remove();
      render.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    invoke.current = act;
    render.current?.(state);
  }, [state, act]);
  return <div className="dock-focus" ref={slot} />;
}

function MovieCard({
  info,
  stage,
  mode,
  rect,
  toast,
  suspended,
}: {
  info: PlayerInfo;
  stage?: "work" | "chat" | "cinema";
  mode?: FocusMode;
  rect?: ReturnType<typeof floatingMovie>;
  toast: Props["toast"];
  suspended: boolean;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const controller = useRef<ReturnType<typeof createPlayer> | null>(null);
  const feedback = useRef(toast);
  useLayoutEffect(() => {
    feedback.current = toast;
  }, [toast]);
  useLayoutEffect(() => {
    if (!slot.current) return;
    const host = document.createElement("div");
    host.addEventListener(
      "orla-restore-focus",
      () =>
        void controlPane(
          host.dataset.scene
            ? { type: "scenes" }
            : { type: "focus", mode: "together" },
        ).catch(() => {}),
    );
    slot.current.append(host);
    const ui = createPlayer(host, (text) => feedback.current(text));
    controller.current = ui;
    return () => {
      ui.destroy();
      host.remove();
      controller.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    slot.current?.firstElementChild?.toggleAttribute(
      "data-fixed-player",
      !rect,
    );
    slot.current?.firstElementChild?.setAttribute("data-focus", mode ?? "");
    if (stage)
      slot.current?.firstElementChild?.setAttribute("data-scene", stage);
    else slot.current?.firstElementChild?.removeAttribute("data-scene");
    controller.current?.update(info, suspended);
  }, [info, rect, suspended, mode, stage]);
  return (
    <div
      className={
        "home-player" +
        (rect ? " floating" : "") +
        (stage ? " scene-movie" : "")
      }
      style={rect}
      ref={slot}
    />
  );
}

// The Linux frame owns the left slot only. Yield it to the page when users
// move or hide the icons, or place the panel outside them. No visited page
// participates in this handshake and opening rail.html in a tab cannot
// claim a slot. The browser observes the fragment on its own host.
function useNativeRail(state: RailState | undefined, enabled: boolean) {
  const mode = !state
    ? undefined
    : enabled &&
      !state.hidden &&
      // The optional Linux native slot is fixed at 46 px. A slim rail
      // belongs in the page, like a right-aligned or outside panel.
      iconWidth(state.slimRail, state.railPx) === 46 &&
      state.side === "left" &&
      state.openSide === "right";
  useEffect(() => {
    if (!standalone || mode === undefined) return;
    let alive = true;
    let key: string | undefined;
    const sync = () => {
      if (!key) return;
      if (mode && !document.hidden) void sessionStore().set({ [key]: true });
      else void sessionStore().remove(key);
    };
    void Promise.all([chrome.windows.getCurrent(), chrome.tabs.getCurrent()])
      .then(([win, tab]) => {
        if (!alive || tab || win.id === undefined || win.id < 0) return;
        key = "nativeRail:" + win.id;
        const hash = mode ? "" : "#inline";
        if (location.hash !== hash)
          history.replaceState(null, "", location.pathname + hash);
        document.addEventListener("visibilitychange", sync);
        sync();
      })
      .catch(() => {});
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", sync);
      if (key) void sessionStore().remove(key);
    };
  }, [mode]);
}

export function Dock({
  sidebar,
  rail,
  onStage,
  suspended = false,
  ...props
}: Props & {
  sidebar: boolean;
  rail: boolean;
  suspended?: boolean;
  onStage?: (show: boolean) => void;
}) {
  const { p, toast } = props;
  const { state, act, offline, load } = useDrawer(toast);
  useLayoutEffect(() => {
    onStage?.(!!state?.stage);
    return () => onStage?.(false);
  }, [state?.stage, onStage]);
  useEffect(() => {
    if (
      (!state?.scenes && (!state?.focus || !state.focusActive)) ||
      suspended ||
      sidebar ||
      rail
    )
      return;
    const restore = (e: globalThis.KeyboardEvent) => {
      if (
        !e.isTrusted ||
        e.key !== "Escape" ||
        e.defaultPrevented ||
        e.isComposing ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.shiftKey ||
        document.fullscreenElement ||
        (e.target instanceof Element &&
          e.target.closest(
            ".home-player, .dock-focus [data-sound-open],.dock-scenes,input,textarea,select,[contenteditable]",
          )) ||
        document.querySelector("dialog:modal, :popover-open")
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat)
        void act(
          state.focusActive
            ? { type: "focus", mode: "together" }
            : { type: "scenes" },
        );
    };
    window.addEventListener("keydown", restore, true);
    return () => window.removeEventListener("keydown", restore, true);
  }, [
    state?.focus,
    state?.focusActive,
    state?.scenes,
    suspended,
    sidebar,
    rail,
    act,
  ]);
  useNativeRail(state, p.dock);
  const [[vw, vh], resize] = useState([innerWidth, innerHeight]);
  useLayoutEffect(() => {
    const sync = () =>
      resize((prev) =>
        prev[0] === innerWidth && prev[1] === innerHeight
          ? prev
          : [innerWidth, innerHeight],
      );
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);
  useEffect(() => {
    if (sidebar || rail || document.hidden) return;
    const id = requestAnimationFrame(() => void load());
    return () => cancelAnimationFrame(id);
  }, [vw, vh, suspended, sidebar, rail, load]);
  if (!state) {
    if (offline)
      return (
        <div className="rail-repair" role="status">
          <span>Barra desconectada</span>
          <button onClick={() => void load()}>Reconectar</button>
        </div>
      );
    return null;
  }
  if (state.role === "off") return null;
  const s = state;
  const edge = s.side;
  // The same edge is reserved when a modal temporarily takes over from
  // the window control. Opening the editor must not shift the wallpaper.
  const { width, inline, offset, outer, railOffset, floating, occupied } =
    arrange(vw, s);
  const tools =
    s.role === "site" &&
    !sidebar &&
    !rail &&
    document.getElementById("orla-home-tools");
  const showDrawer = s.showPanel && !s.hidden && !!s.drawer && !rail;
  const movie =
    s.player && s.showPanel && !s.hidden && !sidebar && !rail
      ? s.player
      : undefined;
  const grouped = showDrawer || !!(movie && !floating && !s.stage);
  const compact =
    s.music?.provider &&
    (s.music.quick
      ? "quick"
      : s.music.mode === "footer"
        ? "footer"
        : undefined);
  const musicSpace = Math.max(0, vw - occupied);
  return (
    <>
      {!!compact &&
        !rail &&
        !sidebar &&
        !s.hidden &&
        !suspended &&
        s.showPanel &&
        !s.stage && (
          <div
            className={
              "music-slot " +
              compact +
              (footerHeight(musicSpace) > 68 ? " narrow" : "")
            }
            style={{
              [s.side]: occupied + (compact === "quick" ? 8 : 0),
              width:
                compact === "footer"
                  ? musicSpace
                  : Math.min(320, Math.max(0, musicSpace - 16)),
              height:
                compact === "footer"
                  ? footerHeight(musicSpace)
                  : "min(280px, 80dvh)",
            }}
          >
            <Music state={s.music} act={act} mode={compact} />
          </div>
        )}
      {s.scenes && <SceneBar state={s.scenes} act={act} />}
      {tools &&
        createPortal(
          <>
            <button
              className="glass pane-shortcut"
              title={s.pair ? "Gerenciar divisão" : "Dividir páginas"}
              aria-pressed={s.pair || s.drawer === "divide"}
              onClick={() => void act({ type: "divide" })}
            >
              <Columns2 />
              <span>{s.pair ? "Divisão" : "Dividir"}</span>
            </button>
            <button
              className="glass pane-shortcut"
              title={titleFor(s.side)}
              onClick={() => void act(switchEdge(s))}
            >
              {s.side === "left" ? <PanelRightClose /> : <PanelLeftClose />}
              <span>
                {s.side === "left" ? "Barra à direita" : "Barra à esquerda"}
              </span>
            </button>
          </>,
          tools,
        )}
      {!!s.menuWidth && !s.hidden && s.showRail && (
        <div
          aria-hidden="true"
          className="menu-reserved"
          style={{
            flex: "0 0 " + s.menuWidth + "px",
            order: s.side === "left" ? -2 : 2,
            background: "var(--orla-menu)",
          }}
        />
      )}
      {s.showRail && !s.menuWidth && (p.dock || sidebar || rail) && (
        <Bar
          s={s}
          act={act}
          toast={toast}
          shift={showDrawer && !sidebar && !inline ? railOffset : 0}
        />
      )}
      {grouped && (
        <section
          className={
            "orla-drawer " +
            edge +
            (!showDrawer ? " film-only" : "") +
            (!showDrawer && movie?.minimal && !movie.tabs && !movie.chapters
              ? " snug"
              : "") +
            (outer ? " outer" : "") +
            (!inline && !sidebar ? " overlay" : "") +
            (sidebar ? " in-browser" : "")
          }
          aria-label="Painel do Orla"
          style={
            {
              "--drawer-width": width + "px",
              "--rail-size": offset + "px",
            } as CSSProperties
          }
        >
          {s.focus && !sidebar && !rail && (
            <FocusBar state={s.focus} act={act} />
          )}
          {movie && !floating && !s.stage && (
            <MovieCard
              info={movie}
              mode={s.focus?.mode}
              suspended={suspended}
              toast={toast}
            />
          )}
          {showDrawer && (
            <Body s={s} act={act} props={props} suspended={suspended} />
          )}
          {showDrawer && !sidebar && <Resize s={s} act={act} />}
        </section>
      )}
      {s.stage && movie && (
        <MovieCard
          info={movie}
          stage={
            s.drawer === "notebook"
              ? "work"
              : s.drawer === "app"
                ? "chat"
                : "cinema"
          }
          suspended={suspended}
          toast={toast}
        />
      )}
      {movie && floating && (
        <MovieCard
          info={movie}
          rect={floatingMovie(vw, vh, s.side, occupied, movie)}
          suspended={suspended}
          toast={toast}
        />
      )}
    </>
  );
}
export function AppsManager({
  p,
  toast,
  compact = false,
}: Props & { compact?: boolean }) {
  const items = useApps();
  const { state: railState } = useDrawer(toast);
  async function include(id: string) {
    if (!railState?.spaceId) return;
    await editSpaces((data) => {
      const space = data.list.find((x) => x.id === railState.spaceId);
      if (space?.apps && !space.apps.includes(id)) space.apps.push(id);
    });
  }
  const [sites, setSites] = useState<ReturnType<typeof appOrigins>>([]);
  useEffect(() => {
    let active = true;
    void chrome.tabs
      .query({ currentWindow: true })
      .then((tabs) => {
        if (active) setSites(appOrigins(tabs, items));
      })
      .catch(() => {
        if (active) setSites([]);
      });
    return () => {
      active = false;
    };
  }, [items]);
  const hidden = socialApps.filter(
    (app) => !items.some((x) => x.id === app.id || x.url === app.url),
  );
  async function update(edit: AppEdit) {
    try {
      await saveApps(edit);
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Confira a lista de apps.");
      return false;
    }
  }
  return (
    <>
      {!compact && (
        <>
          <Toggle
            label="Barra de aplicativos"
            value={p.dock}
            set={(dock) => change({ dock })}
            sub="Na nova aba, no painel e nos sites."
          />
          {p.dock && (
            <Toggle
              label="Mostrar barra nos sites"
              value={!p.siteRailHidden}
              set={(visible) => change({ siteRailHidden: !visible })}
              sub="Quando oculta, use a alça na borda para reabrir."
            />
          )}
          <BarSettings p={p} toast={toast} />
        </>
      )}
      {railState?.railPlan && (
        <RailEditor
          key={railState.spaceId}
          s={railState}
          toast={toast}
          extra={items.filter(
            (x) => !railState.apps.some((a) => a.id === x.id),
          )}
          include={include}
          remove={async (id) => {
            if (await update((list) => list.filter((x) => x.id !== id)))
              toast("Ícone retirado. A sessão do app foi mantida.");
          }}
        />
      )}
      <h3>Adicionar aplicativo</h3>
      <form
        className="stack app-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          try {
            const app = makeApp(
              String(data.get("name")),
              String(data.get("url")),
            );
            if (await update((list) => [...list, app])) {
              await include(app.id);
              if (!p.dock) await change({ dock: true });
              form.reset();
              toast("Aplicativo adicionado.");
            }
          } catch (e) {
            toast((e as Error).message);
          }
        }}
      >
        {sites.length > 0 && (
          <label>
            Usar site aberto
            <select
              defaultValue=""
              onChange={(e) => {
                const form = e.currentTarget.form;
                const site = sites.find((s) => s.url === e.currentTarget.value);
                if (!form || !site) return;
                const name = form.elements.namedItem("name");
                const address = form.elements.namedItem("url");
                if (
                  name instanceof HTMLInputElement &&
                  address instanceof HTMLInputElement
                ) {
                  name.value = site.host.replace(/^www\./, "").slice(0, 40);
                  address.value = site.url;
                  name.focus();
                  name.select();
                }
                e.currentTarget.value = "";
              }}
            >
              <option value="">Escolha um site desta janela</option>
              {sites.map((s) => (
                <option key={s.url} value={s.url}>
                  {s.host}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Nome do app
          <input
            required
            name="name"
            placeholder="Ex. Spotify"
            maxLength={40}
          />
        </label>
        <label>
          Endereço HTTPS
          <input
            required
            name="url"
            inputMode="url"
            placeholder="https://open.spotify.com"
            maxLength={2048}
            spellCheck={false}
          />
        </label>
        <button className="solid" type="submit">
          <Plus />
          Adicionar à barra
        </button>
      </form>
      {hidden.length > 0 && (
        <>
          <h3>Disponíveis</h3>
          {hidden.map((item) => (
            <button
              key={item.id}
              className="row"
              onClick={async () => {
                if (await update((list) => [...list, item]))
                  await include(item.id);
              }}
            >
              <span className="dock-sample">
                <AppIcon {...item} />
              </span>
              {item.name}
              <Plus />
            </button>
          ))}
        </>
      )}
      <PanelSessions />
    </>
  );
}
