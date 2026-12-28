import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Cable,
  Copy,
  FileText,
  Layers,
  Send,
  Unplug,
  X,
} from "lucide-react";
import {
  museSources,
  prepareTabs,
  readForMuse,
  type MuseTab,
  type MuseDraft,
} from "../core/muse";
import {
  MuseChannel,
  nativeMessagingRequired,
  revokeMuse,
  type MuseAnswer,
} from "../core/muse-channel";

function Star({ large = false }: { large?: boolean }) {
  const id = useId();
  return (
    <svg
      className={large ? "muse-star muse-star-large" : "muse-star"}
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2=".28" y2="1">
          <stop stopColor="#f6dbff" />
          <stop offset=".28" stopColor="#d2a7ff" />
          <stop offset=".62" stopColor="#9650ed" />
          <stop offset="1" stopColor="#efb6ff" />
        </linearGradient>
      </defs>
      <path
        fill={"url(#" + id + ")"}
        d="M50 0C54 35 65 46 100 50C65 54 54 65 50 100C46 65 35 54 0 50C35 46 46 35 50 0Z"
      />
    </svg>
  );
}

type View =
  | { mode: "start" }
  | { mode: "read" }
  | { mode: "choose"; tabs: MuseTab[] }
  | { mode: "draft"; draft: MuseDraft };

