import { useState, useEffect, useRef } from "react";
import {
  PanelsTopLeft,
  Bookmark,
  History,
  Download,
  Pin,
  PinOff,
  Globe,
  Plus,
  BookOpen,
  Columns2,
  X,
  Camera,
  Crop,
  Languages,
  Star,
  FolderPlus,
  Moon,
  ShieldCheck,
  Settings,
  Volume2,
  Expand,
  RotateCcw,
  KeyRound,
} from "lucide-react";
import { observe, overProcessBudget, type Usage } from "../core/processes";
import { change, overBudget, type Link } from "../core/settings";
import { launch, type Props } from "./common";
import { Translation } from "./translate";
import { capture } from "../core/capture";
import { beside } from "../core/split";
function host(url: string) {
  try {
    if (/^chrome(-extension)?:/.test(url)) return "Orla";
    return new URL(url).hostname;
  } catch {
    return "";
  }
}
export function Panel({ p, toast, show }: Props) {
  const [tabs, setTabs] = useState<chrome.tabs.Tab[]>([]),
    [groups, setGroups] = useState<chrome.tabGroups.TabGroup[]>([]),
    [view, choose] = useState(0),
    [q, search] = useState(""),
    [result, items] = useState<{ section: number; links: Link[] }>(),
    [busy, set] = useState(""),
    [filter, group] = useState(-2),
    [translating, translate] = useState<chrome.tabs.Tab>(),
    [usage, sample] = useState<Usage>(),
    [metrics, meter] = useState<any>();
  const content =
    view === 4 ? p.pins : result?.section === view ? result.links : [];
  const generation = useRef(0);
  async function refresh() {
    const id = ++generation.current;
    const [tabs, groups] = await Promise.all([
      chrome.tabs.query({ currentWindow: true }),
      chrome.tabGroups.query({ windowId: chrome.windows.WINDOW_ID_CURRENT }),
    ]);
    if (id !== generation.current) return;
    setTabs(tabs);
    setGroups(groups);
  }
  useEffect(() => {
    void refresh();
    const events = [
      chrome.tabs.onUpdated,
      chrome.tabs.onCreated,
      chrome.tabs.onActivated,
      chrome.tabs.onRemoved,
      chrome.tabs.onMoved,
      chrome.tabGroups.onUpdated,
      chrome.tabGroups.onRemoved,
      chrome.tabGroups.onCreated,
    ];
    events.forEach((e) => e.addListener(refresh));
    return () => {
      generation.current++;
      events.forEach((e) => e.removeListener(refresh));
    };
  }, []);
  useEffect(() => {
    let version = 0;
    async function query(): Promise<Link[]> {
      if (view === 1)
        return (await chrome.bookmarks.search({}))
          .filter((b) => b.url?.startsWith("http"))
          .reverse()
          .map((x) => ({ title: x.title, url: x.url! }));
      if (view === 2)
        return (
          await chrome.history.search({
            text: "",
            maxResults: 500,
            startTime: 0,
          })
        )
          .filter((x) => x.url?.startsWith("http"))
          .map((x) => ({ title: x.title || x.url!, url: x.url! }));
      if (view === 3)
        return (
          await chrome.downloads.search({
            limit: 100,
            orderBy: ["-startTime"],
          })
        ).map((x) => ({
          title: x.filename.split(/[\\/]/).pop() || x.state,
          url: x.url,
          icon: String(x.id),
        }));
      return [];
    }
    function reload() {
      const id = ++version;
      void query()
        .then((links) => {
          if (version === id) items({ section: view, links });
        })
        .catch(() => {
          if (version === id) items(undefined);
        });
    }
    function invalidate() {
      items(undefined);
      reload();
    }
    items(undefined);
    if (view < 1 || view > 3) return;
    const updates =
      view === 1
        ? [
            chrome.bookmarks.onCreated,
            chrome.bookmarks.onChanged,
            chrome.bookmarks.onMoved,
          ]
        : view === 2
          ? [chrome.history.onVisited]
          : [chrome.downloads.onCreated, chrome.downloads.onChanged];
    const removal =
      view === 1
        ? chrome.bookmarks.onRemoved
        : view === 2
          ? chrome.history.onVisitRemoved
          : chrome.downloads.onErased;
    updates.forEach((e) => e.addListener(reload));
    removal.addListener(invalidate);
    reload();
    return () => {
      version++;
      updates.forEach((e) => e.removeListener(reload));
      removal.removeListener(invalidate);
    };
  }, [view]);
  const active = tabs.find((t) => t.active);
  const web = active?.id && active.url?.startsWith("http") ? active : undefined;
  const tabId = web?.id || 0;
  useEffect(() => {
    translate(undefined);
  }, [tabId, web?.url]);
  useEffect(() => {
    meter(undefined);
    if (!tabId) return;
    const poll = () =>
      chrome.tabs
        .sendMessage(tabId, { cmd: "metrics" }, { frameId: 0 })
        .then(meter)
        .catch(() => meter(undefined));
    void poll();
    const timer = setInterval(poll, 4000);
    return () => clearInterval(timer);
  }, [tabId, web?.url]);
  useEffect(() => {
    sample(undefined);
    if (!p.monitor || !tabId || view !== 0 || translating) return;
    let stop: (() => void) | undefined;
    function visibility() {
      stop?.();
      stop = undefined;
      sample(undefined);
      if (!document.hidden) stop = observe(tabId, sample);
    }
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      stop?.();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [p.monitor, tabId, web?.url, view, translating]);
  async function act(f: () => Promise<any>) {
    if (busy) return;
    try {
      await f();
      await refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      set("");
    }
  }
  const labels = ["Abas", "Favoritos", "Histórico", "Downloads", "Fixados"];
  const services = [PanelsTopLeft, Bookmark, History, Download, Pin];
  const match = (s?: string) => s?.toLowerCase().includes(q.toLowerCase());
  const split = (active?.splitViewId ?? -1) >= 0;
  if (translating)
    return <Translation tab={translating} close={() => translate(undefined)} />;
  return (
    <>
      <div className="inline toolbar">
        {services.map((Icon, i) => (
          <button
            className={"icon " + (i === view ? "active" : "")}
            title={labels[i]}
            aria-label={labels[i]}
            key={i}
            onClick={() => {
              choose(i);
              search("");
            }}
          >
            <Icon />
          </button>
        ))}
      </div>
      <input
        type="search"
        placeholder={"Filtrar " + labels[view].toLowerCase()}
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      {view === 0 ? (
        <>
          <div className="row group">
            <select
              aria-label="Espaço de trabalho"
              value={filter}
              onChange={(e) => group(+e.target.value)}
            >
              <option value={-2}>Todas as abas ({tabs.length})</option>
              <option value={-1}>Sem grupo</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title || "Grupo " + g.id}
                </option>
              ))}
            </select>
            <button
              title="Criar grupo com a aba ativa"
              className="icon"
              onClick={() =>
                act(async () => {
                  const title = prompt("Nome do grupo");
                  if (!title || !active?.id) return;
                  const id = await chrome.tabs.group({ tabIds: [active.id] });
                  await chrome.tabGroups.update(id, { title });
                  group(id);
                })
              }
            >
              <FolderPlus />
            </button>
            <button
              className="icon"
              title="Nova aba"
              aria-label="Nova aba"
              onClick={() =>
                act(async () => {
                  const t = await chrome.tabs.create({});
                  if (filter >= 0)
                    await chrome.tabs.group({
                      tabIds: [t.id!],
                      groupId: filter,
                    });
                })
              }
            >
              <Plus />
            </button>
          </div>
          {tabs
            .filter(
              (t) =>
                (filter === -2 || t.groupId === filter) &&
                (match(t.title) || match(t.url)),
            )
            .map((t) => (
              <div key={t.id} className={"tab " + (t.active ? "active" : "")}>
                <button
                  className="tabname"
                  onClick={() => chrome.tabs.update(t.id!, { active: true })}
                  title={t.title}
                >
                  {t.audible ? (
                    <Volume2 />
                  ) : t.discarded ? (
                    <Moon />
                  ) : t.pinned ? (
                    <Pin />
                  ) : (
                    <Globe />
                  )}
                  <span>
                    {t.title || "Carregando…"}
                    <small>{host(t.url || "") || "Orla"}</small>
                  </span>
                </button>
                {!t.active && active?.id && !split && (
                  <button
                    className="icon"
                    title="Dividir com a aba ativa"
                    onClick={() => act(() => beside(active.id!, { id: t.id! }))}
                  >
                    <Columns2 />
                  </button>
                )}
                <button
                  className="icon"
                  title="Fechar aba"
                  onClick={() => chrome.tabs.remove(t.id!)}
                >
                  <X />
                </button>
              </div>
            ))}
          {split && (
            <button
              className="row"
              onClick={() =>
                act(() => chrome.tabs.unsplit(active!.splitViewId!))
              }
            >
              <Columns2 />
              Desfazer divisão
            </button>
          )}
          {web && (
            <>
              <h3>Ferramentas da página</h3>
              <div className="tools">
                <button
                  onClick={() =>
                    act(async () => {
                      await chrome.bookmarks.create({
                        title: web.title,
                        url: web.url,
                      });
                      toast("Favorito salvo.");
                    })
                  }
                >
                  <Star />
                  Favoritar
                </button>
                <button
                  onClick={() =>
                    act(async () => {
                      await change((latest) => {
                        const pins = latest.pins.filter(
                          (x) => x.url !== web.url,
                        );
                        if (pins.length === latest.pins.length)
                          pins.push({
                            title: web.title || web.url!,
                            url: web.url!,
                          });
                        return { pins };
                      });
                      toast("Painéis atualizados.");
                    })
                  }
                >
                  <Pin />
                  {p.pins.some((x) => x.url === web.url)
                    ? "Desafixar link"
                    : "Fixar link"}
                </button>
                <button
                  onClick={() =>
                    act(() =>
                      chrome.scripting.executeScript({
                        target: { tabId },
                        files: ["reader.js"],
                      }),
                    )
                  }
                >
                  <BookOpen />
                  Leitura
                </button>
                <button
                  onClick={() =>
                    act(async () => {
                      const w = await chrome.windows.getCurrent();
                      await chrome.windows.update(w.id!, {
                        state:
                          w.state === "fullscreen" ? "normal" : "fullscreen",
                      });
                    })
                  }
                >
                  <Expand />
                  Foco
                </button>
                {[false, true].map((crop) => (
                  <button
                    disabled={!!busy}
                    key={String(crop)}
                    onClick={() =>
                      act(async () => {
                        set(
                          crop
                            ? "Arraste na página para recortar. Esc cancela."
                            : "Capturando a página…",
                        );
                        await capture(web, crop);
                      })
                    }
                  >
                    {crop ? <Crop /> : <Camera />}
                    {crop ? "Recortar" : "Capturar"}
                  </button>
                ))}
                <button
                  onClick={() =>
                    act(async () => {
                      if (p.translation === "local") {
                        translate(web);
                        return;
                      }
                      const page = new URL(web.url!);
                      if (
                        page.username ||
                        page.password ||
                        page.protocol !== "https:"
                      )
                        throw Error("Use a tradução local para esta página.");
                      page.hash = "";
                      if (
                        confirm(
                          "Enviar o endereço, incluindo parâmetros, ao Google Tradutor?\n" +
                            page.href,
                        )
                      )
                        await launch(
                          "https://translate.google.com/translate?sl=auto&tl=pt&u=" +
                            encodeURIComponent(page.href),
                        );
                    })
                  }
                >
                  <Languages />
                  Traduzir
                </button>
                <button
                  onClick={() =>
                    act(async () => {
                      await chrome.tabs.update(tabId, { pinned: !web.pinned });
                    })
                  }
                >
                  {web.pinned ? <PinOff /> : <Pin />}
                  {web.pinned ? "Soltar aba" : "Fixar aba"}
                </button>
              </div>
              {busy ? (
                <p>{busy}</p>
              ) : (
                <p>
                  Para capturar esta aba, abra o painel com Alt+Shift+O ou pelo
                  ícone do Orla.
                </p>
              )}
              {p.monitor && usage && (
                <div
                  className="meter"
                  aria-label="Uso dos processos da aba"
                  role="group"
                >
                  <b>
                    {usage.count === 1
                      ? "1 processo de renderização"
                      : usage.count + " processos de renderização"}
                  </b>
                  <div className="process-stats">
                    <span>
                      <small>CPU</small>
                      {usage.cpu === undefined
                        ? "—"
                        : usage.cpu.toFixed(1) + "%"}
                    </span>
                    <span>
                      <small>RAM</small>
                      {usage.ram === undefined
                        ? "—"
                        : Math.round(usage.ram / 1048576) + " MiB"}
                    </span>
                    <span>
                      <small>Rede</small>
                      {usage.network === undefined
                        ? "—"
                        : (usage.network / 1024).toFixed(1) + " KiB/s"}
                    </span>
                  </div>
                  {usage.count > usage.ownCount && (
                    <small>
                      O total inclui processos compartilhados com outras
                      tarefas.
                    </small>
                  )}
                  {overProcessBudget(usage, p) && (
                    <small>Aba acima da meta de recursos</small>
                  )}
                </div>
              )}
              {metrics && (
                <div className="meter">
                  <b>Atividade desta página</b>
                  <small>
                    {metrics.heap
                      ? (metrics.heap / 1048576).toFixed(1) +
                        " MiB de heap JS · "
                      : ""}
                    {(metrics.transfer / 1024).toFixed(0)} KB observados
                  </small>
                  <small>{Math.round(metrics.busy)} ms em tarefas longas</small>
                  {overBudget(metrics.heap, p.heapLimit) && (
                    <small>Acima da meta de heap JS desta aba</small>
                  )}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <h3>{labels[view]}</h3>
          {content
            .filter((x) => match(x.title) || match(x.url))
            .map((x, i) => (
              <div className="tab" key={i}>
                <button
                  className="tabname"
                  onClick={() =>
                    act(async () => {
                      if (view === 3) chrome.downloads.show(Number(x.icon));
                      else await launch(x.url);
                    })
                  }
                >
                  <Globe />
                  <span>
                    {x.title}
                    <small>{host(x.url)}</small>
                  </span>
                </button>
                {view === 4 && active?.id && !split && (
                  <button
                    className="icon"
                    title="Abrir fixado ao lado"
                    onClick={() =>
                      act(() => beside(active.id!, { url: x.url }))
                    }
                  >
                    <Columns2 />
                  </button>
                )}
                {view === 4 && (
                  <button
                    className="icon"
                    title="Desafixar"
                    onClick={() =>
                      change(({ pins }) => ({
                        pins: pins.filter((a) => a.url !== x.url),
                      }))
                    }
                  >
                    <X />
                  </button>
                )}
              </div>
            ))}
          {!content.length && <p>Nenhum item aqui ainda.</p>}
          {view < 4 && (
            <button
              className="row"
              onClick={() =>
                launch(
                  "chrome://" +
                    ["", "bookmarks", "history", "downloads"][view] +
                    "/",
                )
              }
            >
              Ver todos
            </button>
          )}
        </>
      )}
      <div className="toolbar inline">
        <button
          className="icon"
          title="Privacidade"
          onClick={() => show("privacy")}
        >
          <ShieldCheck />
        </button>
        <button title="Cofre" className="icon" onClick={() => show("vault")}>
          <KeyRound />
        </button>
        <button
          title="Preferências"
          className="icon"
          onClick={() => show("options")}
        >
          <Settings />
        </button>
      </div>
    </>
  );
}
