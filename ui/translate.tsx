// The panel owns the disposable translation worker. It is never active at startup.
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { extractText, translateLocal } from "../core/translate";
export function Translation({
  tab,
  close,
}: {
  tab: chrome.tabs.Tab;
  close: () => void;
}) {
  const [lines, set] = useState<string[]>([]);
  const [status, note] = useState("Lendo a página…");
  const [more, limit] = useState(false);
  useEffect(() => {
    const control = new AbortController();
    const run = async () => {
      const result = await chrome.scripting.executeScript({
        target: { tabId: tab.id! },
        func: extractText,
      });
      const data = result[0]?.result;
      if (!data?.texts.length)
        throw Error(
          "Selecione o texto em inglês que deseja traduzir e tente novamente.",
        );
      const latest = await chrome.tabs.get(tab.id!);
      if (latest.url !== tab.url || !latest.active)
        throw Error("A aba mudou. Tente novamente.");
      limit(data.truncated);
      const localized = await translateLocal(
        data.texts,
        control.signal,
        (n, total) =>
          note(
            n
              ? "Traduzindo " + n + " de " + total + " trechos…"
              : "Carregando modelo local…",
          ),
      );
      if (!control.signal.aborted) {
        set(localized);
        note("");
      }
    };
    void run().catch((e: Error) => {
      if (!control.signal.aborted) note(e.message);
    });
    return () => control.abort();
  }, [tab.id, tab.url]);
  return (
    <section className="translation">
      <div className="inline">
        <h3>Inglês → Português</h3>
        <button className="icon" aria-label="Fechar tradução" onClick={close}>
          <X size={16} />
        </button>
      </div>
      <small>Tradução automática neste dispositivo</small>
      {status && <p aria-live="polite">{status}</p>}
      {lines.map((line, i) => (
        <p key={i} lang="pt">
          {line}
        </p>
      ))}
      {more && lines.length > 0 && (
        <small>Leitura parcial. Selecione outro trecho para continuar.</small>
      )}
    </section>
  );
}
