// Only extension pages instantiate this channel, after a user click. No
// content-script message handler, endpoint parameter, storage or shared port.
const host = "org.orla.muse";
const permission: chrome.permissions.Permissions = {
  permissions: ["nativeMessaging"],
};
const model = "muse-spark-1.3";
export type MuseAnswer = { text: string; partial: boolean };

// Windows also uses native messaging for the WebView2 panel. Only an
// optional permission can be requested or revoked for Muse separately.
export function nativeMessagingRequired(): boolean {
  const { permissions } = chrome.runtime.getManifest();
  return permissions?.includes("nativeMessaging") === true;
}

const explanations = {
  permission: "Permita a comunicação com o aplicativo local para continuar.",
  closed: "Sessão encerrada. Para enviar, conecte o Muse Spark de novo.",
  missing:
    "O auxiliar não respondeu. Ative o orla-muse na pasta do Orla e tente de novo.",
  cancelled: "Conexão cancelada. Nenhum texto foi enviado.",
  prompt:
    "Não foi possível abrir a janela da chave. Verifique sua sessão gráfica.",
  key: "Use uma chave da Meta Model API que comece com LLM_.",
  denied: "A Meta recusou o acesso. Confira a chave e conecte novamente.",
  quota: "O limite de uso da Meta foi atingido. Tente mais tarde.",
  billing: "Confira o saldo da sua conta da Meta Model API.",
  input: "A pergunta não foi aceita. Confira o texto ou reduza o tamanho.",
  transport: "O auxiliar precisa do curl fornecido pelo sistema.",
  network:
    "A resposta não chegou. Confira sua conexão antes de tentar de novo.",
  response: "A resposta do Muse Spark veio em um formato inesperado.",
  timeout: "Tempo de espera esgotado. A sessão foi fechada.",
};
function failure(code: unknown): Error {
  const reason =
    typeof code === "string" && Object.hasOwn(explanations, code)
      ? (code as keyof typeof explanations)
      : "response";
  return new Error(explanations[reason]);
}

export class MuseChannel {
  private port?: chrome.runtime.Port;
  private ended = false;
  private ready = false;
  private cancel?: (error: Error) => void;
  private removed = (p: chrome.permissions.Permissions) => {
    if (p.permissions?.includes("nativeMessaging"))
      this.close(failure("closed"));
  };
  constructor(private onClosed: (reason?: Error) => void) {}

  async connect(): Promise<void> {
    let allowed = nativeMessagingRequired();
    if (!allowed) {
      try {
        allowed = await chrome.permissions.request(permission);
      } catch {}
    }
    if (this.ended) return;
    if (!allowed) throw failure("permission");
    try {
      this.port = chrome.runtime.connectNative(host);
      chrome.permissions.onRemoved.addListener(this.removed);
    } catch {
      throw failure("missing");
    }
    this.port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      this.close(failure(this.ready ? "closed" : "missing"));
    });
    const info = await this.exchange({ op: "probe" }, 10000);
    if (info.type !== "host" || info.protocol !== 1 || info.model !== model)
      throw failure("missing");
    const paired = await this.exchange({ op: "connect" }, 120000);
    if (paired.type !== "ready" || paired.model !== model)
      throw failure("response");
    this.ready = true;
  }

  async ask(text: string): Promise<MuseAnswer> {
    if (!this.ready || this.ended) throw failure("closed");
    if (!text.trim() || text.length > 16000) throw failure("input");
    const response = await this.exchange({ op: "ask", text }, 85000);
    if (
      response.type !== "answer" ||
      typeof response.text !== "string" ||
      !response.text.trim() ||
      response.text.length > 65536 ||
      typeof response.partial !== "boolean"
    )
      throw failure("response");
    return { text: response.text, partial: response.partial };
  }

  private exchange(message: { op: string; text?: string }, timeout: number) {
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const port = this.port;
      if (!port || this.ended || this.cancel) return reject(failure("closed"));
      const finish = () => {
        clearTimeout(timer);
        port.onMessage.removeListener(receive);
        this.cancel = undefined;
      };
      const receive = (value: unknown) => {
        finish();
        if (!value || typeof value !== "object")
          return reject(failure("response"));
        const data = value as Record<string, unknown>;
        if (data.type === "error") {
          const e = failure(data.code);
          if (data.code === "denied" || data.code === "closed") this.close(e);
          return reject(e);
        }
        resolve(data);
      };
      const timer = setTimeout(() => this.close(failure("timeout")), timeout);
      this.cancel = (error) => {
        finish();
        reject(error);
      };
      port.onMessage.addListener(receive);
      try {
        port.postMessage(message);
      } catch {
        this.close(failure("closed"));
      }
    });
  }

  close(reason?: Error) {
    if (this.ended) return;
    this.ended = true;
    chrome.permissions.onRemoved.removeListener(this.removed);
    this.ready = false;
    this.cancel?.(reason || failure("closed"));
    this.port?.disconnect();
    this.port = undefined;
    this.onClosed(reason);
  }
}

export async function revokeMuse() {
  if (nativeMessagingRequired()) return false;
  try {
    if (await chrome.permissions.contains(permission))
      return await chrome.permissions.remove(permission);
    return true;
  } catch {
    return false;
  }
}