export function Muse({
  suspended = false,
  tools,
  onClose,
  onOpen,
  toast,
}: {
  suspended?: boolean;
  tools?: ReactNode;
  onClose: () => void;
  onOpen: () => Promise<void>;
  toast: (text: string) => void;
}) {
  const [sharedMessaging] = useState(nativeMessagingRequired);
  const [question, ask] = useState("");
  const [view, go] = useState<View>({ mode: "start" });
  const [error, warn] = useState("");
  const [opening, setOpening] = useState(false);
  const [setup, showSetup] = useState(false);
  const [connected, setConnected] = useState(false);
  const [pending, waitFor] = useState<"connect" | "ask" | null>(null);
  const [reply, setReply] = useState<MuseAnswer | null>(null);
  const channel = useRef<MuseChannel | null>(null);
  const setupButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (suspended && channel.current) {
      channel.current.close();
      warn("Sessão encerrada ao abrir a barra da janela.");
    }
  }, [suspended]);
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLTextAreaElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const note = useId();
  const label = useId();
  const countId = useId();
  const reviewing = view.mode === "draft";
  const manual = reviewing && view.draft.label === "Pergunta";
  const limit = reviewing && !manual ? 16000 : 6000;
  const length = reviewing ? view.draft.text.length : question.length;
  const counter = length >= limit - 500 && (
    <p
      id={countId}
      className="muse-count"
      role={length >= limit ? "alert" : undefined}
    >
      {length >= limit
        ? `Limite de ${limit.toLocaleString("pt-BR")} caracteres. Confira o fim do texto.`
        : `${length.toLocaleString("pt-BR")} de ${limit.toLocaleString("pt-BR")} caracteres`}
    </p>
  );
  useEffect(() => {
    function shutdown() {
      request.current++;
      const current = channel.current;
      channel.current = null;
      current?.close();
    }
    function hiddenPage() {
      shutdown();
      setConnected(false);
      waitFor(null);
      setReply(null);
    }
    window.addEventListener("pagehide", hiddenPage);
    return () => {
      window.removeEventListener("pagehide", hiddenPage);
      shutdown();
    };
  }, []);
  useEffect(() => {
    if (setup || reply || pending === "ask") {
      heading.current?.focus();
    } else if (view.mode === "draft") {
      preview.current?.focus();
      preview.current?.setSelectionRange(0, 0);
    } else if (view.mode === "choose") back.current?.focus();
  }, [view.mode, setup, reply, pending]);
  function closeSetup() {
    if (pending === "connect") channel.current?.close();
    warn("");
    showSetup(false);
    if (!reviewing) requestAnimationFrame(() => setupButton.current?.focus());
  }
  async function connect() {
    if (suspended || channel.current) return;
    warn("");
    waitFor("connect");
    const c = new MuseChannel((reason) => {
      if (channel.current !== c) return;
      channel.current = null;
      setConnected(false);
      waitFor(null);
      if (reason) warn(reason.message);
    });
    channel.current = c;
    try {
      await c.connect();
      if (channel.current !== c) return;
      waitFor(null);
      setConnected(true);
      showSetup(false);
      if (!reviewing) requestAnimationFrame(() => input.current?.focus());
    } catch (cause) {
      if (channel.current !== c) return;
      c.close();
      warn(
        cause instanceof Error ? cause.message : "Não foi possível conectar.",
      );
    }
  }
  async function revoke() {
    channel.current?.close();
    warn("");
    setOpening(true);
    const ok = await revokeMuse();
    setOpening(false);
    if (ok) {
      closeSetup();
      toast("Permissão de comunicação nativa removida.");
    } else warn("Confira a permissão nativa nas configurações da extensão.");
  }
  async function sendDraft() {
    const c = channel.current;
    if (!c || !connected || !reviewing || pending || !view.draft.text.trim())
      return;
    waitFor("ask");
    warn("");
    try {
      const result = await c.ask(view.draft.text);
      if (channel.current === c) setReply(result);
    } catch (e) {
      if (channel.current === c)
        warn(e instanceof Error ? e.message : "A resposta não chegou.");
    } finally {
      if (channel.current === c) waitFor(null);
    }
  }
  function cancelSend() {
    channel.current?.close();
    warn("Espera interrompida. A solicitação pode ter chegado à Meta.");
  }
  function backOne() {
    if (opening) return;
    if (setup) return closeSetup();
    if (pending === "ask") return cancelSend();
    if (reply) {
      setReply(null);
      warn("");
      return;
    }
    if (view.mode === "start") onClose();
    else reset();
  }
  async function copyAnswer() {
    if (!reply) return;
    try {
      await navigator.clipboard.writeText(reply.text);
      warn("");
      toast("Resposta copiada.");
    } catch {
      warn("Selecione a resposta e copie manualmente.");
    }
  }
  function reset() {
    request.current++;
    if (manual) ask(view.draft.text);
    warn("");
    go({ mode: "start" });
    requestAnimationFrame(() => input.current?.focus());
  }
  async function suggest(kind: "organize" | "read", chosen?: MuseTab) {
    const active = ++request.current;
    warn("");
    go({ mode: "read" });
    try {
      let source = chosen;
      if (!source) {
        const candidates = museSources(
          await chrome.tabs.query({ currentWindow: true }),
        );
        if (request.current !== active) return;
        if (kind === "organize") {
          go({ mode: "draft", draft: prepareTabs(candidates) });
          return;
        }
        const tabs = candidates.filter((t) => !t.discarded);
        if (!tabs.length)
          throw new Error(
            "Abra uma página de leitura nesta janela ou cole o texto no campo da pergunta.",
          );
        source = tabs.find((t) => t.active);
        if (!source) {
          go({ mode: "choose", tabs });
          return;
        }
      }
      const draft = await readForMuse(source);
      if (active === request.current) go({ mode: "draft", draft });
    } catch (e) {
      if (active !== request.current) return;
      go({ mode: "start" });
      warn(
        e instanceof Error ? e.message : "Não foi possível preparar o texto.",
      );
    }
  }
  async function open(copy = false) {
    if (opening) return;
    const text = copy && view.mode === "draft" ? view.draft.text : "";
    if (copy && !text.trim()) return;
    const active = request.current;
    warn("");
    setOpening(true);
    if (copy) {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        setOpening(false);
        warn(
          "O navegador não conseguiu copiar. Selecione o texto e copie manualmente antes de abrir o Muse.",
        );
        preview.current?.select();
        return;
      }
      if (active !== request.current) return;
    }
    try {
      await onOpen();
      if (copy) {
        if (manual) ask("");
        go({ mode: "start" });
        toast("Texto copiado. Cole no chat do Muse.");
      }
    } catch {
      warn(
        (copy ? "Texto copiado. " : "") +
          "Não foi possível abrir o Muse. Tente de novo.",
      );
    } finally {
      setOpening(false);
    }
  }
  function review() {
    if (!question.trim()) {
      if (!connected) void open();
      return;
    }
    warn("");
    go({
      mode: "draft",
      draft: { label: "Pergunta", text: question, clipped: false },
    });
  }
  return (
    <section
      aria-label="Muse"
      className="muse-panel"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
        e.stopPropagation();
        e.preventDefault();
        backOne();
      }}
    >
      <div className="muse-top">
        <button
          type="button"
          className="muse-logo"
          aria-label="Abrir muse.ai"
          title={tools ? "Abrir muse.ai neste painel" : "Abrir muse.ai"}
          disabled={opening || view.mode === "read" || !!pending}
          onClick={() => void open()}
        >
          <Star />
          Muse<span className="muse-badge">IA</span>
          {!tools && (
            <ArrowUpRight aria-hidden="true" className="muse-external" />
          )}
        </button>
        <button
          type="button"
          ref={setupButton}
          className={"muse-api" + (connected ? " is-ready" : "")}
          title={
            connected
              ? "Muse Spark conectado"
              : "Respostas no painel com a API do Muse Spark"
          }
          aria-label="Configurar respostas no painel"
          aria-expanded={setup}
          disabled={opening || view.mode === "read" || !!pending}
          onClick={() => {
            if (setup) closeSetup();
            else {
              warn("");
              showSetup(true);
            }
          }}
        >
          {!tools && <Cable aria-hidden="true" />}
          {connected ? "Spark" : "API"}
        </button>
        {tools}
        <button
          type="button"
          className="muse-close"
          title="Fechar o Muse"
          aria-label="Fechar o Muse"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      {setup ? (
        <div className="muse-review muse-setup">
          <button
            className="muse-back"
            type="button"
            disabled={opening}
            onClick={closeSetup}
          >
            <ArrowLeft aria-hidden="true" />
            Voltar
          </button>
          <h2 className="muse-title" tabIndex={-1} ref={heading}>
            Muse Spark
          </h2>
          <p className="muse-hint">
            Receba respostas neste painel pela API da Meta. O uso pode gerar
            cobrança e fica separado do chat em muse.ai.
          </p>
          {connected ? (
            <>
              <p className="muse-hint">
                Chave carregada nesta sessão. Fechar o painel ou ficar 15
                minutos sem enviar encerra a conexão.
              </p>
              <button
                className="muse-copy"
                type="button"
                onClick={() => {
                  channel.current?.close();
                  closeSetup();
                }}
              >
                <Unplug aria-hidden="true" /> Desconectar
              </button>
            </>
          ) : (
            <>
              <ol className="muse-instructions">
                <li>
                  {sharedMessaging ? (
                    <>
                      Na pasta do Orla, abra <strong>orla-muse</strong> e
                      escolha <strong>Ativar</strong>.
                    </>
                  ) : (
                    <>
                      Na pasta do Orla, execute{" "}
                      <code>./orla-muse --ativar</code> no terminal.
                    </>
                  )}
                </li>
                <li>
                  {sharedMessaging
                    ? "Clique em Conectar Muse Spark para iniciar a sessão."
                    : "Conecte abaixo e permita a comunicação com o aplicativo local."}
                </li>
                <li>
                  Informe a chave <strong>LLM_…</strong> só na janela do
                  sistema. O auxiliar não salva a chave.
                </li>
              </ol>
              <p className="muse-hint">
                Cada pergunta é independente. Você revisa o texto antes de
                enviar.
              </p>
              {pending === "connect" ? (
                <p role="status" className="muse-hint">
                  {sharedMessaging
                    ? "Aguardando a chave na janela do sistema…"
                    : "Aguardando autorização ou a janela da chave…"}
                </p>
              ) : (
                <button
                  type="button"
                  disabled={opening}
                  className="muse-copy"
                  onClick={() => void connect()}
                >
                  <Cable aria-hidden="true" /> Conectar Muse Spark
                </button>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="muse-error">
              {error}
            </p>
          )}
          {!sharedMessaging && (
            <button
              className="muse-plain"
              type="button"
              disabled={!!pending || opening}
              onClick={() => void revoke()}
            >
              Revogar permissão neste perfil
            </button>
          )}
        </div>
      ) : pending === "ask" ? (
        <div className="muse-review muse-wait">
          <Star large />
          <h2 className="muse-title" ref={heading} tabIndex={-1} role="status">
            Aguardando o Muse…
          </h2>
          <p className="muse-hint">
            Interromper a espera encerra a conexão. Uma consulta já enviada pode
            ser cobrada.
          </p>
          <button className="muse-copy" type="button" onClick={cancelSend}>
            Interromper espera
          </button>
        </div>
      ) : reply ? (
        <div className="muse-review">
          <button className="muse-back" type="button" onClick={backOne}>
            <ArrowLeft aria-hidden="true" />
            Editar texto
          </button>
          <h2 className="muse-title" ref={heading} tabIndex={-1}>
            Muse Spark
          </h2>
          {reply.partial && (
            <p role="status" className="muse-hint">
              Resposta parcial. O modelo atingiu o limite de saída.
            </p>
          )}
          <div
            className="muse-answer"
            role="region"
            aria-label="Resposta do Muse"
            tabIndex={0}
            dir="auto"
          >
            {reply.text}
          </div>
          {error && (
            <p role="alert" className="muse-error">
              {error}
            </p>
          )}
          <button
            className="muse-copy"
            type="button"
            onClick={() => void copyAnswer()}
          >
            <Copy aria-hidden="true" /> Copiar resposta
          </button>
          <button
            className="muse-plain"
            type="button"
            onClick={() => {
              setReply(null);
              warn("");
              if (manual) ask("");
              go({ mode: "start" });
              requestAnimationFrame(() => input.current?.focus());
            }}
          >
            Nova pergunta
          </button>
        </div>
      ) : view.mode === "start" ? (
        <>
          <div className="muse-body">
            <div className="muse-welcome">
              <Star large />
              <h2 className="muse-heading">
                Como posso
                <br />
                ajudar?
              </h2>
              <div className="muse-suggestions">
                <button
                  type="button"
                  className="muse-suggestion"
                  disabled={opening}
                  onClick={() => void suggest("read")}
                >
                  <FileText aria-hidden="true" />
                  Resumir esta página
                </button>
                <button
                  type="button"
                  className="muse-suggestion"
                  disabled={opening}
                  onClick={() => void suggest("organize")}
                >
                  <Layers aria-hidden="true" />
                  Organizar minhas abas
                </button>
              </div>
            </div>
          </div>
          <div className="muse-bottom">
            {counter}
            {error && (
              <p role="alert" className="muse-error">
                {error}
              </p>
            )}
            <div className="muse-composer">
              <textarea
                ref={input}
                rows={1}
                maxLength={limit}
                value={question}
                autoComplete="off"
                spellCheck={false}
                aria-label="Pergunte ao Muse"
                aria-describedby={counter ? countId : undefined}
                placeholder="Pergunte ao Muse"
                onChange={(e) => {
                  ask(e.target.value);
                  warn("");
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    !opening
                  ) {
                    e.preventDefault();
                    review();
                  }
                }}
              />
              <button
                type="button"
                className="muse-send"
                disabled={opening || (connected && !question.trim())}
                aria-label={
                  connected || question.trim()
                    ? "Revisar pergunta"
                    : "Abrir o chat do Muse"
                }
                title={
                  connected || question.trim()
                    ? "Revisar pergunta"
                    : "Abrir o chat do Muse"
                }
                onClick={review}
              >
                <Send aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="muse-review">
          <button
            type="button"
            className="muse-back"
            disabled={opening}
            ref={back}
            onClick={reset}
          >
            <ArrowLeft aria-hidden="true" />
            Voltar
          </button>
          {view.mode === "read" && (
            <p role="status" className="muse-hint">
              Preparando a prévia…
            </p>
          )}
          {view.mode === "choose" && (
            <>
              <h2 className="muse-title">Qual página?</h2>
              <p className="muse-hint">
                Escolha uma aba para revisar o texto. Se houver uma seleção, ela
                terá prioridade.
              </p>
              <div className="muse-choices">
                {view.tabs.map((tab) => (
                  <button
                    key={tab.id}
                    className="muse-suggestion"
                    type="button"
                    onClick={() => void suggest("read", tab)}
                  >
                    <span dir="auto">{tab.title}</span>
                    <ChevronRight aria-hidden="true" />
                  </button>
                ))}
              </div>
            </>
          )}
          {view.mode === "draft" && (
            <>
              <h2 id={label} className="muse-title">
                {view.draft.label}
              </h2>
              <p className="muse-hint" id={note}>
                {view.draft.clipped ? "Prévia parcial. " : ""}
                {connected
                  ? "Revise os dados pessoais. Só este texto vai à API da Meta. O uso pode gerar cobrança."
                  : "Revise o texto e retire dados pessoais. Depois de copiar, cole no chat em muse.ai."}
              </p>
              <textarea
                className="muse-draft"
                ref={preview}
                spellCheck={false}
                disabled={opening}
                autoComplete="off"
                maxLength={limit}
                aria-labelledby={label}
                aria-describedby={counter ? note + " " + countId : note}
                value={view.draft.text}
                onChange={(e) => {
                  warn("");
                  go({
                    mode: "draft",
                    draft: { ...view.draft, text: e.target.value },
                  });
                }}
              />
              {counter}
              {error && (
                <p role="alert" className="muse-error">
                  {error}
                </p>
              )}
              <button
                className="muse-copy"
                type="button"
                disabled={!view.draft.text.trim() || opening}
                onClick={() => (connected ? void sendDraft() : void open(true))}
              >
                {connected ? (
                  <>
                    <Send aria-hidden="true" />
                    Enviar à Meta
                  </>
                ) : (
                  <>
                    <Copy aria-hidden="true" />
                    Copiar e abrir o Muse
                  </>
                )}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
