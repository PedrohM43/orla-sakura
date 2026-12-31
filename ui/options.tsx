import { monitor } from "../core/processes";
import {
  listing,
  requestInstall,
  storeHome,
  storePage,
  validExtensionId,
  type StoreEntry,
} from "../core/web-store";
import { controlPane } from "../core/pane-api";
import { ShieldPanel } from "./shield";
import {
  change,
  engines,
  panelWidthMax,
  panelWidthMin,
  scenes,
  type Mode,
  type Settings,
} from "../core/settings";
import { Chooser, Toggle, Row, DomainList, launch, type Props } from "./common";
import {
  ShieldCheck,
  KeyRound,
  Puzzle,
  Gauge,
  Settings2,
  PawPrint,
  Trash2,
  Keyboard,
  Shield,
  Globe,
  Monitor,
  LayoutGrid,
  PanelLeft,
  PanelRight,
  Columns2,
  Layers,
  LogOut,
  Sun,
  Moon,
  Palette,
  CloudSunRain,
  Image as Picture,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
export const level = {
  standard: "Padrão",
  strict: "Rigoroso",
  aggressive: "Agressivo",
};
export function Privacy({ p, toast, show }: Props) {
  return (
    <>
      <ShieldPanel p={p} toast={toast} show={show} settingsOnly />
      <h3>Nível de proteção</h3>
      <Chooser
        options={level}
        value={p.mode}
        set={(mode) => change({ mode: mode as Mode })}
      />
      <p>
        {p.mode === "standard"
          ? "Mantém a compatibilidade dos sites e remove parâmetros de campanha."
          : p.mode === "strict"
            ? "Limita telemetria, fontes locais e dados do dispositivo. Recarregue as abas após mudar."
            : "Também bloqueia quadros, fontes e WebSockets de terceiros. Pode interromper vídeos ou pagamentos."}
      </p>
      <Toggle
        label="Reduzir identificação"
        sub="Normalização adicional nas próximas páginas."
        value={p.fingerprint}
        set={(fingerprint) => change({ fingerprint })}
      />
      {p.mode === "standard" && (
        <details className="login-info">
          <summary>Login do Instagram pelo Facebook</summary>
          <p>
            Ao escolher o Facebook no Instagram, esses dois sites podem
            reconhecer sua sessão nas abas deste perfil por até cinco minutos.
            Janelas anônimas também podem herdar a permissão. Cada tentativa
            termina ao sair do fluxo ou até seis segundos após o retorno.
          </p>
          <p>
            O prazo é compartilhado. Novas tentativas não o renovam. A suspensão
            do computador pode atrasar a remoção. Os modos Rigoroso e Agressivo
            desativam essa permissão.
          </p>
        </details>
      )}
      <Toggle
        label="Domínios perigosos"
        sub="Lista local HaGeZi TIF Mini. Vale também nas exceções do bloqueador de anúncios."
        value={p.threatProtection}
        set={(threatProtection) => change({ threatProtection })}
      />
      <Row action={() => launch("chrome://settings/security")}>
        <Globe />
        DNS seguro e HTTPS
      </Row>
      <Row action={() => show("permissions")}>
        <Shield />
        Permissões por site
      </Row>
      <Row action={() => launch("chrome://settings/content/v8")}>
        <Settings2 />
        Otimização JavaScript por site
      </Row>
      <Row action={() => show("clear")}>
        <Trash2 />
        Limpar dados
      </Row>
      <h3>Sites sem filtro de rede</h3>
      <p>
        A exceção também pausa a ocultação de anúncios. O bloqueio manual de
        domínios e a lista de ameaças continuam valendo.
      </p>
      <DomainList p={p} field="trusted" toast={toast} />
      <h3>Bloquear domínios</h3>
      <DomainList p={p} field="blocked" toast={toast} />
    </>
  );
}
export function PanelSessions() {
  const [phase, setPhase] = useState<
    "idle" | "confirm" | "busy" | "done" | "failed"
  >("idle");
  const [failure, setFailure] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const busy = phase === "busy";
  const confirming = phase === "confirm";
  useEffect(() => {
    if (confirming) cancel.current?.focus();
  }, [confirming]);
  if (
    !chrome.runtime.getManifest().permissions?.includes("nativeMessaging") ||
    chrome.extension.inIncognitoContext
  )
    return null;
  const reset = () => {
    setPhase("idle");
    requestAnimationFrame(() => trigger.current?.focus());
  };
  async function endSessions() {
    if (!confirming) return;
    setPhase("busy");
    try {
      const win = await chrome.windows.getCurrent();
      const result = await chrome.runtime.sendMessage({
        cmd: "orla-clear-panel-sessions",
        owner: win.id,
      });
      if (result?.ok !== true) {
        setFailure(
          result?.error || "O painel não confirmou a limpeza. Tente novamente.",
        );
        setPhase("failed");
      } else setPhase("done");
    } catch {
      setFailure(
        "Sem conexão com o painel. Confira a instalação e tente novamente.",
      );
      setPhase("failed");
    }
    requestAnimationFrame(() => trigger.current?.focus());
  }
  return (
    <section
      className="panel-sessions"
      aria-label="Sessões dos aplicativos"
      onKeyDown={(e) => {
        if (e.key === "Escape" && confirming) {
          e.preventDefault();
          e.stopPropagation();
          reset();
        }
      }}
    >
      <h3>Sessões do painel</h3>
      <p>
        Remover um ícone ou limpar os dados das abas mantém o app conectado.
        Para sair de uma só conta, use o menu do app.
      </p>
      {confirming ? (
        <div
          className="session-confirm"
          role="group"
          aria-label="Confirmar saída de todos os apps"
        >
          <strong>Encerrar todas as sessões locais?</strong>
          <p>
            Os apps da barra serão fechados em todas as janelas deste perfil. O
            Orla apagará cookies, dados locais e cache do painel. Salve seus
            rascunhos antes de continuar.
          </p>
          <p>As abas comuns, os ícones e os outros perfis serão preservados.</p>
          <div className="session-actions">
            <button type="button" ref={cancel} onClick={reset}>
              Cancelar
            </button>
            <button
              type="button"
              className="end-sessions"
              onClick={(e) => {
                if (e.isTrusted) void endSessions();
              }}
            >
              Encerrar todas
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="row"
          disabled={busy}
          ref={trigger}
          onClick={() => setPhase("confirm")}
        >
          <LogOut size={18} />{" "}
          {busy ? "Encerrando sessões…" : "Encerrar sessões do painel"}
        </button>
      )}
      <div role="status" aria-live="polite">
        {phase === "done" && (
          <p>
            Dados locais do painel apagados. Os apps poderão pedir um novo
            login.
          </p>
        )}
        {phase === "failed" && <p className="session-error">{failure}</p>}
      </div>
    </section>
  );
}
export function Clear({ p, toast }: Props) {
  if (chrome.extension.inIncognitoContext)
    return (
      <p>
        Feche todas as janelas anônimas para encerrar a sessão. Downloads
        salvos, favoritos e alterações nas configurações gerais permanecem. Para
        limpar o perfil comum, abra esta opção em uma janela comum.
      </p>
    );
  return (
    <>
      <h3>Limpar ao fechar a última janela</h3>
      {Object.entries({
        history: "Histórico",
        cookies: "Cookies",
        cache: "Cache",
        site: "Armazenamento de sites",
      }).map(([k, v]) => (
        <Toggle
          key={k}
          label={v}
          value={p.clear[k as keyof typeof p.clear]}
          set={() =>
            change(({ clear }) => ({
              clear: { ...clear, [k]: !clear[k as keyof typeof clear] },
            }))
          }
        />
      ))}
      <p>
        Se o fechamento for interrompido, o Orla tentará novamente na próxima
        abertura. O cofre e os favoritos permanecem.
      </p>
      <button
        className="solid"
        disabled={!Object.values(p.clear).some(Boolean)}
        onClick={async () => {
          if (confirm("Apagar agora os dados selecionados deste perfil?"))
            toast(
              (await chrome.runtime.sendMessage({
                cmd: "clean",
                data: p.clear,
              }))
                ? "Limpeza concluída."
                : "Erro ao limpar dados.",
            );
        }}
      >
        Limpar seleção agora
      </button>
      <PanelSessions />
    </>
  );
}
export function Performance({ p, toast }: Props) {
  return (
    <>
      <h3>Monitor de recursos</h3>
      <Toggle
        label="Medição por processo"
        value={p.monitor}
        sub="CPU, RAM e rede no painel da aba ativa. Requer permissão adicional."
        set={(v) =>
          void monitor(v).catch((err) =>
            toast(err instanceof Error ? err.message : "Monitor indisponível."),
          )
        }
      />
      {p.monitor && (
        <>
          <label className="row">
            Meta de RAM privada por aba
            <select
              value={p.ramLimit}
              onChange={(e) => change({ ramLimit: +e.target.value })}
            >
              {[0, 64, 128, 256, 512, 1024, 2048].map((n) => (
                <option key={n} value={n}>
                  {n ? n + " MiB" : "Sem meta"}
                </option>
              ))}
            </select>
          </label>
          <label className="row">
            Meta de processos por aba
            <select
              value={p.processLimit}
              onChange={(e) => change({ processLimit: +e.target.value })}
            >
              {[0, 1, 2, 3, 4, 6, 8].map((n) => (
                <option key={n} value={n}>
                  {n || "Sem meta"}
                </option>
              ))}
            </select>
          </label>
          <p>
            Só processos de renderização associados exclusivamente à aba contam
            para essas metas. O Orla nunca encerra processos à força.
          </p>
        </>
      )}
      <h3>Suspender abas inativas</h3>
      <Chooser
        value={String(p.sleep)}
        options={{
          "0": "Não",
          "5": "5 min",
          "15": "15 min",
          "30": "30 min",
          "60": "1 h",
        }}
        set={(v) => change({ sleep: +v })}
      />
      <p>
        Abas fixadas, em uso, com mídia ou com edições detectadas ficam abertas.
      </p>
      <label className="row">
        Meta de abas em memória
        <select
          value={p.maxTabs}
          onChange={(e) => change({ maxTabs: +e.target.value })}
        >
          {[0, 5, 10, 20, 30].map((n) => (
            <option key={n} value={n}>
              {n || "Sem meta"}
            </option>
          ))}
        </select>
      </label>
      <label className="row">
        Meta de heap JS por aba
        <select
          value={p.heapLimit}
          onChange={(e) => change({ heapLimit: +e.target.value })}
        >
          {[0, 64, 128, 256, 512, 1024].map((n) => (
            <option key={n} value={n}>
              {n ? n + " MiB" : "Sem meta"}
            </option>
          ))}
        </select>
      </label>
      <p>
        Acima de uma meta, abas inativas há dois minutos podem ser suspensas. O
        heap de JavaScript é uma estimativa e pode ser compartilhado por abas.
        As metas não limitam a RAM total do processo.
      </p>
      <Toggle
        label="Pré-carregar páginas"
        sub="Pode conectar a sites antes de você visitá-los."
        value={p.preload}
        set={(preload) => change({ preload })}
      />
      <Row
        action={async () =>
          toast(
            "Abas suspensas agora · " +
              (await chrome.runtime.sendMessage({ cmd: "sweep" })),
          )
        }
      >
        Verificar abas agora
      </Row>
      <Row action={() => launch("chrome://discards/")}>Diagnóstico de abas</Row>
      <p>
        Use Shift + Esc para ver memória, CPU e rede por processo no gerenciador
        do navegador.
      </p>
      <h3>Nunca suspender</h3>
      <DomainList p={p} field="exclude" toast={toast} />
    </>
  );
}
export function BarSettings({ p, toast }: Pick<Props, "p" | "toast">) {
  const [draft, setDraft] = useState<number | null>(null);
  const pointer = useRef<number | null>(null);
  const width = draft ?? p.panelWidth;
  const group = p.openSide === "left" ? ["App", "Ícones"] : ["Ícones", "App"];
  const order =
    p.railSide === "left" ? [...group, "Página"] : ["Página", ...group];
  function video(key: keyof Settings["player"], value: boolean) {
    return change((latest) => ({
      player: { ...latest.player, [key]: value },
    })).catch(() =>
      toast("Não foi possível salvar as preferências do player."),
    );
  }
  function save(patch: Partial<Settings>) {
    return change(patch).catch(() =>
      toast("Não foi possível salvar as preferências da barra."),
    );
  }
  function position(key: "railSide" | "openSide", title: string) {
    const move = key === "railSide" ? "move" : "movePanel";
    return (
      <>
        <h3>{title}</h3>
        <div className="choices bar-edges" role="group" aria-label={title}>
          {(["left", "right"] as const).map((side) => (
            <button
              key={side}
              type="button"
              aria-pressed={p[key] === side}
              onClick={() => {
                if (p[key] === side)
                  void controlPane({ type: move, side }).catch(() =>
                    toast("Não foi possível reposicionar nesta janela."),
                  );
                else void save({ [key]: side });
              }}
            >
              {side === "left" ? <PanelLeft /> : <PanelRight />}
              {key === "openSide"
                ? side === "left"
                  ? "À esquerda"
                  : "À direita"
                : side === "left"
                  ? "Esquerda"
                  : "Direita"}
            </button>
          ))}
        </div>
      </>
    );
  }
  return (
    <>
      {position("railSide", "Lado da barra de ícones")}
      <Toggle
        label="Barra lateral fina"
        sub="Reduz a largura de 46 para 34 px e mantém os atalhos."
        value={p.slimRail}
        set={(slimRail) => save({ slimRail })}
      />
      {position("openSide", "Abrir apps em relação aos ícones")}
      <div
        className={"bar-preview" + (p.slimRail ? " slim" : "")}
        role="img"
        aria-label={
          "Ordem salva, da esquerda para a direita. " + order.join(", ")
        }
      >
        {order.map((part) => (
          <span
            key={part}
            className={
              part === "Ícones"
                ? "preview-icons"
                : part === "App"
                  ? "preview-app"
                  : "preview-page"
            }
          >
            {part}
          </span>
        ))}
      </div>
      <p>
        Esta ordem fica salva no perfil. Para mudar só nesta janela, use a seta
        do app para trocar a ordem ou a da barra para mover o conjunto.
      </p>
      <Toggle
        label="Foco Inteligente"
        sub="Dê mais espaço à página, ao Player ou ao aplicativo. Esc restaura a divisão."
        value={p.smartFocus}
        set={(smartFocus) => save({ smartFocus })}
      />
      <h3>Modo do painel</h3>
      <div
        className="choices bar-edges"
        role="group"
        aria-label="Modo do painel"
      >
        <button
          type="button"
          aria-pressed={p.panelPinned}
          onClick={() => void save({ panelPinned: true })}
        >
          <Columns2 />
          Lado a lado
        </button>
        <button
          type="button"
          aria-pressed={!p.panelPinned}
          onClick={() => void save({ panelPinned: false })}
        >
          <Layers />
          Sobreposição
        </button>
      </div>
      <p aria-live="polite">
        {p.panelPinned
          ? "O site e o app têm espaços separados."
          : "O painel cobre parte do site sem mudar a largura da página."}
      </p>
      <label className="row">
        <span>
          Largura do painel
          <small>{width} px</small>
        </span>
        <input
          aria-label="Largura do painel"
          aria-valuetext={width + " pixels"}
          type="range"
          min={panelWidthMin}
          max={panelWidthMax}
          value={width}
          // Keep the slider under the pointer until release. Saving every
          // movement would resize the settings panel during the drag.
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            pointer.current = e.pointerId;
          }}
          onChange={(e) => {
            const panelWidth = e.currentTarget.valueAsNumber;
            if (pointer.current == null) void save({ panelWidth });
            else setDraft(panelWidth);
          }}
          onPointerCancel={(e) => {
            if (pointer.current !== e.pointerId) return;
            pointer.current = null;
            setDraft(null);
          }}
          onLostPointerCapture={(e) => {
            if (pointer.current !== e.pointerId) return;
            pointer.current = null;
            const panelWidth = e.currentTarget.valueAsNumber;
            setDraft(null);
            if (panelWidth !== p.panelWidth) void save({ panelWidth });
          }}
        />
      </label>
      <h3>Orla Player</h3>
      <p>
        Clique com o botão direito em um vídeo e escolha “Enviar para o Orla
        Player”. Durante a reprodução, mantenha a aba do vídeo aberta. Use Shift
        e o botão direito para acessar o menu do site.
      </p>
      <p>
        Para salvar um vídeo compatível do YouTube, escolha “Baixar vídeo” ou
        “Escolher qualidade”. Quando aparecer “Pode fechar a aba”, acompanhe o
        progresso em Meu espaço → Downloads. Mantenha o Orla aberto.
      </p>
      <Toggle
        label="Minimalista"
        value={p.player.minimal}
        set={(v) => video("minimal", v)}
        sub="Oculta os controles durante a reprodução. Mova o ponteiro para vê-los."
      />
      <Toggle
        label="Abas"
        value={p.player.tabs}
        set={(v) => video("tabs", v)}
        sub="Lista as páginas desta janela abaixo do vídeo encaixado."
      />
      <Toggle
        label="Capítulos"
        value={p.player.chapters}
        set={(v) => video("chapters", v)}
        sub="Mostra os trechos que o site disponibilizar."
      />
    </>
  );
}
export function Options({ p, show, toast }: Props) {
  return (
    <>
      <Row action={() => show("appearance")}>
        <Palette />
        Editar tema
      </Row>
      <Row action={() => show("companion")}>
        <PawPrint />
        Meu Muse
      </Row>
      <Row action={() => show("wallpapers")}>
        <Picture />
        Trocar papel de parede
      </Row>
      <Row action={() => show("weather")}>
        <CloudSunRain />
        Previsão do tempo
      </Row>
      <h3>Plano de fundo</h3>
      <div className="scenes">
        {scenes.map(({ label: t }, i) => (
          <button
            key={t}
            aria-pressed={p.scene === i && p.sceneMode === "fixed"}
            onClick={() => change({ scene: i, sceneMode: "fixed" })}
          >
            <i className={"scene" + i} />
            {t}
          </button>
        ))}
      </div>
      <Row action={() => show("apps")}>
        <LayoutGrid />
        Barra de aplicativos
      </Row>
      <BarSettings p={p} toast={toast} />
      <h3>Interface</h3>
      <Chooser
        options={{
          auto: "Sistema",
          light: "Claro",
          dark: "Escuro",
          black: "AMOLED",
        }}
        value={p.theme}
        set={(theme) => change({ theme })}
      />
      <label className="row">
        Cor de destaque
        <input
          type="color"
          aria-label="Cor de destaque"
          value={p.accent}
          onChange={(e) => change({ accent: e.target.value })}
        />
      </label>
      <label className="row">
        Cantos
        <input
          type="range"
          aria-label="Cantos"
          min="4"
          max="28"
          value={p.round}
          onChange={(e) => change({ round: +e.target.value })}
        />
      </label>
      <Toggle
        label="Relógio e data"
        value={p.clock}
        set={(clock) => change({ clock })}
      />
      <Toggle
        label="Formato de 24 horas"
        value={p.format24}
        set={(format24) => change({ format24 })}
      />
      <Toggle
        label="Atalhos da nova aba"
        value={p.showLinks}
        set={(showLinks) => change({ showLinks })}
      />
      <label className="row">
        Busca na nova aba
        <select
          value={p.engine}
          onChange={(e) => change({ engine: e.target.value })}
        >
          {Object.keys(engines).map((key) => (
            <option key={key}>{key}</option>
          ))}
        </select>
      </label>
      <label className="row">
        Tradução
        <select
          value={p.translation}
          onChange={(e) => change({ translation: e.target.value })}
        >
          <option value="local">Local · EN → PT</option>
          <option value="online">Google · online</option>
        </select>
      </label>
      <p>
        {p.translation === "local"
          ? "No painel, traduza a seleção ou o texto da página sem enviar dados."
          : "O envio da URL ao tradutor exige confirmação a cada vez."}
      </p>
      <h3>Navegação</h3>
      <Toggle
        label="Gestos com botão direito"
        value={p.gestures}
        set={(gestures) => change({ gestures })}
        sub="Personalize os quatro movimentos em Atalhos, gestos e CSS."
      />
      <Row action={() => show("privacy")}>
        <ShieldCheck />
        Privacidade
      </Row>
      <Row action={() => show("performance")}>
        <Gauge />
        Desempenho
      </Row>
      <Row action={() => show("vault")}>
        <KeyRound />
        Cofre e sincronização
      </Row>
      <Row action={() => show("extensions")}>
        <Puzzle />
        Extensões
      </Row>
      <Row action={() => show("controls")}>
        <Keyboard />
        Atalhos, gestos e CSS
      </Row>
      <Row action={() => launch("chrome://settings/")}>
        <Settings2 />
        Configurações do Chromium
      </Row>
      <p>
        Orla {chrome.runtime.getManifest().version} · Edição de desenvolvimento
      </p>
    </>
  );
}
export function Inventory() {
  const [apps, list] = useState<chrome.management.ExtensionInfo[]>([]);
  const [archive, restored] = useState<{ id: string; name: string }[]>([]);
  const [entries, showEntries] = useState<StoreEntry[]>([]);
  const [notice, status] = useState("");
  const [request, waiting] = useState("");
  useEffect(() => {
    let alive = true,
      generation = 0;
    const update = () => {
      const id = ++generation;
      void Promise.all([
        chrome.management.getAll(),
        chrome.tabs.query({ currentWindow: true }),
      ])
        .then(([items, tabs]) => {
          if (!alive || id !== generation) return;
          list(
            items
              .filter(
                (a) => a.id !== chrome.runtime.id && a.type === "extension",
              )
              .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
          );
          const known = new Map<string, StoreEntry>();
          for (const tab of tabs) {
            const entry = listing(tab);
            if (entry && (!known.has(entry.id) || tab.active))
              known.set(entry.id, entry);
          }
          showEntries([...known.values()]);
        })
        .catch(() => {
          if (alive) status("Não foi possível atualizar as extensões.");
        });
    };
    const installed = (item: chrome.management.ExtensionInfo) => {
      if (item.id !== chrome.runtime.id)
        status(item.name + " foi adicionada ao Orla.");
      update();
    };
    const changed = (_id: number, info: chrome.tabs.OnUpdatedInfo) => {
      if (info.status === "complete" || info.url || info.title) update();
    };
    update();
    chrome.management.onInstalled.addListener(installed);
    chrome.management.onUninstalled.addListener(update);
    chrome.management.onEnabled.addListener(update);
    chrome.management.onDisabled.addListener(update);
    chrome.tabs.onUpdated.addListener(changed);
    chrome.tabs.onRemoved.addListener(update);
    void chrome.storage.local.get("extensionList").then((d) => {
      if (alive && Array.isArray(d.extensionList))
        restored(
          d.extensionList.filter(
            (x) =>
              typeof x?.id === "string" &&
              validExtensionId(x.id) &&
              typeof x.name === "string",
          ),
        );
    });
    return () => {
      alive = false;
      chrome.management.onInstalled.removeListener(installed);
      chrome.management.onUninstalled.removeListener(update);
      chrome.management.onEnabled.removeListener(update);
      chrome.management.onDisabled.removeListener(update);
      chrome.tabs.onUpdated.removeListener(changed);
      chrome.tabs.onRemoved.removeListener(update);
    };
  }, []);
  async function add(entry: StoreEntry) {
    waiting(entry.id);
    try {
      const win = await chrome.windows.getCurrent();
      if (win.id === undefined || win.incognito) throw Error();
      const result = await requestInstall(entry, win.id);
      status(
        result === "installed"
          ? "Esta extensão já está instalada."
          : "Confira a solicitação do navegador e as permissões antes de confirmar.",
      );
    } catch {
      status(
        "Reabra a página da extensão na Chrome Web Store e tente de novo.",
      );
    } finally {
      waiting("");
    }
  }
  const previous = archive.filter(
    (x) => !apps.some((a) => a.id === x.id) && x.id !== chrome.runtime.id,
  );
  return (
    <>
      <button className="solid" onClick={() => launch(storeHome)}>
        <Puzzle size={17} />
        Abrir Chrome Web Store
      </button>
      <p>
        Na página de uma extensão, clique com o botão direito em uma área livre
        e escolha <b>Adicionar esta extensão ao Orla…</b> ou volte aqui com a
        página aberta.
      </p>
      {entries.length > 0 && <h3>Na loja</h3>}
      {entries.map((entry) => {
        const exists = apps.some((a) => a.id === entry.id);
        return (
          <div className="store-item" key={entry.id}>
            <strong dir="auto">{entry.name}</strong>
            <button
              type="button"
              className="solid"
              disabled={!!request}
              onClick={() => void add(entry)}
            >
              {exists
                ? "Ver extensão instalada"
                : request === entry.id
                  ? "Solicitando…"
                  : "Adicionar ao Orla"}
            </button>
          </div>
        );
      })}
      {!!notice && <p role="status">{notice}</p>}
      <h3>Instaladas neste perfil · {apps.length}</h3>
      <Row action={() => launch("chrome://extensions/")}>
        Gerenciar extensões
      </Row>
      {apps.map((a) => (
        <details key={a.id}>
          <summary>
            {a.name} · {a.enabled ? "Ativa" : "Desativada"}
          </summary>
          <small>Versão {a.version}</small>
          <p>
            {[...(a.permissions || []), ...(a.hostPermissions || [])].join(
              ", ",
            ) || "Sem permissões declaradas"}
          </p>
          <Row action={() => launch("chrome://extensions/?id=" + a.id)}>
            Detalhes
          </Row>
        </details>
      ))}
      {previous.length > 0 && <h3>Do arquivo sincronizado</h3>}
      {previous.map((x) => (
        <Row key={x.id} action={() => launch(storePage(x.id))}>
          {x.name}
        </Row>
      ))}
    </>
  );
}
