// This function is serialized into an isolated content-script world.
// Only visible text or a selection is returned. Never read form values or HTML.
export function extractText() {
  const active = document.activeElement;
  if (active?.matches("input,textarea,select,[contenteditable=true]"))
    return { texts: [], truncated: false };
  const selection = document.getSelection()?.toString().trim();
  const root =
    document.querySelector("article,main,[role=main]") || document.body;
  const selected = selection ? [selection] : [];
  const nodes = selection
    ? []
    : root.querySelectorAll("h1,h2,h3,h4,p,blockquote,li,figcaption,td");
  let length = selection?.length || 0;
  let truncated = length > 16000;
  for (const el of nodes) {
    if (
      el.closest(
        "script,style,nav,aside,form,footer,dialog,[hidden],[aria-hidden=true],[contenteditable],pre,code",
      ) ||
      el.querySelector(
        "p,blockquote,li,textarea,select,input,[contenteditable]",
      ) ||
      !el.getClientRects().length
    )
      continue;
    const text = (el as HTMLElement).innerText?.trim();
    if (!text) continue;
    selected.push(text);
    length += text.length;
    if (length > 16000 || selected.length >= 100) {
      truncated = true;
      break;
    }
  }
  const texts: string[] = [];
  length = 0;
  for (const block of selected) {
    let str = block.replace(/\s+/g, " ").slice(0, 16000 - length);
    length += str.length;
    while (str) {
      let end = str.length;
      if (end > 550) {
        const part = str.slice(0, 550);
        const sent = Math.max(
          part.lastIndexOf(". "),
          part.lastIndexOf("! "),
          part.lastIndexOf("? "),
        );
        end =
          sent > 150
            ? sent + 1
            : part.lastIndexOf(" ") > 0
              ? part.lastIndexOf(" ")
              : 550;
      }
      texts.push(str.slice(0, end));
      str = str.slice(end).trimStart();
    }
  }
  return { texts, truncated };
}

async function readModel(key: string, signal: AbortSignal) {
  const response = await fetch(chrome.runtime.getURL("model/" + key + ".gz"), {
    signal,
  });
  if (!response.ok || !response.body)
    throw Error("Arquivo de tradução ausente.");
  return new Response(
    response.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
}
export async function translateLocal(
  texts: string[],
  signal: AbortSignal,
  progress: (n: number, total: number) => void,
) {
  if (signal.aborted) throw new DOMException("Cancelada", "AbortError");
  const worker = new Worker(
    chrome.runtime.getURL("model/translator-worker.js"),
  );
  let sequence = 0;
  const call = (name: string, args: unknown[], transfer: Transferable[] = []) =>
    new Promise<any>((resolve, reject) => {
      if (signal.aborted)
        return reject(new DOMException("Cancelada", "AbortError"));
      const id = ++sequence;
      const timer = setTimeout(
        () => fail(Error("Tempo de tradução excedido.")),
        90000,
      );
      const abort = () => fail(new DOMException("Cancelada", "AbortError"));
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
      };
      const fail = (error: Error) => {
        finish();
        reject(error);
      };
      signal.addEventListener("abort", abort, { once: true });
      worker.onmessage = ({ data }) => {
        if (data.id !== id) return;
        finish();
        if (data.error)
          reject(Error("O motor local não conseguiu traduzir este trecho."));
        else resolve(data.result);
      };
      worker.onerror = () =>
        fail(Error("Modelo local indisponível neste dispositivo."));
      worker.postMessage({ id, name, args }, transfer);
    });
  try {
    progress(0, texts.length);
    await call("initialize", [{ cacheSize: 0, useNativeIntGemm: false }]);
    const [model, shortlist, vocab] = await Promise.all(
      ["model", "lexicalShortlist", "vocab"].map((key) =>
        readModel(key, signal),
      ),
    );
    const pair = { from: "en", to: "pt" };
    await call(
      "loadTranslationModel",
      [pair, { model, shortlist, vocabs: [vocab] }],
      [model, shortlist, vocab],
    );
    const results: string[] = [];
    for (let i = 0; i < texts.length; i += 4) {
      const batch = texts
        .slice(i, i + 4)
        .map((text) => ({ text, html: false, qualityScores: false }));
      const output = await call("translate", [
        { models: [pair], texts: batch },
      ]);
      if (!Array.isArray(output) || output.length !== batch.length)
        throw Error("Resposta local incompleta.");
      for (const line of output) {
        if (typeof line?.target?.text !== "string")
          throw Error("Resposta local inválida.");
        results.push(line.target.text);
      }
      progress(results.length, texts.length);
    }
    return results;
  } finally {
    worker.terminate();
  }
}
