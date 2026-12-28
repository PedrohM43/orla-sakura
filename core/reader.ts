import { Readability } from "@mozilla/readability";
const article = new Readability(document.cloneNode(true) as Document, {
  maxElemsToParse: 40000,
}).parse();
if (article?.textContent) {
  const host = document.createElement("div");
  host.setAttribute(
    "style",
    "position:fixed!important;inset:0!important;z-index:2147483647!important;background:#f8f6ee!important;overflow:auto!important;",
  );
  const root = host.attachShadow({ mode: "closed" });
  const body = document.createElement("article");
  body.style.cssText =
    "max-width:680px;margin:auto;padding:48px 28px 120px;color:#233832;font:21px/1.75 Georgia,serif;white-space:pre-line;overflow-wrap:anywhere;";
  const title = document.createElement("h1");
  title.textContent = article.title || document.title;
  const close = document.createElement("button");
  close.textContent = "Sair da leitura  ×";
  close.style.cssText =
    "position:sticky;top:16px;padding:10px 20px;background:#183c37;color:white;border:0;border-radius:24px;cursor:pointer;font:15px system-ui";
  const esc = (e: KeyboardEvent) => {
    if (e.key === "Escape") finish();
  };
  function finish() {
    host.remove();
    removeEventListener("keydown", esc, true);
  }
  close.onclick = finish;
  addEventListener("keydown", esc, true);
  body.append(
    close,
    title,
    document.createTextNode(article.textContent.trim()),
  );
  root.append(body);
  document.documentElement.append(host);
  close.focus();
  true;
} else throw Error("Nenhum artigo encontrado.");
