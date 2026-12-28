import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Columns2,
  History,
  House,
  PanelLeftOpen,
  PanelLeftClose,
  Plus,
  Settings,
  Trash2,
} from "lucide-react";
import {
  appOrigins,
  getApps,
  saveApps,
  moveApp,
  type AppEdit,
  makeApp,
  openApp,
  closeAppPane,
  socialApps,
  getAppPane,
  type AppLink,
} from "../core/apps";
import { change } from "../core/settings";
import { listenForMuse, openMusePanel } from "../core/side-panel";
import { usePanelWindow } from "./use-panel";
import { launch, Toggle, Row, type Props } from "./common";
import { AppIcon, Wave } from "./glyphs";
import { Muse } from "./muse";

const muse = socialApps.find((app) => app.id === "muse")!;
const newPage = (page: string) =>
  chrome.tabs.create({
    url: chrome.runtime.getURL("index.html") + (page ? "#" + page : ""),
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
    return () => {
      ready = false;
      chrome.storage.local.onChanged.removeListener(changed);
    };
  }, []);
  return items;
}

export function Dock({
  p,
  show,
  toast,
  rail,
  sidebar,
}: Props & { rail: boolean; sidebar: boolean }) {
  const apps = useApps();
  const [panel, choose] = useState(
    () =>
      !sidebar &&
      !rail &&
      (location.hash === "#muse" || (!location.hash && innerWidth >= 1100)),
  );
  const [running, mark] = useState("");
  const [busy, lock] = useState("");
  const switching = useRef(false);
  const museButton = useRef<HTMLButtonElement>(null);
  const host = usePanelWindow(true);
  const suspended = !sidebar && !rail && host?.open === true;
  const [invoked, invoke] = useState(false);
  const aux =
    panel && (invoked || (p.dock && apps.some((x) => x.id === "muse")));
  const localRail = rail || p.dock;
  useEffect(() => {
    if (!sidebar || host?.id === undefined || !host.open) return;
    return listenForMuse(host.id, () => {
      invoke(true);
      choose(true);
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(
            ".muse-composer textarea, .muse-draft, .muse-answer",
          )
          ?.focus(),
      );
    });
  }, [sidebar, host?.id, host?.open]);
  useEffect(() => {
    if (sidebar || rail || location.hash) return;
    void chrome.storage.local.get("museDefault").then(({ museDefault }) => {
      if (museDefault === false) choose(false);
    });
  }, [rail, sidebar]);
  useEffect(() => {
    if (rail || sidebar) return;
    const hash = () => {
      if (location.hash === "#muse") choose(true);
    };
    addEventListener("hashchange", hash);
    return () => removeEventListener("hashchange", hash);
  }, [rail, sidebar]);
  useEffect(() => {
    let dead = false,
      seq = 0;
    let frame = 0;
    const syncPane = () => {
      frame = 0;
      if (document.hidden) return;
      const current = ++seq;
      void getAppPane()
        .then((info) => {
          if (!dead && current === seq) mark(info?.appId || "");
        })
        .catch(() => {
          if (!dead) mark("");
        });
    };
    const refresh = () => {
      if (document.hidden || frame) return;
      frame = requestAnimationFrame(syncPane);
    };
    document.addEventListener("visibilitychange", refresh);
    const stateChange = (
      changed: Record<string, chrome.storage.StorageChange>,
    ) => {
      if (Object.keys(changed).some((k) => k.startsWith("appPane:"))) refresh();
    };
    const updated = (
      _id: number,
      changes: { status?: string; splitViewId?: number },
    ) => {
      if ("splitViewId" in changes || changes.status === "complete") refresh();
    };
    chrome.tabs.onUpdated.addListener(updated);
    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onRemoved.addListener(refresh);
    chrome.storage.session.onChanged.addListener(stateChange);
    refresh();
    return () => {
      dead = true;
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", refresh);
      chrome.tabs.onUpdated.removeListener(updated);
      chrome.tabs.onActivated.removeListener(refresh);
      chrome.tabs.onRemoved.removeListener(refresh);
      chrome.storage.session.onChanged.removeListener(stateChange);
    };
  }, []);
  useEffect(() => {
    if (!aux || sidebar || rail || suspended) return;
    const home = document.querySelector<HTMLElement>(".home-canvas");
    if (!home) return;
    const overlay = matchMedia("(max-width: 940px)");
    const sync = () => {
      if (overlay.matches && home.contains(document.activeElement))
        museButton.current?.focus({ preventScroll: true });
      home.inert = overlay.matches;
    };
    sync();
    overlay.addEventListener("change", sync);
    return () => {
      overlay.removeEventListener("change", sync);
      home.inert = false;
    };
  }, [aux, sidebar, rail, suspended]);
  function toggleMuse(on: boolean) {
    choose(on);
    invoke(false);
    if (!on) museButton.current?.focus({ preventScroll: true });
    if (!sidebar && !rail) void chrome.storage.local.set({ museDefault: on });
  }
  const go = (s: string) => (rail ? void newPage(s) : show(s));
  async function run(app: AppLink, tab = false, fromPanel = false) {
    if (switching.current) return;
    switching.current = true;
    lock(app.id);
    try {
      if (!tab && !fromPanel && app.id === running && (await closeAppPane())) {
        mark("");
        return;
      }
      await openApp(app, tab || !p.sideApps ? "tab" : "side");
      choose(false);
    } catch (e) {
      if (fromPanel) throw e;
      toast(
        e instanceof Error ? e.message : "Não foi possível abrir este app.",
      );
    } finally {
      switching.current = false;
      lock("");
    }
  }
  const home = () => {
    if (rail || sidebar) {
      void newPage("");
      return;
    }
    if (running) void closeAppPane();
    if (aux) toggleMuse(false);
  };
  return (
    <>
      {localRail && (
        <nav
          className={"app-rail" + (suspended ? " dock-suspended" : "")}
          aria-label="Aplicativos"
          onKeyDown={navigateDock}
        >
          <button
            className="dock-logo"
            aria-label="Painel do Orla"
            title="Painel do Orla"
            onClick={() => go("panel")}
          >
            <Wave />
          </button>
          <button
            className="dock-action"
            aria-label="Início"
            title="Início"
            onClick={home}
          >
            <House />
          </button>
          <span className="dock-line" />
          <div className="dock-scroll">
            {apps.map((app) => {
              const active = app.id === running || (app.id === "muse" && aux);
              return (
                <button
                  key={app.id}
                  ref={app.id === "muse" ? museButton : undefined}
                  data-app={app.id}
                  title={
                    (app.id === "muse" ? "Muse · IA" : app.name) +
                    "\n" +
                    new URL(app.url).hostname
                  }
                  aria-label={app.name}
                  aria-pressed={active}
                  aria-busy={busy === app.id}
                  className="social-button"
                  onClick={(e) => {
                    if (e.ctrlKey || e.metaKey || e.shiftKey)
                      void run(app, true);
                    else if (app.id === "muse" && rail && running !== app.id) {
                      if (host?.id !== undefined)
                        void openMusePanel(host.id).catch(() =>
                          newPage("muse"),
                        );
                      else void newPage("muse");
                    } else if (app.id === "muse" && !rail && running !== app.id)
                      toggleMuse(!aux);
                    else void run(app);
                  }}
                  onAuxClick={(e) => {
                    if (e.button === 1) void run(app, true);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    go("apps");
                  }}
                >
                  <AppIcon {...app} />
                </button>
              );
            })}
            <button
              title="Adicionar ou organizar apps"
              className="dock-action"
              aria-label="Adicionar aplicativo"
              onClick={() => go("apps")}
            >
              <Plus />
            </button>
          </div>
          <div className="dock-bottom">
            {running && (
              <button
                className="dock-action"
                title="Encerrar divisão e manter o app aberto"
                aria-label="Encerrar divisão do app"
                onClick={() => void closeAppPane()}
              >
                <Columns2 />
              </button>
            )}
            <button
              className="dock-action"
              title="Histórico"
              aria-label="Ver histórico"
              onClick={() => void launch("chrome://history/")}
            >
              <History />
            </button>
            <button
              className="dock-action"
              title="Configurações"
              aria-label="Opções do Orla"
              onClick={() => go("options")}
            >
              <Settings />
            </button>
          </div>
        </nav>
      )}
      {aux && !sidebar && !suspended && (
        <button
          type="button"
          className="muse-backdrop"
          aria-label="Voltar à nova aba"
          tabIndex={-1}
          onClick={() => toggleMuse(false)}
        />
      )}
      {aux && (
        <div className={"muse-view" + (suspended ? " dock-suspended" : "")}>
          <Muse
            suspended={suspended}
            onClose={() => toggleMuse(false)}
            onOpen={() => run(muse, false, true)}
            toast={toast}
          />
        </div>
      )}
    </>
  );
}

