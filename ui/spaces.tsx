import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import {
  House,
  MessagesSquare,
  Clapperboard,
  CornerUpLeft,
  Leaf,
  BriefcaseBusiness,
  GraduationCap,
  Gamepad2,
  Layers,
  Plus,
  X,
  ChevronRight,
  ArrowLeft,
  ArrowRightLeft,
  RotateCw,
  Check,
  Settings2,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  GripVertical,
  CloudCheck,
  Save,
  History,
  Columns2,
  Grid2x2,
  Square,
  NotebookPen,
  Gauge,
  CalendarDays,
  ListChecks,
  Globe,
  Trash2,
  ArrowUpRight,
  Pencil,
  SlidersHorizontal,
} from "lucide-react";
import { getApps, type AppLink, appOrigins } from "../core/apps";
import {
  readSpaces,
  configureSites,
  maxSpaces,
  modeOrder,
  editSpaces,
  spaceName,
  arrangeSpace,
  ratio,
  spacesKey,
  activeKey,
  modeKey,
  controlKey,
  defaultsForSpaces,
  arrangement,
  hasSavedLayout,
  swapPlaces,
  notesKey,
  assignSlot,
  newSpace,
  siteAddress,
  visibleApps,
  type Space,
  type Spaces,
  type Tool,
  type Layout,
  type Slot,
} from "../core/spaces";
import { profileOrPrivate, sessionStore } from "../core/session";
import { isPrivate } from "../core/context";
import type { Props } from "./common";
import {
  SpaceHome,
  Calendar,
  SpaceNotes,
  images,
  wallpapers,
} from "./space-tools";
import {
  SpaceStarter,
  starters,
  ServiceIcon,
  serviceFor,
} from "./space-starters";
import { useGrid } from "./space-grid";
import { OrlaControl } from "./orla-control";
import { AppIcon, Wave } from "./glyphs";
import { collectionSite, isCollection } from "../core/space-sites";
import { SiteMark, CollectionEditor } from "./space-collection";
import { useSpaceReturn } from "./use-space-return";
import { SpaceTabs } from "./space-tabs";
import { restoreSpaceTabs, windowAddresses } from "../core/space-tabs";
import { PanelsTopLeft } from "lucide-react";
import { controlPane } from "../core/pane-api";

const spaceIcons = {
  conversation: MessagesSquare,
  cinema: Clapperboard,
  personal: House,
  work: BriefcaseBusiness,
  study: GraduationCap,
  gaming: Gamepad2,
  custom: Layers,
};
const tools: Record<Tool, readonly [string, typeof House]> = {
  ...starters,
  home: ["Nova aba", House],
  site: ["Site", Globe],
  tasks: ["Tarefas", ListChecks],
  notes: ["Caderno", NotebookPen],
  agenda: ["Calendário", CalendarDays],
  control: ["Orla Control", Gauge],
  empty: ["Escolher página", Plus],
};
const layouts = [1, 2, 3, 4] as const;
const layoutLabels = [
  "Uma página",
  "Duas páginas",
  "Três páginas",
  "Quatro páginas",
];
function Three() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.75"
    >
      <rect x="3" y="3" width="18" height="18" rx="2.5" />
      <path d="M13 3v18m0-9h8" />
    </svg>
  );
}
type Transfer =
  { kind: "page"; index: number } | { kind: "tab"; id: number; url: string };
const scene = (s: Space) => "url(" + images[s.scene] + ".png)";
type Modal =
  | "new"
  | "rename"
  | "remove"
  | "apps"
  | "wall"
  | "edit"
  | "spaces"
  | "collection"
  | "tabs"
  | "restore"
  | "reset"
  | "actions";
type Edit = (fn: (s: Space) => void) => Promise<void>;

