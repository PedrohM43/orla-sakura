import { type ChatTurn, localModel } from "../core/companion";

declare const __ORLA_PANEL_NAME__: string;
const failures = {
  missing:
    "O componente do Orla para Windows não respondeu. Reabra o Orla pelo atalho atualizado.",
  unavailable:
    "Abra o Ollama no computador e tente de novo. O Orla usa a porta local 11434.",
  timeout:
    "O Ollama demorou para responder. Verifique se ele está aberto e tente novamente.",
  input: "Confira a mensagem e o modelo local escolhido.",
  model:
    "O modelo local está indisponível ou não aceita conversas. Escolha outro em Meu Muse.",
  answer:
    "O Ollama não concluiu a resposta. Tente uma mensagem mais curta ou escolha outro modelo.",
};
type Request =
  { action: "list" } | { action: "chat"; model: string; turns: ChatTurn[] };
type Result =
  | { type: "models"; models: string[] }
  | { type: "answer"; text: string; partial: boolean };

// Only the new tab can reach this one-shot native channel. No handler in
// worker.ts forwards chat requests from content scripts or external sites.
export function askLocal(
  request: Request,
  signal: AbortSignal,
): Promise<Result> {
  return new Promise((resolve, reject) => {
    if (
      window !== window.top ||
      location.pathname !== "/index.html" ||
      location.protocol !== "chrome-extension:" ||
      chrome.extension.inIncognitoContext
    ) {
      reject(Error("Abra Meu Muse na nova aba comum do Orla."));
      return;
    }
    if (signal.aborted) {
      reject(new DOMException("Cancelado", "AbortError"));
      return;
    }
    let port: chrome.runtime.Port | undefined;
    let done = false;
    const abort = () => finish(new DOMException("Cancelado", "AbortError"));
    const timer = window.setTimeout(
      () => finish(Error(failures.timeout)),
      request.action === "list" ? 12000 : 165000,
    );
    function finish(result: Result | Error) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      try {
        port?.disconnect();
      } catch {}
      if (result instanceof Error) reject(result);
      else resolve(result);
    }
    signal.addEventListener("abort", abort, { once: true });
    try {
      port = chrome.runtime.connectNative(
        typeof __ORLA_PANEL_NAME__ === "string"
          ? __ORLA_PANEL_NAME__
          : "org.orla.painel",
      );
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        finish(Error(failures.missing));
      });
      port.onMessage.addListener((data) => {
        if (
          request.action === "list" &&
          data?.type === "models" &&
          Array.isArray(data.models)
        ) {
          finish({
            type: "models",
            models: data.models.filter(localModel).slice(0, 128),
          });
        } else if (
          request.action === "chat" &&
          data?.type === "answer" &&
          typeof data.text === "string" &&
          data.text.trim()
        ) {
          finish({
            type: "answer",
            text: data.text.slice(0, 6000),
            partial: data.partial === true,
          });
        } else {
          const code =
            typeof data?.code === "string" && Object.hasOwn(failures, data.code)
              ? (data.code as keyof typeof failures)
              : "missing";
          finish(Error(failures[code]));
        }
      });
      port.postMessage({ op: "localAI", ...request });
    } catch {
      finish(Error(failures.missing));
    }
  });
}