export function AppsManager({ p, toast, dismiss }: Props) {
  const host = usePanelWindow(true);
  async function placePanel() {
    if (!host) return;
    try {
      if (host.open) await chrome.sidePanel.close({ windowId: host.id });
      else await chrome.sidePanel.open({ windowId: host.id });
      dismiss?.();
    } catch {
      toast("Use o botão da extensão Orla para abrir o painel.");
    }
  }
  const items = useApps();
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
      <Toggle
        label="Barra de aplicativos"
        value={p.dock}
        set={(dock) => change({ dock })}
        sub="Na nova aba e no painel de abas."
      />
      {p.dock && host && location.pathname !== "/panel.html" && (
        <Row action={() => void placePanel()}>
          {host.open ? <PanelLeftClose /> : <PanelLeftOpen />}
          {host.open ? "Fechar barra desta janela" : "Manter barra ao navegar"}
        </Row>
      )}
      <Toggle
        label="Abrir ao lado da página"
        value={p.sideApps}
        set={(sideApps) => change({ sideApps })}
        sub="Quando a divisão não estiver disponível, o site abrirá em outra aba."
      />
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
      <h3>Na barra</h3>
      {items.map((item, i) => (
        <div className="app-entry" key={item.id}>
          <span className="dock-sample">
            <AppIcon {...item} />
          </span>
          <span>
            {item.name}
            <small>{new URL(item.url).hostname}</small>
          </span>
          <button
            disabled={!i}
            className="icon"
            title={"Subir " + item.name}
            onClick={() => void update(moveApp(item.id, -1))}
          >
            <ArrowUp />
          </button>
          <button
            disabled={i === items.length - 1}
            className="icon"
            title={"Descer " + item.name}
            onClick={() => void update(moveApp(item.id, 1))}
          >
            <ArrowDown />
          </button>
          <button
            className="icon"
            title={"Retirar " + item.name}
            onClick={() =>
              void update((list) => list.filter((x) => x.id !== item.id))
            }
          >
            <Trash2 />
          </button>
        </div>
      ))}
      {hidden.length > 0 && (
        <>
          <h3>Disponíveis</h3>
          {hidden.map((item) => (
            <button
              key={item.id}
              className="row"
              onClick={() => void update((list) => [...list, item])}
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
      <p>
        Ctrl ou ⌘ e clique abre o app como aba. O login acontece no próprio
        site. Remover um atalho não sai da conta.
      </p>
    </>
  );
}
