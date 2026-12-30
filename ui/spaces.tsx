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
  PanelLeftClose,
  PanelLeftOpen,
  Columns2,
  Grid2x2,
  Square,
  NotebookPen,
  Gauge,
  CalendarDays,
  ListChecks,
  Globe,
  Trash2,
  Image,
  ArrowUpRight,
  Pencil,
  SlidersHorizontal,
} from "lucide-react";
import { getApps, type AppLink, appOrigins } from "../core/apps";
import {
  readSpaces,
  editSpaces,
  spaceName,
  arrangeSpace,
  ratio,
  spacesKey,
  activeKey,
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
import { SpaceStarter, starters } from "./space-starters";
import { useGrid } from "./space-grid";
import { OrlaControl } from "./orla-control";
import { AppIcon } from "./glyphs";
import { SpaceTabs } from "./space-tabs";
import { restoreSpaceTabs } from "../core/space-tabs";
import { PanelsTopLeft } from "lucide-react";
import { controlPane } from "../core/pane-api";

const spaceIcons = {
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
  notes: ["Anotações", NotebookPen],
  agenda: ["Calendário", CalendarDays],
  control: ["Orla Control", Gauge],
  empty: ["Escolher página", Plus],
};
const layouts = [1, 2, 4] as const;
const scene = (s: Space) => "url(" + images[s.scene] + ".png)";
type Modal =
  "new" | "rename" | "remove" | "apps" | "wall" | "edit" | "spaces" | "tabs";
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
          .set({ [key]: current.id })
          .catch(() => {});
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [current?.id, owner]);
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
        await sessionStore().set({ [activeKey(owner)]: activate });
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
  move,
  save,
}: {
  axis: "x" | "y";
  move: (n: number) => void;
  save: (n: number) => void;
}) {
  const start = useRef<number | null>(null);
  const value = (el: HTMLElement) =>
    parseInt(el.parentElement!.style.getPropertyValue("--" + axis)) || 50;
  const track = (e: PointerEvent<HTMLButtonElement>) => {
    const el = e.currentTarget;
    if (!el.hasPointerCapture(e.pointerId)) return;
    const box = el.parentElement!.getBoundingClientRect();
    move(
      ratio(
        100 *
          (axis === "x"
            ? (e.clientX - box.left) / box.width
            : (e.clientY - box.top) / box.height),
      ),
    );
  };
  return (
    <button
      className={"os-divider os-" + axis}
      aria-label={
        axis === "x"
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
          axis === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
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
  const root = useRef<HTMLDivElement>(null),
    stage = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const [modal, open] = useState<Modal>(),
    [target, pick] = useState(0),
    [name, setName] = useState(""),
    [compact, collapse] = useState(false),
    [focus, max] = useState<number>(),
    [drag, dragging] = useState<{ axis: "x" | "y"; value: number }>(),
    [notice, tell] = useState("");
  const tiles = focus === undefined ? s.order.slice(0, s.layout) : [focus];
  const grid = useGrid(stage, s, !!modal || suspended || !!drag, focus);
  const resumed = useRef(false);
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
          if (d.list.length >= 12)
            throw Error("Limite de 12 espaços atingido.");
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
  function switchPlaces(i: number) {
    apply(() =>
      edit((v) => {
        const j = v.order.indexOf(i),
          next = (j + 1) % v.layout;
        [v.order[j], v.order[next]] = [v.order[next], v.order[j]];
      }),
    );
  }
  const rail = visibleApps(apps, s.apps);
  const titles = {
    new: "Novo espaço",
    rename: "Editar espaço",
    remove: "Remover espaço",
    apps: "Aplicativos deste espaço",
    wall: "Papel de parede",
    edit: "Escolher página",
    spaces: "Espaços",
    tabs: "Abas do espaço",
  };
  const selector = (
    <>
      <div className="os-select">
        {data!.list.map((v) => {
          const Icon = spaceIcons[v.style];
          return (
            <button
              key={v.id}
              data-space={v.style}
              aria-pressed={s.id === v.id}
              onClick={() => activate(v.id)}
            >
              <i>
                <Icon />
              </i>
              <span>{v.name}</span>
              {v.id === s.id && <Check />}
            </button>
          );
        })}
      </div>
      <button
        className="os-new"
        onClick={() => {
          setName("");
          open("new");
        }}
        disabled={data!.list.length >= 12}
      >
        <Plus /> Novo espaço
      </button>
      <div className="os-layout">
        <div className="os-flex">
          <strong>Layout</strong>
          <small>{s.layout === 1 ? "1 página" : s.layout + " páginas"}</small>
        </div>
        <div className="os-flex">
          {layouts.map((n, j) => {
            const Icon = [Square, Columns2, Grid2x2][j];
            return (
              <button
                key={n}
                aria-label={["Uma página", "Duas páginas", "Quatro páginas"][j]}
                title={["Uma página", "Duas páginas", "Quatro páginas"][j]}
                aria-pressed={s.layout === n}
                onClick={() => layout(n)}
              >
                <Icon />
              </button>
            );
          })}
        </div>
      </div>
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
      className={"os-shell" + (compact ? " os-compact" : "")}
      ref={root}
      data-space={s.style}
    >
      <aside className="os-list" aria-label="Espaços de trabalho">
        <div className="os-flex os-heading">
          <strong>Espaços</strong>
          <button title="Recolher espaços" onClick={() => collapse(true)}>
            <PanelLeftClose />
          </button>
        </div>
        {isPrivate && <small>Sessão anônima · Temporário</small>}
        {selector}
      </aside>
      <div className="os-desk">
        <div className="os-flex os-topbar">
          <button
            className="os-open"
            aria-label="Mostrar espaços"
            onClick={() => {
              if (root.current!.clientWidth < 800) open("spaces");
              else collapse(false);
            }}
          >
            <PanelLeftOpen />
            <span>{s.name}</span>
          </button>
          <button title="Voltar à nova aba" onClick={close}>
            <ArrowLeft /> Início
          </button>
          <div className="os-fill" />
          <button title="Papel de parede" onClick={() => open("wall")}>
            <Image />
            <span>{wallpapers[s.scene]}</span>
          </button>
          <button
            title="Abrir Orla Control"
            onClick={() =>
              void controlPane({ type: "control" }).catch(() =>
                toast("Ative a barra no Orla."),
              )
            }
          >
            <Gauge /> Orla Control
          </button>
        </div>
        <div
          className={"os-stage os-stage-" + tiles.length}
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
            return (
              <section
                className="os-cell"
                key={i}
                aria-label={label}
                data-cell={i}
              >
                <div className="os-flex os-cellbar">
                  <button
                    className="os-page-label"
                    title="Escolher página"
                    onClick={() => start(i)}
                  >
                    <Icon />
                    <span dir="auto">{label}</span>
                  </button>
                  {slot.url && (
                    <>
                      <button
                        title="Voltar no site"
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
                  <button title="Alterar página" onClick={() => start(i)}>
                    <Settings2 />
                  </button>
                  {tiles.length > 1 && (
                    <button
                      title="Trocar de posição"
                      onClick={() => switchPlaces(i)}
                    >
                      <ArrowRightLeft />
                    </button>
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
                </div>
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
                  ) : slot.type !== "empty" ? (
                    <SpaceStarter
                      type={slot.type}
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
      </div>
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
            ) : modal === "edit" ? (
              <TilePicker apps={rail} slot={s.slots[target]} choose={change} />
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
    <Board
      key={state.owner + ":" + state.current.id}
      state={state}
      {...props}
    />
  ) : (
    <div className="os-placeholder">
      Abrindo espaços…<button onClick={props.close}>Voltar ao início</button>
    </div>
  );
}
