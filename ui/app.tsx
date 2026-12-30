import { useState, useRef, useEffect, type CSSProperties } from "react";
import { isPrivate } from "../core/context";
import { createRoot } from "react-dom/client";
import {
  Search,
  ArrowUpRight,
  ShieldCheck,
  ShieldAlert,
  Plus,
  SlidersHorizontal,
  X,
  ChevronLeft,
  ChevronRight,
  PanelLeft,
  Command,
  Settings,
  MoreHorizontal,
  Trash2,
  ArrowLeft,
  Image as Picture,
  Palette,
  Check,
  Clock,
  KeyRound,
  Gauge,
  Puzzle,
  Bookmark,
  Keyboard,
  Sun,
  Layers,
  Globe,
  PawPrint,
} from "lucide-react";
import {
  change,
  scenes,
  validLink,
  destination,
  type Link,
} from "../core/settings";
import { strip } from "../shields/params";
import { usePrefs, launch, Submit, type Props } from "./common";
import { Options, Performance, Privacy, Clear, Inventory } from "./options";
import { Permissions } from "./permissions";
import { Controls } from "./controls";
import { localActions, keyOf, label, safeRules } from "../core/customize";
import { Panel } from "./panel";
import { Dock, AppsManager, Embedded } from "./dock";
import { controlPane } from "../core/pane-api";
import { Wave } from "./glyphs";
import { Vault } from "./vault";
import { useAmbience } from "./ambience";
import { Appearance, WeatherButton } from "./appearance";
import { CompanionView } from "./companion";
import { CompanionEditor } from "./companion-editor";
const sidebar = location.pathname === "/panel.html";
if (isPrivate && location.pathname === "/index.html")
  document.title = "Guia anônima · Orla";
const rail = location.pathname === "/rail.html";
const editorPages = ["appearance", "weather", "wallpapers"];
const isPage = (s: string) =>
  Object.hasOwn(localActions, s) ||
  s === "apps" ||
  s === "companion" ||
  editorPages.includes(s);
