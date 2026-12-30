import { sessionStore } from "../core/session";
import { isPrivate, belongsHere } from "../core/context";
import { useState, useEffect, useRef } from "react";
import {
  PanelsTopLeft,
  ArrowRightLeft,
  Bookmark,
  Check,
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
import { phaseLabel, type VideoJob } from "../core/video-job-api";
import { controlPane } from "../core/pane-api";
import {
  compatible,
  division,
  inSplit,
  runSplit,
  type Division,
} from "../core/split";
function host(url: string) {
  try {
    if (/^chrome(-extension)?:/.test(url)) return "Orla";
    return new URL(url).hostname;
  } catch {
    return "";
  }
}
type PanelProps = Props & { startSection?: "tabs" | "history" | "divide" };

export function Panel({ p, toast, show, startSection = "tabs" }: PanelProps) {
  const [tabs, setTabs] = useState<chrome.tabs.Tab[]>([]),
    [groups, setGroups] = useState<chrome.tabGroups.TabGroup[]>([]),
    [view, choose] = useState(startSection === "history" ? 2 : 0),
    [picking, pick] = useState(startSection === "divide"),
    [pair, setPair] = useState<Division>(),
    [working, setWorking] = useState(false),
    [q, search] = useState(""),
    [result, items] = useState<{ section: number; links: Link[] }>(),
    [busy, set] = useState(""),
    [filter, group] = useState(-2),
    [groupName, nameGroup] = useState<string>(),
    [translating, translate] = useState<chrome.tabs.Tab>(),
    [usage, sample] = useState<Usage>(),
    [metrics, meter] = useState<any>();
  const content =
    view === 4 ? p.pins : result?.section === view ? result.links : [];
  const [videos, setVideos] = useState<VideoJob[]>([]);
  useEffect(() => {
    if (view !== 3) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function loadVideos() {
      if (stopped) return;
      const state = await chrome.runtime
        .sendMessage({ cmd: "orla-video-jobs", op: "list" })
        .catch(() => undefined);
      if (stopped) return;
      if (Array.isArray(state?.jobs)) setVideos(state.jobs);
      timer = setTimeout(loadVideos, state?.jobs?.length ? 600 : 2000);
    }
    void loadVideos();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [view]);
  const generation = useRef(0);
  const changing = useRef(false);
  useEffect(() => {
    choose(startSection === "history" ? 2 : 0);
    pick(startSection === "divide");
    search("");
    group(-2);
    nameGroup(undefined);
  }, [startSection]);
  async function refresh() {
    if (changing.current) return;
    const id = ++generation.current;
    const [tabs, groups] = await Promise.all([
      chrome.tabs.query({ currentWindow: true }),
      chrome.tabGroups.query({ windowId: chrome.windows.WINDOW_ID_CURRENT }),
    ]);
    const current = await division(tabs);
    if (id !== generation.current || changing.current) return;
    setPair(current);
    if (current) pick(false);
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
      chrome.tabs.onAttached,
      chrome.tabs.onDetached,
      chrome.tabs.onReplaced,
      chrome.tabGroups.onUpdated,
      chrome.tabGroups.onRemoved,
      chrome.tabGroups.onCreated,
    ];
    events.forEach((e) => e.addListener(refresh));
    const onSession = (
      values: Record<string, chrome.storage.StorageChange>,
    ) => {
      if (Object.keys(values).some((key) => key.startsWith("orla-split:")))
        void refresh();
    };
    sessionStore().onChanged.addListener(onSession);
    return () => {
      generation.current++;
      events.forEach((e) => e.removeListener(refresh));
      sessionStore().onChanged.removeListener(onSession);
    };
  }, []);
  useEffect(() => {
    let version = 0;
    async function query(): Promise<Link[]> {
      if (view === 2 && isPrivate) return [];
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
        )
          .filter(belongsHere)
          .filter(
            (x) =>
              !(
                x.state === "in_progress" &&
                x.url.startsWith("blob:" + chrome.runtime.getURL(""))
              ),
          )
          .map((x) => ({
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
  useEffect(() => nameGroup(undefined), [active?.id]);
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
  const split = !!active && inSplit(active);
  const visible = tabs.filter(
    (t) =>
      (filter === -2 || t.groupId === filter) &&
      (match(t.title) || match(t.url)),
  );
  const otherSide = pair && pair.fixed === pair.left ? "direita" : "esquerda";
  const eligible = active && tabs.some((t) => compatible(active, t));
  async function adjust(action: Parameters<typeof runSplit>[1]) {
    if (!active || changing.current || busy) return;
    changing.current = true;
    setWorking(true);
    try {
      await runSplit(active.windowId, action);
      pick(false);
      search("");
      group(-2);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Confira a divisão.");
    } finally {
      changing.current = false;
      setWorking(false);
      await refresh();
    }
  }
  function start(tab: chrome.tabs.Tab, link?: string) {
    if (!active?.id || !tab.id) return;
    return adjust({ kind: "start", active: active.id, target: tab.id, link });
  }
  function select(tab: chrome.tabs.Tab) {
    if (!tab.id || tab.active) return;
    if (pair && tab.id !== pair.left && tab.id !== pair.right)
      return adjust({ kind: "replace", pair, target: tab.id });
    if (picking && !split) return start(tab);
    return act(() => chrome.tabs.update(tab.id!, { active: true }));
  }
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
            aria-pressed={i === view}
            key={i}
            onClick={() => {
              choose(i);
              pick(false);
              nameGroup(undefined);
              search("");
            }}
          >
            <Icon />
          </button>
        ))}
      </div>
      <input
        type="search"
        aria-label={"Filtrar " + labels[view].toLowerCase()}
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
              aria-label="Criar grupo com a aba ativa"
              aria-expanded={groupName !== undefined}
              className="icon"
              disabled={!active?.id || working}
              onClick={() =>
                nameGroup(groupName === undefined ? "" : undefined)
              }
            >
              <FolderPlus />
            </button>
            <button
              className="icon"
              title="Nova aba"
              aria-label="Nova aba"
              disabled={working}
              onClick={() =>
                act(async () => {
                  const t = await chrome.tabs.create({
                    windowId: active?.windowId,
                  });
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
          {groupName !== undefined && (
            <form
              className="inline workspace-group"
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.preventDefault();
                event.stopPropagation();
                nameGroup(undefined);
              }}
              onSubmit={(event) => {
                event.preventDefault();
                const title = groupName.trim();
                if (!title || !active?.id || working) return;
                void act(async () => {
                  const id = await chrome.tabs.group({ tabIds: [active.id!] });
                  await chrome.tabGroups.update(id, { title });
                  group(id);
                  nameGroup(undefined);
                });
              }}
            >
              <input
                autoFocus
                aria-label="Nome do grupo"
                placeholder="Nome do grupo"
                value={groupName}
                onChange={(event) => nameGroup(event.target.value)}
              />
              <button
                className="icon"
                type="submit"
                aria-label="Salvar grupo"
                disabled={!groupName.trim() || working}
              >
                <Check />
              </button>
              <button
                className="icon"
                type="button"
                aria-label="Cancelar grupo"
                onClick={() => nameGroup(undefined)}
              >
                <X />
              </button>
            </form>
          )}
          <section
            className="workspace"
            aria-label="Páginas desta janela"
            aria-busy={working}
          >
            <div className="workspace-count">
              <span>Abas abertas</span>
              <span>
                {visible.length === tabs.length
                  ? tabs.length
                  : visible.length + " de " + tabs.length}
              </span>
            </div>
            {picking && !split && (
              <div className="workspace-prompt" role="status">
                <Columns2 />
                <span>
                  {tabs.length < 2
                    ? "Abra uma segunda página para dividir a tela."
                    : eligible
                      ? "Escolha outra aba. A atual ficará à esquerda."
                      : "Use abas do mesmo grupo, com a mesma fixação e fora de outras divisões."}
                </span>
                <button
                  className="icon"
                  aria-label="Cancelar escolha"
                  title="Cancelar escolha"
                  onClick={() => pick(false)}
                >
                  <X />
                </button>
              </div>
            )}
            <div className="workspace-list">
              {!visible.length && tabs.length > 0 && (
                <p>Nenhuma aba corresponde ao filtro.</p>
              )}
              {visible.map((t) => {
                const side =
                  !pair || !t.id
                    ? ""
                    : t.id === pair.left
                      ? "esquerda"
                      : t.id === pair.right
                        ? "direita"
                        : "";
                const fixed = !!side && pair?.fixed === t.id;
                const canJoin = active && compatible(active, t);
                const choosing =
                  (!!pair && !side) || (picking && !split && !t.active);
                const title = t.title || host(t.url || "") || "Carregando…";
                const hint =
                  choosing && !canJoin
                    ? "Use uma aba do mesmo grupo, com a mesma fixação e fora de outra divisão."
                    : pair && !side
                      ? "Mostrar à " + otherSide + " · " + title
                      : picking && !split && !t.active
                        ? "Dividir com a aba ativa · " + title
                        : title;
                return (
                  <div
                    key={t.id}
                    className={
                      "tab" +
                      (t.active ? " active" : "") +
                      (side ? " paired" : "")
                    }
                  >
                    <button
                      className="tabname"
                      onClick={() => select(t)}
                      title={hint}
                      aria-current={t.active ? "page" : undefined}
                      disabled={working || (choosing && !canJoin)}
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
                        {title}
                        <small>{host(t.url || "") || "Orla"}</small>
                      </span>
                    </button>
                    {side && (
                      <span
                        className={"workspace-side" + (fixed ? " fixed" : "")}
                        title={
                          fixed ? "Página fixa à " + side : "Página da " + side
                        }
                        aria-label={
                          fixed ? "Página fixa à " + side : "Página da " + side
                        }
                      >
                        {fixed ? "Fixa" : side === "esquerda" ? "E" : "D"}
                      </span>
                    )}
                    {!split && canJoin && (
                      <button
                        className="icon"
                        title="Dividir com a aba ativa"
                        aria-label={"Dividir com a aba ativa · " + title}
                        disabled={working}
                        onClick={() => start(t)}
                      >
                        <Columns2 />
                      </button>
                    )}
                    <button
                      className="icon workspace-close"
                      title="Fechar aba"
                      aria-label={"Fechar aba · " + title}
                      disabled={working}
                      onClick={() => act(() => chrome.tabs.remove(t.id!))}
                    >
                      <X />
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="workspace-actions">
              {pair ? (
                <>
                  <button
                    className="row"
                    disabled={working}
                    onClick={() => adjust({ kind: "undo", pair })}
                  >
                    <Columns2 />
                    Desfazer divisão
                  </button>
                  <button
                    className="row"
                    disabled={working}
                    onClick={() => adjust({ kind: "invert", pair })}
                  >
                    <ArrowRightLeft />
                    Inverter páginas
                  </button>
                  <button
                    className="row"
                    disabled={working}
                    onClick={() => adjust({ kind: "fix", pair })}
                  >
                    <Pin />
                    Fixar página da {otherSide}
                  </button>
                  <small role="status">
                    Escolha outra aba na lista para trocar só a página da{" "}
                    {otherSide}.
                  </small>
                </>
              ) : (
                !split && (
                  <button
                    className="row"
                    type="button"
                    disabled={working}
                    aria-pressed={picking}
                    onClick={() => {
                      pick(!picking);
                      search("");
                      group(-2);
                    }}
                  >
                    <Columns2 />
                    {picking ? "Cancelar divisão" : "Dividir páginas"}
                  </button>
                )
              )}
            </div>
          </section>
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
          {view === 3 &&
            videos
              .filter((v) => match(v.title))
              .map((v) => {
                const failed = v.phase === "failed";
                const action = failed ? "Dispensar aviso" : "Cancelar download";
                return (
                  <section
                    className="download-job"
                    key={v.key}
                    aria-label={v.title}
                  >
                    <div>
                      <Download aria-hidden="true" size={17} />
                      <strong title={v.title}>{v.title}</strong>
                      {v.phase !== "saving" && (
                        <button
                          className="icon"
                          title={action}
                          aria-label={action}
                          onClick={() =>
                            act(async () => {
                              const result = await chrome.runtime.sendMessage({
                                cmd: "orla-video-jobs",
                                op: "cancel",
                                key: v.key,
                              });
                              if (result?.error) throw Error(result.error);
                              setVideos((old) =>
                                old.filter((job) => job.key !== v.key),
                              );
                            })
                          }
                        >
                          <X />
                        </button>
                      )}
                    </div>
                    {failed ? (
                      <small role="status">{v.error}</small>
                    ) : (
                      <>
                        <div>
                          <small>{phaseLabel[v.phase]}</small>
                          <b>{v.percent}%</b>
                        </div>
                        <progress
                          aria-label={"Progresso de " + v.title}
                          value={v.percent}
                          max={100}
                        />
                        <small>
                          YouTube · {v.height}p ·{" "}
                          {(v.bytes / 1048576).toLocaleString("pt-BR", {
                            maximumFractionDigits: 1,
                          })}{" "}
                          MiB
                        </small>
                      </>
                    )}
                  </section>
                );
              })}
          {content
            .filter((x) => match(x.title) || match(x.url))
            .map((x, i) => (
              <div className="tab" key={i}>
                <button
                  className="tabname"
                  onClick={() =>
                    act(async () => {
                      if (view === 3) chrome.downloads.show(Number(x.icon));
                      else if (view === 4) {
                        if (!x.url.startsWith("https://"))
                          throw Error(
                            "Use um link HTTPS para abrir no painel.",
                          );
                        await controlPane({
                          type: "pin",
                          url: x.url,
                          split: false,
                        });
                      } else await launch(x.url);
                    })
                  }
                >
                  {view === 3 ? <Download /> : <Globe />}
                  <span>
                    {x.title}
                    <small>
                      {view === 3 &&
                      x.url.startsWith("blob:chrome-extension://")
                        ? "Vídeo do Orla"
                        : host(x.url)}
                    </small>
                  </span>
                </button>
                {view === 4 && active?.id && !split && (
                  <button
                    className="icon"
                    title="Abrir fixado ao lado"
                    aria-label={"Dividir com aba aberta · " + x.title}
                    disabled={working}
                    onClick={() => {
                      const tab = tabs.find(
                        (t) =>
                          t.url === x.url &&
                          !t.pendingUrl &&
                          compatible(active, t),
                      );
                      if (!tab) {
                        toast(
                          "Abra o link em outra aba do mesmo grupo para dividir.",
                        );
                        return;
                      }
                      choose(0);
                      void start(tab, x.url);
                    }}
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
          {!content.length && !(view === 3 && videos.length) && (
            <p>{isPrivate && view===2 ? "O Orla não salva o histórico de guias anônimas." : "Nenhum item aqui ainda."}</p>
          )}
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