function useSpaces(toast: Props["toast"]) {
  const [data, set] = useState<Spaces>(),
    [chosen, select] = useState(""),
    [owner, win] = useState<number>();
  const [apps, populate] = useState<AppLink[]>([]);
  useEffect(() => {
    let live = true,
      seq = 0;
    const refresh = async () => {
      const id = ++seq;
      const [data, window, apps] = await Promise.all([
        readSpaces(),
        chrome.windows.getCurrent(),
        getApps(),
      ]);
      if (!window.id) return;
      const key = activeKey(window.id);
      const state = await sessionStore().get(key);
      if (!live || id !== seq) return;
      const current =
        data.list.find((s) => s.id === state[key])?.id ?? data.recent;
      populate(apps);
      set(data);
      win(window.id);
      select((previous) =>
        data.list.some((s) => s.id === previous) ? previous : current,
      );
    };
    const changed = (values: Record<string, unknown>) => {
      if (values[spacesKey] || values.apps) void refresh().catch(() => {});
    };
    // A dragged board changes browser windows while its document stays alive.
    const attached = (tab: number) => {
      void chrome.tabs
        .getCurrent()
        .then((current) => {
          if (live && tab === current?.id) void refresh().catch(() => {});
        })
        .catch(() => {});
    };
    chrome.tabs.onAttached.addListener(attached);
    void refresh().catch(() => toast("Não foi possível carregar os espaços."));
    profileOrPrivate().onChanged.addListener(changed);
    if (isPrivate) chrome.storage.local.onChanged.addListener(changed);
    return () => {
      live = false;
      chrome.tabs.onAttached.removeListener(attached);
      profileOrPrivate().onChanged.removeListener(changed);
      if (isPrivate) chrome.storage.local.onChanged.removeListener(changed);
    };
  }, []);
  const current = data?.list.find((s) => s.id === chosen) ?? data?.list[0];
  useEffect(() => {
    if (!current || !owner) return;
    const key = activeKey(owner);
    const sync = () => {
      if (!document.hidden)
        void sessionStore()
          .set({ [key]: current.id, [modeKey(owner)]: current.mode })
          .catch(() => {});
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [current?.id, current?.mode, owner]);
  const modify = async (fn: (d: Spaces) => void, activate?: string) => {
    try {
      const latest = await editSpaces((d) => {
        fn(d);
        if (activate) {
          if (!d.list.some((s) => s.id === activate))
            throw Error("Esse espaço foi removido.");
          d.recent = activate;
        }
      });
      if (activate && owner) {
        const selected = latest.list.find((v) => v.id === activate)!;
        await sessionStore().set({
          [activeKey(owner)]: activate,
          [modeKey(owner)]: selected.mode,
        });
        select(activate);
      }
      set(latest);
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Não foi possível salvar o espaço.",
      );
      throw e;
    }
  };
  const edit: Edit = (fn) =>
    modify((data) => {
      const s = data.list.find((s) => s.id === current?.id);
      if (!s) throw Error("Este espaço não existe mais.");
      fn(s);
    });
  return { data, current, edit, modify, apps, owner };
}

function Divider({
  axis,
  columns,
  move,
  save,
}: {
  axis: "x" | "y";
  columns: boolean;
  move: (n: number) => void;
  save: (n: number) => void;
}) {
  const start = useRef<number | null>(null);
  const value = (el: HTMLElement) =>
    parseInt(el.parentElement!.style.getPropertyValue("--" + axis)) || 50;
  const sideBySide = (el: HTMLElement) =>
    columns && getComputedStyle(el).cursor === "col-resize";
  const track = (e: PointerEvent<HTMLButtonElement>) => {
    const el = e.currentTarget;
    if (!el.hasPointerCapture(e.pointerId)) return;
    const box = el.parentElement!.getBoundingClientRect();
    const pos = (100 * (e.clientX - box.left)) / box.width;
    if (sideBySide(el)) {
      // In the three-column layout both handles move horizontally.
      // Preserve the same 30…70 stored range as the stacked layout.
      const center =
        axis === "x" ? 100 / 3 - 200 / box.width : 200 / 3 + 200 / box.width;
      move(ratio(50 + 2.5 * (pos - center)));
    } else
      move(
        ratio(axis === "x" ? pos : (100 * (e.clientY - box.top)) / box.height),
      );
  };
  return (
    <button
      className={"os-divider os-" + axis}
      aria-label={
        columns
          ? axis === "x"
            ? "Ajustar primeira divisão"
            : "Ajustar segunda divisão"
          : axis === "x"
            ? "Ajustar largura das páginas"
            : "Ajustar altura das páginas"
      }
      title="Arraste para ajustar · Duplo clique para centralizar"
      onPointerDown={(e) => {
        start.current = value(e.currentTarget);
        e.currentTarget.setPointerCapture(e.pointerId);
        move(start.current);
      }}
      onPointerMove={track}
      onPointerUp={(e) => {
        if (start.current !== null) save(value(e.currentTarget));
        start.current = null;
      }}
      onPointerCancel={() => {
        save(start.current ?? 50);
        start.current = null;
      }}
      onDoubleClick={() => save(50)}
      onKeyDown={(e) => {
        const d =
          axis === "x" || sideBySide(e.currentTarget)
            ? ["ArrowLeft", "ArrowRight"]
            : ["ArrowUp", "ArrowDown"];
        if (d.includes(e.key)) {
          e.preventDefault();
          save(ratio(value(e.currentTarget) + (d[0] === e.key ? -4 : 4)));
        }
      }}
    >
      <i />
    </button>
  );
}

function TilePicker({
  slot,
  apps,
  choose,
}: {
  slot: Slot;
  apps: AppLink[];
  choose: (s: Slot) => void;
}) {
  const [url, set] = useState(slot.url || ""),
    [error, warn] = useState(""),
    [origins, save] = useState<{ host: string; url: string }[]>([]);
  useEffect(() => {
    void chrome.tabs
      .query({ currentWindow: true })
      .then((t) => save(appOrigins(t, []).slice(0, 6)));
  }, []);
  function site(raw: string) {
    try {
      choose({ type: "site", url: siteAddress(raw) });
    } catch (e) {
      warn(e instanceof Error ? e.message : "Confira o endereço.");
    }
  }
  return (
    <>
      <div className="os-toolset">
        {(
          [
            "home",
            "notes",
            "tasks",
            "agenda",
            "control",
            "mail",
            "reading",
            "live",
            "chat",
            "music",
            "empty",
          ] as const
        ).map((k) => {
          const [label, Icon] = tools[k];
          return (
            <button
              key={k}
              onClick={() => choose({ type: k })}
              aria-pressed={slot.type === k}
            >
              <Icon />
              {k === "empty" ? "Deixar vazio" : label}
            </button>
          );
        })}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          site(url);
        }}
      >
        <label>
          Endereço HTTPS
          <input
            autoComplete="off"
            aria-label="Endereço HTTPS"
            value={url}
            onChange={(e) => set(e.target.value)}
            maxLength={2048}
            placeholder="https://exemplo.com"
          />
        </label>
        <small>
          O endereço fica salvo no espaço. Use um link público sem códigos de
          acesso. Os sites usam a sessão dos apps no Windows, separada das abas
          e das extensões do Chromium.
        </small>
        {error && <p role="alert">{error}</p>}
        <button className="os-strong" disabled={!url.trim()}>
          Adicionar site
        </button>
      </form>
      {origins.length > 0 && (
        <>
          <b>Início dos sites abertos</b>
          <div className="os-tags">
            {origins.map((o) => (
              <button key={o.url} onClick={() => set(o.url)}>
                {o.host}
              </button>
            ))}
          </div>
        </>
      )}
      {apps.length > 0 && (
        <>
          <b>Da barra de aplicativos</b>
          <div className="os-tags">
            {apps.map((a) => (
              <button key={a.id} onClick={() => set(a.url)}>
                <AppIcon {...a} />
                {a.name}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Board({
  state,
  p,
  toast,
  suspended,
  close,
}: {
  state: ReturnType<typeof useSpaces>;
  suspended: boolean;
  close: () => void;
} & Props) {
  const { data, modify, edit, apps } = state;
  const s = state.current!;
  const back = useSpaceReturn(state.owner!, close, toast);
  const collection = isCollection(s.id) ? s.id : undefined;
  const collectionLabel = s.id === "cinema" ? "Editar sites" : "Editar apps";
  const quick =
    s.id === "study" ? "saving" : s.id === "gaming" ? "gaming" : undefined;
  const quickLabel = quick === "gaming" ? "Modo Gaming" : "Modo Economia";
  const ordered = [
    ...["personal", ...modeOrder].flatMap((id) =>
      data!.list.filter((v) => v.id === id),
    ),
    ...data!.list.filter((v) => v.style === "custom"),
  ];
  const root = useRef<HTMLDivElement>(null),
    stage = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const [modal, open] = useState<Modal>(),
    [target, pick] = useState(0),
    [name, setName] = useState(""),
    [control, setControl] = useState(false),
    [shelf, showShelf] = useState(false),
    [tabs, setTabs] = useState(new Map<string, number>()),
    [transfer, send] = useState<Transfer>(),
    [hover, over] = useState<number>(),
    [focus, max] = useState<number>(),
    [drag, dragging] = useState<{ axis: "x" | "y"; value: number }>(),
    [notice, tell] = useState("");
  const tiles = focus === undefined ? s.order.slice(0, s.layout) : [focus];
  const columns = !!collection && tiles.length === 3;
  const selecting = transfer !== undefined;
  const pref = controlKey(state.owner!);
  const touched = useRef(false);
  useEffect(() => {
    let live = true;
    void sessionStore()
      .get(pref)
      .then((values) => {
        const visible = values[pref];
        if (
          live &&
          !touched.current &&
          typeof visible === "boolean" &&
          (!visible || window.innerWidth >= 640)
        )
          setControl(visible);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [pref]);
  function showControl(value: boolean) {
    touched.current = true;
    setControl(value);
    void sessionStore()
      .set({ [pref]: value })
      .catch(() => {});
  }
  const grid = useGrid(
    stage,
    s,
    !!modal || suspended || !!drag || selecting,
    focus,
    control && p.monitor,
    () => showControl(!control),
  );
  const saved = hasSavedLayout(s);
  const labels = new Map<string, string>();
  for (const i of tiles) {
    const url = s.slots[i].url;
    if (url)
      labels.set(
        "space-" + s.id + "-" + i,
        grid.report(i)?.host || new URL(url).host,
      );
  }
  const stop = () => {
    send(undefined);
    over(undefined);
  };
  const resumed = useRef(false);
  useLayoutEffect(() => {
    stop();
    open(undefined);
    max(undefined);
    dragging(undefined);
    showShelf(false);
    resumed.current = false;
    root.current
      ?.querySelector<HTMLElement>(".os-topbar [data-space][aria-pressed=true]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [s.id]);
  useEffect(() => {
    if (!shelf || !state.owner) return;
    const owner = state.owner;
    let live = true;
    const refresh = () =>
      void chrome.tabs
        .query({ windowId: owner })
        .then((all) => {
          if (live) setTabs(windowAddresses(all, owner));
        })
        .catch(() => {});
    refresh();
    chrome.tabs.onCreated.addListener(refresh);
    chrome.tabs.onUpdated.addListener(refresh);
    chrome.tabs.onRemoved.addListener(refresh);
    return () => {
      live = false;
      chrome.tabs.onCreated.removeListener(refresh);
      chrome.tabs.onUpdated.removeListener(refresh);
      chrome.tabs.onRemoved.removeListener(refresh);
    };
  }, [shelf, state.owner]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        modal ||
        suspended ||
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        (e.target instanceof Element &&
          e.target.closest("input,textarea,select,[contenteditable=true]"))
      )
        return;
      if (e.key === "Escape") {
        if (selecting) stop();
        else if (shelf) showShelf(false);
        else if (focus !== undefined) max(undefined);
        else return;
      } else if (
        e.altKey &&
        e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        /^Digit[1-9]$/.test(e.code)
      ) {
        const next = data!.list[Number(e.code.slice(5)) - 1];
        if (!next) return;
        activate(next.id);
      } else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  useEffect(() => {
    if (!state.owner || resumed.current) return;
    const enter = () => {
      if (document.hidden || resumed.current) return;
      resumed.current = true;
      if (s.restoreTabs && s.tabs?.length)
        void restoreSpaceTabs(state.owner!, s).catch(() =>
          toast("Confira as abas que não puderam ser reabertas."),
        );
    };
    enter();
    document.addEventListener("visibilitychange", enter);
    return () => document.removeEventListener("visibilitychange", enter);
  }, [s, state.owner]);
  useEffect(() => {
    document.title = (isPrivate ? "Anônimo · " : "") + s.name + " · Orla";
    return () => {
      document.title = isPrivate ? "Guia anônima · Orla" : "Nova aba · Orla";
    };
  }, [s.name]);
  useLayoutEffect(() => {
    if (modal) {
      dialog.current?.showModal();
      dialog.current?.querySelector("input")?.focus();
    } else {
      dialog.current?.close();
      tell("");
    }
  }, [modal]);
  const error = (e: unknown) =>
    (modal ? tell : toast)(
      e instanceof Error ? e.message : "Não foi possível salvar.",
    );
  const apply = (fn: () => Promise<unknown>) => {
    tell("");
    void fn()
      .then(() => open(undefined))
      .catch(error);
  };
  function activate(id: string) {
    if (id === s.id) {
      open(undefined);
      return;
    }
    apply(async () => {
      await controlPane({ type: "hide" }).catch(() => {});
      await modify(() => {}, id);
    });
  }
  function layout(count: Layout) {
    stop();
    max(undefined);
    apply(() => edit((v) => arrangeSpace(v, count)));
  }
  function start(i: number) {
    pick(i);
    open("edit");
  }
  function change(slot: Slot) {
    apply(() => edit((v) => assignSlot(v, target, slot)));
  }
  function saveName() {
    apply(async () => {
      const label = spaceName(name);
      const add = modal === "new",
        fresh = add ? newSpace(label) : undefined;
      await modify((d) => {
        if (
          d.list.some(
            (a) =>
              a.name.toLocaleLowerCase() === label.toLocaleLowerCase() &&
              (add || a.id !== s.id),
          )
        )
          throw Error("Este nome já está em uso.");
        if (fresh) {
          if (d.list.length >= maxSpaces)
            throw Error("Limite de " + maxSpaces + " espaços atingido.");
          d.list.push(fresh);
        } else d.list.find((a) => a.id === s.id)!.name = label;
      }, fresh?.id);
    });
  }
  function remove() {
    apply(async () => {
      const remaining = data!.list.find((o) => o.id !== s.id)!;
      await modify((d) => {
        d.list = d.list.filter((v) => v.id !== s.id);
        if (!d.list.length) throw Error("Mantenha pelo menos um espaço.");
      }, remaining.id);
      await profileOrPrivate().remove(
        [0, 1, 2, 3].flatMap((i) => [
          notesKey(s.id, i) + ":text",
          notesKey(s.id, i) + ":tasks",
        ]),
      );
    });
  }
  function place(i: number) {
    if (!transfer) return;
    const item = transfer;
    stop();
    if (item.kind === "page") {
      if (item.index !== i)
        apply(() => edit((v) => swapPlaces(v, item.index, i)));
      return;
    }
    apply(async () => {
      const tab = await chrome.tabs.get(item.id);
      if (windowAddresses([tab], state.owner!).get(item.url) !== item.id)
        throw Error("A aba mudou. Escolha o endereço novamente.");
      await edit((v) => assignSlot(v, i, { type: "site", url: item.url }));
      showShelf(false);
    });
  }
  function swap(i: number) {
    open(undefined);
    if (tiles.length === 2)
      apply(() =>
        edit((v) =>
          swapPlaces(
            v,
            i,
            tiles.find((n) => n !== i)!,
          ),
        ),
      );
    else send({ kind: "page", index: i });
  }
  const draggable = (item: Transfer) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.effectAllowed = item.kind === "page" ? "move" : "copy";
      e.dataTransfer.setData("application/x-orla-position", "1");
      send(item);
    },
    onDragEnd: stop,
  });
  const rail = visibleApps(apps, s.apps);
  const titles = {
    new: "Novo espaço",
    rename: "Editar espaço",
    remove: "Remover espaço",
    apps: "Aplicativos deste espaço",
    wall: "Papel de parede",
    edit: "Escolher página",
    spaces: "Gerenciar espaços",
    collection: collectionLabel,
    tabs: "Abas do espaço",
    actions: "Opções da página",
    restore: "Restaurar layout",
    reset: "Usar layout inicial",
  };
  const selector = (
    <>
      <div className="os-flex os-current">
        <Layers />
        <strong>{s.name}</strong>
      </div>
      <button
        className="os-new"
        onClick={() => {
          setName("");
          open("new");
        }}
        disabled={data!.list.length >= maxSpaces}
      >
        <Plus /> Novo espaço
      </button>
      <small>
        Troque de espaço com Alt + Shift + 1 a 9. Suas alterações são salvas
        automaticamente. “Salvar layout” guarda uma divisão para restaurar
        depois.
      </small>
      <button
        className="os-menu-item"
        aria-label="Abas do espaço"
        onClick={() => open("tabs")}
      >
        <PanelsTopLeft />
        Abas do espaço{s.tabs?.length ? <b>{s.tabs.length}</b> : null}
        <ChevronRight />
      </button>
      <button className="os-menu-item" onClick={() => open("apps")}>
        <SlidersHorizontal />
        Aplicativos
        <ChevronRight />
      </button>
      {collection && (
        <button className="os-menu-item" onClick={() => open("collection")}>
          <Settings2 /> {collectionLabel} <ChevronRight />
        </button>
      )}
      {p.dock && (
        <button
          className="os-menu-item"
          title="Também disponível com o botão direito em Espaços de trabalho"
          onClick={() => apply(() => controlPane({ type: "scenes" }))}
        >
          <Clapperboard /> Layouts do Player <ChevronRight />
        </button>
      )}
      <button className="os-menu-item" onClick={() => open("reset")}>
        <History />
        Usar layout inicial
        <ChevronRight />
      </button>
      <button
        className="os-menu-item"
        onClick={() => {
          setName(s.name);
          open("rename");
        }}
      >
        <Pencil />
        Editar espaço
        <ChevronRight />
      </button>
      <button
        className="os-theme"
        aria-label="Papel de parede"
        aria-description={wallpapers[s.scene]}
        onClick={() => open("wall")}
        style={{
          backgroundImage:
            "linear-gradient(0deg,#0d081ce6,transparent 94%)," + scene(s),
        }}
      >
        <span>
          <small>Papel de parede</small>
          {wallpapers[s.scene]}
        </span>
        <ChevronRight />
      </button>
    </>
  );
  const resize = (axis: "x" | "y") => (
    <Divider
      axis={axis}
      columns={columns}
      move={(value) => dragging({ axis, value })}
      save={(value) => {
        dragging(undefined);
        apply(() =>
          edit((v) => {
            v[axis] = value;
          }),
        );
      }}
    />
  );
  return (
    <div
      className={
        "os-shell" +
        (control ? " os-watching" : "") +
        (selecting ? " os-sending" : "")
      }
      ref={root}
      data-space={s.style}
    >
      <div className="os-desk">
        <div className="os-flex os-topbar">
          <div className="os-wordmark">
            <Wave />
            <strong>Orla</strong>
            <span>Espaços</span>
          </div>
          <nav aria-label="Espaços inteligentes" className="os-select">
            {ordered.map((v) => {
              const i = data!.list.indexOf(v);
              const Icon = spaceIcons[v.style];
              return (
                <button
                  key={v.id}
                  data-space={v.style}
                  aria-label={v.name}
                  title={v.name + (i < 9 ? " · Alt+Shift+" + (i + 1) : "")}
                  aria-pressed={v.id === s.id}
                  onClick={() => activate(v.id)}
                >
                  <Icon />
                  <span dir="auto">{v.name}</span>
                </button>
              );
            })}
          </nav>
          <button
            className="os-manage"
            title="Gerenciar espaços"
            aria-label="Gerenciar espaços"
            onClick={() => open("spaces")}
          >
            <SlidersHorizontal />
          </button>
          <div className="os-fill" />
          {collection && (
            <button
              className="os-edit-collection"
              title={collectionLabel}
              aria-label={collectionLabel}
              onClick={() => open("collection")}
            >
              <Settings2 />
              <span>{collectionLabel}</span>
            </button>
          )}
          {quick && !control && (
            <button
              className="os-quick"
              role="switch"
              aria-label={quickLabel}
              aria-checked={s.mode === quick}
              title={quickLabel}
              onClick={() =>
                apply(() =>
                  edit((v) => {
                    v.mode = v.mode === quick ? "standard" : quick;
                  }),
                )
              }
            >
              {quick === "gaming" ? <Gamepad2 /> : <Leaf />}
              <span>{quickLabel}</span>
              <i />
            </button>
          )}
          <button
            className="os-return"
            disabled={!back.available}
            aria-label="Voltar à aba"
            title={
              !back.available
                ? "Sem aba anterior nesta janela"
                : back.home
                  ? "Voltar à nova aba"
                  : "Voltar à aba anterior"
            }
            onClick={() => void back.goBack()}
          >
            <CornerUpLeft />
            <span>Voltar à aba</span>
          </button>
        </div>
        {shelf && (
          <div className="os-shelf">
            <div className="os-flex">
              <strong>Abas abertas</strong>
              <small>
                Arraste ou escolha uma aba e depois o destino. A aba original
                fica aberta.
              </small>
              <div className="os-fill" />
              <button
                title="Fechar lista"
                onClick={() => {
                  showShelf(false);
                  stop();
                }}
              >
                <X />
              </button>
            </div>
            {tabs.size > 0 ? (
              <div className="os-tabline">
                {[...tabs].map(([url, id]) => {
                  const item = { kind: "tab" as const, url, id };
                  return (
                    <button
                      key={id}
                      {...draggable(item)}
                      aria-pressed={
                        transfer?.kind === "tab" && transfer.id === id
                      }
                      title={url}
                      onClick={() => send(item)}
                    >
                      <GripVertical />
                      <span>{url.slice(8)}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <small>
                Nenhuma aba compatível. Use um endereço HTTPS sem parâmetros ou
                fragmentos.
              </small>
            )}
            {tabs.size > 0 && (
              <small>
                O link fica salvo no Espaço. O painel usa uma sessão separada
                das abas.
              </small>
            )}
          </div>
        )}
        <div
          className={
            "os-stage os-stage-" + tiles.length + (columns ? " os-columns" : "")
          }
          ref={stage}
          style={
            {
              "--x": (drag?.axis === "x" ? drag.value : s.x) + "%",
              "--y": (drag?.axis === "y" ? drag.value : s.y) + "%",
            } as CSSProperties
          }
        >
          {tiles.map((i) => {
            const slot = s.slots[i],
              [title, Icon] = tools[slot.type],
              report = grid.report(i);
            const address = slot.url && new URL(slot.url).host;
            const label = report?.host || address || title;
            const known = address ? collectionSite(label) : undefined;
            const kind = address ? serviceFor(label) : slot.type;
            return (
              <section
                className={"os-cell" + (hover === i ? " os-drop" : "")}
                key={s.id + ":" + i}
                aria-label={label}
                data-cell={i}
                onDragOver={(e) => {
                  if (
                    !transfer ||
                    !e.dataTransfer.types.includes(
                      "application/x-orla-position",
                    )
                  )
                    return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect =
                    transfer.kind === "tab" ? "copy" : "move";
                  over(i);
                }}
                onDrop={(e) => {
                  if (
                    !transfer ||
                    !e.dataTransfer.types.includes(
                      "application/x-orla-position",
                    )
                  )
                    return;
                  e.preventDefault();
                  place(i);
                }}
              >
                <div className="os-flex os-cellbar">
                  {tiles.length > 1 && (
                    <button
                      className="os-grip"
                      title="Trocar de posição"
                      {...draggable({ kind: "page", index: i })}
                      onClick={() => swap(i)}
                    >
                      <GripVertical />
                    </button>
                  )}
                  <button
                    className="os-page-label"
                    title="Escolher página"
                    onClick={() => start(i)}
                  >
                    {known ? (
                      <SiteMark site={known} />
                    ) : kind &&
                      ["live", "music", "mail", "chat"].includes(kind) ? (
                      <ServiceIcon kind={kind} />
                    ) : (
                      <Icon />
                    )}
                    <span dir="auto" title={label}>
                      {known?.name ?? label}
                    </span>
                  </button>
                  {slot.url && (
                    <>
                      <button
                        title={
                          report?.subview
                            ? "Fechar visualização e voltar ao site"
                            : "Voltar no site"
                        }
                        disabled={!report?.canBack}
                        onClick={() => grid.control(i, "back")}
                      >
                        <ArrowLeft />
                      </button>
                      <button
                        title="Recarregar site"
                        onClick={() => grid.control(i, "reload")}
                      >
                        <RotateCw />
                      </button>
                    </>
                  )}
                  {s.layout > 1 && (
                    <button
                      title={
                        focus === undefined
                          ? "Maximizar página"
                          : "Restaurar divisão"
                      }
                      onClick={() => max(focus === undefined ? i : undefined)}
                    >
                      {focus === undefined ? <Maximize2 /> : <Minimize2 />}
                    </button>
                  )}
                  <button
                    title="Opções da página"
                    onClick={() => {
                      pick(i);
                      open("actions");
                    }}
                  >
                    <MoreHorizontal />
                  </button>
                </div>
                {selecting && (
                  <button className="os-dropzone" onClick={() => place(i)}>
                    <ArrowRightLeft />
                    {transfer.kind === "page" && transfer.index === i
                      ? "Cancelar"
                      : (transfer.kind === "page"
                          ? "Trocar com "
                          : "Colocar em ") + label}
                  </button>
                )}
                <div className="os-slot" data-web={slot.url ? i : undefined}>
                  {slot.type === "home" ? (
                    <SpaceHome p={p} space={s} toast={toast} />
                  ) : slot.type === "control" ? (
                    <OrlaControl p={p} />
                  ) : slot.type === "agenda" ? (
                    <Calendar />
                  ) : slot.type === "notes" || slot.type === "tasks" ? (
                    <SpaceNotes
                      key={slot.type}
                      index={i}
                      space={s}
                      tasks={slot.type === "tasks"}
                    />
                  ) : slot.type === "site" ? (
                    report?.shared ? (
                      <div className="os-placeholder">
                        <MessagesSquare />
                        <strong>WhatsApp em uso no Orla</strong>
                        <small>
                          Recolha o WhatsApp na barra lateral para continuar
                          aqui, na mesma conversa.
                        </small>
                      </div>
                    ) : (
                      <div className="os-placeholder">
                        <Globe />
                        <strong>{address}</strong>
                        <small>
                          {grid.error ||
                            (report?.error || report?.type === "error"
                              ? "Não foi possível carregar este site."
                              : report?.type === "hidden"
                                ? "O site pediu para fechar."
                                : report?.loading === false
                                  ? "Site no painel do Windows"
                                  : "Abrindo site…")}
                        </small>
                        <button
                          className="os-neutral"
                          onClick={() => grid.control(i, "home")}
                        >
                          Tentar novamente
                        </button>
                        <button
                          className="os-neutral"
                          onClick={() =>
                            void chrome.tabs.create({ url: slot.url })
                          }
                        >
                          Abrir em aba comum <ArrowUpRight />
                        </button>
                      </div>
                    )
                  ) : slot.type !== "empty" ? (
                    <SpaceStarter
                      type={slot.type}
                      position={s.id + ":" + i}
                      scene={s.scene}
                      edit={() => start(i)}
                      save={(url) =>
                        apply(() =>
                          edit((v) => assignSlot(v, i, { type: "site", url })),
                        )
                      }
                    />
                  ) : (
                    <div className="os-placeholder">
                      <button className="os-add-tile" onClick={() => start(i)}>
                        <Plus />
                        Escolher página
                      </button>
                      <small>Site, anotações ou ferramenta</small>
                    </div>
                  )}
                </div>
              </section>
            );
          })}
          {tiles.length > 1 && resize("x")}
          {tiles.length > 1 && resize("y")}
        </div>
        <div
          className="os-footer"
          role="group"
          aria-label="Ferramentas do espaço"
        >
          <button
            title="Início"
            aria-label="Início"
            onClick={() => void back.goHome().catch(close)}
          >
            <House />
          </button>
          <button
            className="os-state"
            title="Configurar espaço"
            onClick={() => open("spaces")}
          >
            <Layers />
            {tiles.length === 1 ? "1 página" : tiles.length + " páginas"}
            <span>
              {" "}
              · {isPrivate ? "Sessão anônima" : "Espaços inteligentes"}
            </span>
          </button>
          <div className="os-fill" />
          <div className="os-layout" role="group" aria-label="Layout">
            {layouts.map((n, j) => {
              const Icon = [Square, Columns2, Three, Grid2x2][j];
              return (
                <button
                  key={n}
                  aria-label={layoutLabels[j]}
                  title={layoutLabels[j]}
                  aria-pressed={s.layout === n}
                  onClick={() => layout(n)}
                >
                  <Icon />
                </button>
              );
            })}
          </div>
          {!control && (
            <button
              className="os-gauge"
              title="Abrir Orla Control"
              aria-label="Abrir Orla Control"
              onClick={() => showControl(true)}
            >
              <Gauge />
              <span>Orla Control</span>
            </button>
          )}
          {selecting ? (
            <button onClick={stop}>
              <X />
              Cancelar
            </button>
          ) : (
            <>
              <button
                aria-label="Abas abertas"
                title="Trazer uma aba para a grade"
                aria-pressed={shelf}
                onClick={() => showShelf(!shelf)}
              >
                <PanelsTopLeft />
                <span>Abas abertas</span>
              </button>
              {tiles.length > 1 && (
                <button
                  aria-label="Trocar"
                  title="Trocar duas páginas"
                  onClick={() => swap(tiles[0])}
                >
                  <ArrowRightLeft />
                  <span>Trocar</span>
                </button>
              )}
              {s.saved && !saved && (
                <button
                  title="Restaurar layout"
                  aria-label="Restaurar layout"
                  onClick={() => open("restore")}
                >
                  <History />
                </button>
              )}
              <button
                disabled={saved}
                className="os-save"
                title={saved ? "Layout salvo" : "Salvar layout"}
                aria-label={saved ? "Layout salvo" : "Salvar layout"}
                onClick={() =>
                  apply(() =>
                    edit((v) => {
                      v.saved = arrangement(v);
                    }),
                  )
                }
              >
                {saved ? <CloudCheck /> : <Save />}
                <span>{saved ? "Layout salvo" : "Salvar layout"}</span>
              </button>
            </>
          )}
        </div>
      </div>
      {control && (
        <aside className="os-control-side" aria-label="Desempenho">
          <OrlaControl
            p={p}
            close={() => showControl(false)}
            board={{
              spaceId: s.id,
              mode: s.mode,
              usage: grid.usage,
              labels,
              set: (next) =>
                edit((v) => {
                  v.mode = next;
                }),
            }}
          />
        </aside>
      )}
      <dialog
        className="os-modal"
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          open(undefined);
        }}
        aria-label={modal ? titles[modal] : undefined}
      >
        {modal && (
          <>
            <div className="os-flex os-heading">
              <strong>{titles[modal]}</strong>
              <button aria-label="Fechar" onClick={() => open(undefined)}>
                <X />
              </button>
            </div>
            {modal === "spaces" ? (
              selector
            ) : modal === "collection" && collection ? (
              <CollectionEditor
                kind={collection}
                space={s}
                apps={apps}
                save={(urls) => {
                  stop();
                  max(undefined);
                  apply(() => edit((v) => configureSites(v, urls)));
                }}
              />
            ) : modal === "edit" ? (
              <TilePicker apps={rail} slot={s.slots[target]} choose={change} />
            ) : modal === "actions" ? (
              <div className="os-action-list">
                <button onClick={() => start(target)}>
                  <Settings2 />
                  Alterar página
                </button>
                {tiles.length > 1 && (
                  <button onClick={() => swap(target)}>
                    <ArrowRightLeft />
                    Trocar de posição
                  </button>
                )}
                {s.slots[target]?.url && (
                  <button
                    onClick={() => {
                      open(undefined);
                      requestAnimationFrame(() => grid.control(target, "home"));
                    }}
                  >
                    <House />
                    Início do site
                  </button>
                )}
                <button onClick={() => change({ type: "empty" })}>
                  <X />
                  Remover da grade
                </button>
              </div>
            ) : modal === "reset" ? (
              <>
                <p>
                  Usar a divisão inicial em {s.name}? As páginas atuais sairão
                  da grade. O layout salvo, as notas, as tarefas e as abas
                  comuns serão preservados.
                </p>
                <button
                  className="os-strong"
                  onClick={() => {
                    max(undefined);
                    apply(() =>
                      edit((v) => {
                        const defaults = defaultsForSpaces().list;
                        Object.assign(
                          v,
                          arrangement(
                            defaults.find((d) => d.id === v.id) ?? defaults[0],
                          ),
                        );
                      }),
                    );
                  }}
                >
                  Usar layout inicial
                </button>
              </>
            ) : modal === "restore" ? (
              <>
                <p>
                  Voltar à última divisão salva em {s.name}? Os sites e posições
                  atuais serão substituídos. Suas tarefas, anotações e abas
                  comuns serão preservadas.
                </p>
                <button
                  className="os-strong"
                  onClick={() => {
                    max(undefined);
                    apply(() =>
                      edit((v) => {
                        if (!v.saved)
                          throw Error("O layout salvo não está disponível.");
                        Object.assign(v, arrangement(v.saved));
                      }),
                    );
                  }}
                >
                  Restaurar
                </button>
              </>
            ) : modal === "wall" ? (
              <div className="os-walls">
                {Object.entries(wallpapers).map(([k, label]) => (
                  <button
                    key={k}
                    aria-pressed={s.scene === +k}
                    onClick={() =>
                      apply(() =>
                        edit((v) => {
                          v.scene = +k;
                        }),
                      )
                    }
                  >
                    <i
                      style={{ backgroundImage: "url(" + images[+k] + ".png)" }}
                    />
                    {label}
                  </button>
                ))}
              </div>
            ) : modal === "tabs" ? (
              <SpaceTabs
                space={s}
                owner={state.owner!}
                edit={edit}
                done={() => open(undefined)}
              />
            ) : modal === "apps" ? (
              <>
                <small>
                  Escolha os ícones da barra. As contas dos aplicativos são
                  compartilhadas pelos espaços deste perfil.
                </small>
                <div className="os-picks">
                  {apps.map((app) => {
                    const on = rail.some((x) => x.id === app.id);
                    return (
                      <button
                        key={app.id}
                        aria-pressed={on}
                        onClick={() =>
                          void edit((v) => {
                            const ids = visibleApps(apps, v.apps).map(
                              (x) => x.id,
                            );
                            v.apps = ids.includes(app.id)
                              ? ids.filter((id) => id !== app.id)
                              : [...ids, app.id];
                          }).catch(error)
                        }
                      >
                        <AppIcon {...app} />
                        <span>{app.name}</span>
                        {on && <Check />}
                      </button>
                    );
                  })}
                </div>
                <button
                  className="os-neutral"
                  onClick={() =>
                    apply(() =>
                      edit((v) => {
                        delete v.apps;
                      }),
                    )
                  }
                >
                  Usar todos os apps da barra
                </button>
                <button className="os-strong" onClick={() => open(undefined)}>
                  Concluir
                </button>
              </>
            ) : modal === "remove" ? (
              <>
                <p>
                  Remover “{s.name}” e as anotações, tarefas e endereços deste
                  espaço? As abas comuns permanecerão abertas.
                </p>
                <button className="os-strong" onClick={remove}>
                  Confirmar remoção
                </button>
              </>
            ) : (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveName();
                  }}
                >
                  <label>
                    Nome do espaço
                    <input
                      required
                      value={name}
                      maxLength={32}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <button className="os-strong" disabled={!name.trim()}>
                    {modal === "new" ? "Criar espaço" : "Salvar"}
                  </button>
                </form>
                {modal === "rename" && s.style === "custom" && (
                  <button className="os-remove" onClick={() => open("remove")}>
                    <Trash2 />
                    Remover espaço
                  </button>
                )}
              </>
            )}
            {notice && <p role="alert">{notice}</p>}
          </>
        )}
      </dialog>
    </div>
  );
}

export function SpacesBoard(
  props: Props & { close: () => void; suspended: boolean },
) {
  const state = useSpaces(props.toast);
  return state.current ? (
    <Board key={state.owner} state={state} {...props} />
  ) : (
    <div className="os-placeholder">
      Abrindo espaços…<button onClick={props.close}>Voltar ao início</button>
    </div>
  );
}