const titles: Record<string, string> = {
  companion: "Meu Muse",
  appearance: "Editar tema",
  weather: "Previsão do tempo",
  wallpapers: "Papel de parede",
  controls: "Atalhos, gestos e CSS",
  apps: "Barra de aplicativos",
  options: "Personalizar",
  privacy: "Privacidade",
  permissions: "Permissões por site",
  vault: "Cofre de senhas",
  performance: "Desempenho",
  extensions: "Extensões",
  clear: "Limpar dados",
  panel: "Meu espaço",
  commands: "Comandos",
  edit: "Atalho",
};
const pages: Record<string, (props: Props) => React.ReactElement> = {
  companion: CompanionEditor,
  controls: Controls,
  apps: AppsManager,
  options: Options,
  privacy: Privacy,
  permissions: Permissions,
  vault: Vault,
  performance: Performance,
  clear: Clear,
  extensions: Inventory,
  panel: Panel,
};
const isMac = navigator.platform.startsWith("Mac");
function Time({ format, stamp }: { format: boolean; stamp: number }) {
  const now = new Date(stamp);
  const value = now.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: !format,
  });
  return (
    <div className="clock">
      <time>
        {value.split(" ")[0]}
        <small>{value.split(" ")[1]}</small>
      </time>
      <div>
        {now.toLocaleDateString("pt-BR", {
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
      </div>
    </div>
  );
}
function Tile({ link: l }: { link: Link }) {
  if (l.icon === "wiki") return <span className="wiki">W</span>;
  if (l.icon === "youtube")
    return (
      <svg viewBox="0 0 36 36">
        <rect x="1" y="6" width="34" height="24" rx="7" fill="#ff0033" />
        <path d="M15 12L25 18L15 24Z" fill="white" />
      </svg>
    );
  if (l.icon === "gmail")
    return (
      <svg viewBox="0 0 36 36">
        <path fill="#4285f4" d="M2 12L8 15V30H4Q2 30 2 28" />
        <path fill="#34a853" d="M34 12L28 15V30H32Q34 30 34 28" />
        <path fill="#ea4335" d="M8 6L18 14L28 6V14L18 22L8 14" />
        <path fill="#fbbc04" d="M28 6Q34 3 34 9V13L28 17" />
        <path fill="#c5221f" d="M8 6Q2 3 2 9V13L8 17" />
      </svg>
    );
  if (l.icon === "github")
    return (
      <svg className="gh-icon" fill="#17191e" viewBox="0 0 24 24">
        <path d="M12 .7A11.5 11.5 0 0 0 8.4 23c.58.11.8-.25.8-.56v-2.2c-3.26.7-3.94-1.4-3.94-1.4-.53-1.32-1.3-1.68-1.3-1.68-1.07-.72.08-.7.08-.7 1.19.08 1.8 1.21 1.8 1.21 1.04 1.8 2.74 1.28 3.41.98.1-.76.4-1.28.74-1.58-2.6-.3-5.33-1.28-5.33-5.8 0-1.29.46-2.35 1.2-3.17-.12-.3-.52-1.49.12-3.1 0 0 .98-.32 3.2 1.2a11.2 11.2 0 0 1 5.84 0c2.22-1.52 3.2-1.2 3.2-1.2.64 1.61.24 2.8.12 3.1.74.82 1.2 1.88 1.2 3.17 0 4.54-2.74 5.5-5.35 5.8.42.37.8 1.09.8 2.18v3.19c0 .32.21.68.8.56A11.5 11.5 0 0 0 12 .7Z" />
      </svg>
    );
  if (l.icon === "reddit")
    return (
      <svg viewBox="0 0 36 36">
        <circle cx="18" cy="18" r="17" fill="#ff4500" />
        <g fill="white">
          <ellipse cx="18" cy="21" rx="11" ry="8" />
          <circle cx="8" cy="18" r="3.5" />
          <circle cx="28" cy="18" r="3.5" />
          <circle cx="26" cy="9" r="2.5" />
          <path
            d="M18 14L20 7L25 9"
            stroke="white"
            strokeWidth="1.6"
            fill="none"
          />
        </g>
        <g fill="#ff4500">
          <circle cx="13.5" cy="20" r="2" />
          <circle cx="22.5" cy="20" r="2" />
          <path d="M13 24Q18 26 23 24Q18 30 13 24" />
        </g>
      </svg>
    );
  return <strong>{l.title[0].toUpperCase()}</strong>;
}
function App() {
  const p = usePrefs();
  const view = useAmbience(p, !rail && !sidebar);
  const photo = p.sceneMode === "photo" && view.photo;
  const [page, go] = useState(
      sidebar
        ? "panel"
        : isPage(location.hash.slice(1))
          ? location.hash.slice(1)
          : "",
    ),
    [past, prev] = useState<string[]>([]);
  const [msg, notice] = useState(""),
    [q, query] = useState(""),
    [index, editIndex] = useState(-1),
    [warning, warn] = useState(""),
    [selected, select] = useState(0);
  const timer = useRef(0),
    input = useRef<HTMLInputElement>(null),
    modal = useRef<HTMLDialogElement>(null);
  const show = (v: string) => {
    if (page === v) return;
    prev((a) => [...a, page]);
    go(v);
    query("");
    select(0);
  };
  const close = () => {
    if (!sidebar && !rail && isPage(location.hash.slice(1)))
      history.replaceState(null, "", location.pathname);
    go(sidebar ? "panel" : "");
    prev([]);
    query("");
    select(0);
  };
  const back = () => {
    go(past.at(-1) || "");
    prev(past.slice(0, -1));
  };
  const toast = (text: string) => {
    clearTimeout(timer.current);
    notice(text);
    timer.current = window.setTimeout(() => notice(""), 3500);
  };
  const edit = (i: number) => {
    editIndex(i);
    show("edit");
  };
  const link = p.links[index],
    Page = pages[page];
  const open = !!page && (!sidebar || page !== "panel");
  const props = { p, show, toast, dismiss: close };
  const scene = (n: number) =>
    change({
      scene: (view.scene + n + scenes.length) % scenes.length,
      sceneMode: "fixed",
    });
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.repeat) return;
      const shortcut = keyOf(e);
      const target =
        shortcut && Object.entries(p.keys).find(([, v]) => v === shortcut)?.[0];
      if (target && Object.hasOwn(localActions, target)) {
        e.preventDefault();
        show(target);
      }
      if (e.key === "Escape" && !page) {
        query("");
        input.current?.blur();
      }
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [page, p.keys]);
  useEffect(() => {
    if (open) {
      modal.current?.showModal();
      modal.current
        ?.querySelector<HTMLInputElement>(
          "input:not([hidden]):not([type=file])",
        )
        ?.focus({ preventScroll: true });
    } else modal.current?.close();
  }, [open, page]);
  useEffect(() => {
    const read = async () => {
      const info = await chrome.storage.local.get([
        "policyError",
        "cleanupError",
      ]);
      warn([info.cleanupError, info.policyError].filter(Boolean).join(" "));
    };
    void read();
    const changed = (d: Record<string, chrome.storage.StorageChange>) => {
      if (d.policyError || d.cleanupError) void read();
    };
    chrome.storage.local.onChanged.addListener(changed);
    return () => chrome.storage.local.onChanged.removeListener(changed);
  }, []);
  useEffect(() => {
    if (sidebar) return;
    const navigate = () => {
      const id = location.hash.slice(1);
      if (isPage(id)) {
        prev([]);
        go(id);
        query("");
        select(0);
      }
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  const commands = [
    { title: "Editar tema", icon: Palette, fn: () => show("appearance") },
    {
      title: "Trocar papel de parede",
      icon: Picture,
      fn: () => show("wallpapers"),
    },
    { title: "Previsão do tempo", icon: Sun, fn: () => show("weather") },
    {
      title: "Meu Muse · mascote e IA",
      icon: PawPrint,
      fn: () => show("companion"),
    },
    { title: "Abrir painel de abas", icon: PanelLeft, fn: () => show("panel") },
    { title: "Barra de aplicativos", icon: Layers, fn: () => show("apps") },
    {
      title: "Privacidade e filtros",
      icon: ShieldCheck,
      fn: () => show("privacy"),
    },
    { title: "Cofre de senhas", icon: KeyRound, fn: () => show("vault") },
    {
      title: "Desempenho e suspensão",
      icon: Gauge,
      fn: () => show("performance"),
    },
    {
      title: "Personalizar a nova aba",
      icon: SlidersHorizontal,
      fn: () => show("options"),
    },
    {
      title: "Gerenciar extensões",
      icon: Puzzle,
      fn: () => show("extensions"),
    },
    {
      title: "Favoritos",
      icon: Bookmark,
      fn: () => launch("chrome://bookmarks/"),
    },
    { title: "Histórico", icon: Clock, fn: () => launch("chrome://history/") },
    {
      title: "Limpar dados de navegação",
      icon: Trash2,
      fn: () => show("clear"),
    },
    {
      title: "Configurar atalhos",
      icon: Keyboard,
      fn: () => show("controls"),
    },
    {
      title: "Configurações do navegador",
      icon: Settings,
      fn: () => launch("chrome://settings/"),
    },
  ].filter((x) =>
    x.title
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .includes(
        q
          .normalize("NFD")
          .replace(/\p{Diacritic}/gu, "")
          .toLowerCase(),
      ),
  );
  return (
    <div
      className={
        "root theme-" +
        p.theme +
        (sidebar ? " sidebar" : "") +
        (photo ? " sakura custom-wall" : scenes[view.scene].style) +
        (rail ? " rail-only" : "")
      }
      data-tone={view.tone}
      style={
        {
          ...view.variables,
          ...safeRules(p.css),
        } as CSSProperties
      }
    >
      {(p.dock || rail || sidebar) && (
        <Dock {...props} rail={rail} sidebar={sidebar} suspended={open} />
      )}
      {rail ? null : sidebar ? (
        <div className="body">
          <div className="brand">
            <img src="mark.svg" />
            Orla
          </div>
          <Panel {...props} />
        </div>
      ) : (
        <div className="home-canvas">
          <div
            className={"scenery scene" + view.scene}
            style={
              photo ? { backgroundImage: "url(" + photo + ")" } : undefined
            }
          />
          <header>
            <button
              className="brand"
              onClick={() =>
                p.dock
                  ? void controlPane({ type: "panel" }).catch(() =>
                      show("panel"),
                    )
                  : show("panel")
              }
              title="Meu espaço"
            >
              <Wave />
              Orla
                {isPrivate && <span className="private-badge" title="O histórico e os dados da sessão são descartados ao fechar todas as janelas anônimas. Os arquivos salvos e os favoritos permanecem.">Anônima</span>}
            </button>
            <nav>
              <span id="orla-home-tools" />
              <WeatherButton view={view} open={() => show("weather")} />
              <button
                className="glass protect"
                aria-label={
                  warning
                    ? "Verificar proteção"
                    : p.adBlock
                      ? "Proteção ativa"
                      : "Bloqueador pausado"
                }
                onClick={() => show("privacy")}
                title={warning || "Privacidade"}
              >
                {warning || !p.adBlock ? <ShieldAlert /> : <ShieldCheck />}
                <span>
                  {warning
                    ? "Verificar proteção"
                    : p.adBlock
                      ? "Proteção ativa"
                      : "Bloqueador pausado"}
                </span>
              </button>
              {!p.dock && (
                <button
                  aria-label="Painel de abas"
                  className="glass icon"
                  title="Painel de abas"
                  onClick={() => show("panel")}
                >
                  <PanelLeft />
                </button>
              )}
              <button
                aria-label="Abrir comandos"
                className="glass icon"
                title="Comandos"
                onClick={() => show("commands")}
              >
                <Command />
              </button>
            </nav>
          </header>
          <main>
            {p.clock && <Time format={p.format24} stamp={view.now} />}
            <form
              className="search"
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  const url = strip(
                    destination(input.current!.value, p.engine),
                  );
                  if (url) location.assign(url);
                } catch (e) {
                  toast((e as Error).message);
                }
              }}
            >
              <Search size={23} />
              <input
                type="text"
                aria-label="Pesquisar ou digitar endereço"
                ref={input}
                placeholder={
                  photo || scenes[view.scene].style
                    ? "Pesquisar na web"
                    : "Pesquise ou digite um endereço"
                }
                autoComplete="off"
                spellCheck={false}
                required
              />
              <button
                className="search-commands"
                aria-label="Comandos da nova aba"
                title="Comandos"
                type="button"
                onClick={() => show("commands")}
              >
                <Command aria-hidden="true" />
                <kbd>
                  {p.keys.commands ? label(p.keys.commands, isMac) : "Comandos"}
                </kbd>
              </button>
              <button className="enter" type="submit" aria-label="Ir">
                <ArrowUpRight size={19} />
              </button>
            </form>
            {p.showLinks && (
              <section className="shortcuts">
                {p.links.map((l, i) => (
                  <div className="link" key={i}>
                    <a
                      href={l.url}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        edit(i);
                      }}
                    >
                      <i>
                        <Tile link={l} />
                      </i>
                      <span>{l.title}</span>
                    </a>
                    <button
                      className="edit"
                      aria-label={"Editar " + l.title}
                      onClick={() => edit(i)}
                    >
                      <MoreHorizontal size={14} />
                    </button>
                  </div>
                ))}
                {p.links.length < 8 && (
                  <button className="link more" onClick={() => edit(-1)}>
                    <i>
                      <Plus size={25} />
                    </i>
                    <span>Adicionar</span>
                  </button>
                )}
              </section>
            )}
          </main>
          <CompanionView {...props} view={view} modal={open} />
          <footer>
            <div className="caption">
              <button
                className="wall-shortcut"
                aria-label="Trocar papel de parede"
                title="Trocar papel de parede"
                onClick={() => show("wallpapers")}
              >
                <Picture size={16} />
                <span>Trocar papel de parede</span>
              </button>
              <button aria-label="Paisagem anterior" onClick={() => scene(-1)}>
                <ChevronLeft />
              </button>
              <button aria-label="Próxima paisagem" onClick={() => scene(1)}>
                <ChevronRight />
              </button>
            </div>
            <div className="theme-tools">
              <span id="orla-friend-slot" />
              <button
                className="glass theme-shortcut"
                aria-label="Editar tema"
                title="Editar tema"
                onClick={() => show("appearance")}
              >
                <Palette />
                <span>Editar tema</span>
              </button>
              <button
                className="glass custom icon"
                aria-label="Personalizar"
                title="Personalizar"
                onClick={() => show("options")}
              >
                <SlidersHorizontal />
              </button>
            </div>
          </footer>
        </div>
      )}
      <dialog
        ref={modal}
        className={page === "commands" || page === "edit" ? "popup" : "drawer"}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === modal.current) {
            const b = modal.current.getBoundingClientRect();
            if (
              e.clientX < b.left ||
              e.clientX > b.right ||
              e.clientY < b.top ||
              e.clientY > b.bottom
            )
              close();
          }
        }}
      >
        <div className="bar">
          {past.at(-1) && (
            <button className="icon" aria-label="Voltar" onClick={back}>
              <ArrowLeft />
            </button>
          )}
          <h2>
            {page === "edit"
              ? link
                ? "Editar atalho"
                : "Adicionar atalho"
              : titles[page]}
          </h2>
          <button className="icon" aria-label="Fechar" onClick={close}>
            <X />
          </button>
        </div>
        <div className="body" key={page}>
          {warning && page === "privacy" && <p role="alert">{warning}</p>}
          {open && Page && <Page {...props} />}
          {open && editorPages.includes(page) && (
            <Appearance {...props} view={view} page={page} />
          )}
          {page === "commands" && (
            <>
              <input
                type="search"
                placeholder="Buscar comando"
                aria-label="Buscar comando"
                value={q}
                onChange={(e) => {
                  query(e.target.value);
                  select(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commands[selected]?.fn();
                  }
                  if (
                    ["ArrowDown", "ArrowUp"].includes(e.key) &&
                    commands.length
                  ) {
                    e.preventDefault();
                    const i =
                      (selected +
                        (e.key === "ArrowDown" ? 1 : -1) +
                        commands.length) %
                      commands.length;
                    select(i);
                    modal.current
                      ?.querySelectorAll(".cmd")
                      [i]?.scrollIntoView({ block: "nearest" });
                  }
                }}
              />
              {commands.map(({ title, icon: Icon, fn }, i) => (
                <button
                  className={"row cmd " + (i === selected ? "active" : "")}
                  key={title}
                  onClick={fn}
                >
                  <Icon />
                  {title}
                </button>
              ))}
              {!commands.length && <p>Nenhum comando encontrado.</p>}
            </>
          )}
          {page === "edit" && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                try {
                  const url = strip(validLink(String(f.get("url")))),
                    title =
                      String(f.get("title")).trim() || new URL(url).hostname;
                  const links = p.links.slice();
                  links[index < 0 ? links.length : index] = {
                    title,
                    url,
                    icon: link?.url === url ? link.icon : undefined,
                  };
                  void change({ links });
                  close();
                } catch {
                  toast("Verifique o endereço do atalho.");
                }
              }}
            >
              <label>
                Nome
                <input
                  name="title"
                  maxLength={32}
                  defaultValue={link?.title}
                  placeholder="Meu atalho"
                />
              </label>
              <label>
                Endereço
                <input
                  name="url"
                  required
                  maxLength={2048}
                  defaultValue={link?.url}
                  placeholder="https://exemplo.com"
                />
              </label>
              <div className="inline">
                {link && (
                  <button
                    type="button"
                    className="danger"
                    onClick={() => {
                      void change({
                        links: p.links.filter((_, i) => i !== index),
                      });
                      close();
                    }}
                  >
                    <Trash2 size={16} />
                    Remover
                  </button>
                )}
                <Submit>Salvar</Submit>
              </div>
            </form>
          )}
        </div>
        {msg && open && (
          <div className="orla-toast" role="status">
            {msg}
          </div>
        )}
      </dialog>
      {msg && !open && (
        <div className="orla-toast" role="status">
          {msg}
        </div>
      )}
    </div>
  );
}
async function mount() {
  if (location.pathname === "/surface.html") {
    if (window.top === window) return;
    const token = location.hash.slice(1);
    history.replaceState(null, "", location.pathname);
    if (!token) return;
    const auth = await chrome.runtime.sendMessage({
      cmd: "orla-verify-frame",
      token,
    });
    if (auth?.ok === true)
      createRoot(document.getElementById("app")!).render(<Embedded />);
    return;
  }
  createRoot(document.getElementById("app")!).render(<App />);
}
void mount().catch(() => {});
