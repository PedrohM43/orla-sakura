import { belongsHere } from "../core/context";
import { trustedUI, topSite } from "../core/frame";
import { settings, change, matches } from "../core/settings";
import { allowedSelector, hostname, parsePersonal } from "./personal";
import { countBlocks } from "./stats";
import { usingOrigin } from "./ublock";
import { visualCSS, type VisualIndex, type VisualPrefs } from "./visual";

type Sender = chrome.runtime.MessageSender;
let assets: Promise<VisualIndex> | undefined;
let pref: Promise<VisualPrefs> | undefined;
const getPrefs = () =>
  (pref ??= settings()
    .then(
      ({
        adBlock,
        hideAds,
        personalFilters,
        trusted,
        portugueseFilters,
        communityFilters,
        regionalFilters,
      }) => ({
        adBlock,
        hideAds,
        personalFilters,
        trusted,
        portugueseFilters,
        communityFilters,
        regionalFilters,
      }),
    )
    .catch((e) => {
      pref = undefined;
      throw e;
    }));
const getIndex = () =>
  (assets ??= fetch(chrome.runtime.getURL("rules/visual.json"))
    .then((r) => {
      if (!r.ok) throw Error("Índice visual indisponível.");
      return r.json() as Promise<VisualIndex>;
    })
    .catch((e) => {
      assets = undefined;
      throw e;
    }));

function site(raw?: string) {
  if (!raw || !/^https?:\/\//.test(raw)) return "";
  try {
    return new URL(raw).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return "";
  }
}
async function style(s: Sender) {
  const tabId = s.tab?.id,
    doc = s.documentId;
  const host = site(s.url);
  if (
    !tabId ||
    !doc ||
    !host ||
    (s.tab && !belongsHere(s.tab)) ||
    s.origin !== new URL(s.url!).origin
  )
    return;
  // A cross-site frame follows the exception of the main site. Domain-
  // specific CSS always follows the frame's own hostname, not its parent.
  const main =
    s.frameId === 0
      ? host
      : site((await chrome.webNavigation.getFrame({ tabId, frameId: 0 }))?.url);
  if (!main) return;
  const p = { ...(await getPrefs()) };
  if (usingOrigin()) p.hideAds = false;
  if (
    !p.adBlock ||
    matches(main, p.trusted) ||
    (!p.hideAds && !p.personalFilters)
  )
    return;
  const css = visualCSS(await getIndex(), p, host, main);
  if (css.trim())
    await chrome.scripting.insertCSS({
      target: { tabId, documentIds: [doc] },
      css,
      origin: "USER" as chrome.scripting.StyleOrigin,
    });
}
async function picker(tabId: number, expectedHost?: string) {
  const tab = await chrome.tabs.get(tabId);
  const host = site(tab.url);
  if (
    !host ||
    !hostname(host) ||
    !belongsHere(tab) ||
    !tab.active ||
    tab.pendingUrl ||
    (expectedHost !== undefined && expectedHost !== host)
  )
    throw Error("Selecione uma página comum e aguarde o carregamento.");
  const p = await getPrefs();
  if (!p.adBlock || matches(host, p.trusted))
    throw Error("Ative o bloqueador neste site primeiro.");
  const main = await chrome.webNavigation.getFrame({ tabId, frameId: 0 });
  if (!main?.documentId || site(main.url) !== host)
    throw Error("A página mudou. Tente novamente.");
  await chrome.scripting.executeScript({
    target: { tabId, documentIds: [main.documentId] },
    files: ["picker.js"],
    world: "ISOLATED",
  });
}
async function commit(s: Sender, selector: unknown) {
  if (
    !topSite(s) ||
    !s.tab?.active ||
    s.tab.pendingUrl ||
    !s.documentId ||
    typeof selector !== "string" ||
    !allowedSelector(selector)
  )
    throw Error("Elemento indisponível.");
  const host = site(s.url);
  if (!hostname(host) || host !== site(s.tab.url))
    throw Error("A página mudou.");
  const filter = host + "##" + selector;
  await change((p) => {
    if (!p.adBlock || matches(host, p.trusted))
      throw Error("A proteção está pausada aqui.");
    const old = p.personalFilters
      .split("\n")
      .filter((r) => r.trim() !== host + "#@#" + selector)
      .join("\n")
      .trim();
    const personalFilters = old.split("\n").includes(filter)
      ? old
      : [old, filter].filter(Boolean).join("\n");
    if (
      parsePersonal(personalFilters).cosmetic.some(
        (r) => r.keep && matches(host, [r.host]) && r.selector === selector,
      )
    )
      throw Error("Existe uma exceção deste elemento.");
    return { personalFilters };
  });
  await chrome.scripting.insertCSS({
    target: { tabId: s.tab.id!, documentIds: [s.documentId] },
    css: selector + "{display:none!important}",
    origin: "USER" as chrome.scripting.StyleOrigin,
  });
}
export function trackShield(sync: () => Promise<void>) {
  countBlocks();
  chrome.storage.local.onChanged.addListener((changes) => {
    if (changes.prefs) pref = undefined;
  });
  chrome.runtime.onMessage.addListener((m, s, respond) => {
    if (s.id !== chrome.runtime.id) return;
    if (m?.cmd === "orla-shield-page") {
      // A frame can disappear or be replaced while Chromium loads the CSS.
      void style(s).catch(() => {});
      return;
    }
    if (
      m?.cmd !== "orla-shield-select" &&
      m?.cmd !== "orla-shield-save" &&
      m?.cmd !== "orla-shield-reload"
    )
      return;
    void (async () => {
      if (m.cmd === "orla-shield-save") await commit(s, m.selector);
      else {
        if (
          !(await trustedUI(s)) ||
          !Number.isInteger(m.id) ||
          typeof m.host !== "string"
        )
          throw Error("Página inválida.");
        if (m.cmd === "orla-shield-reload") {
          await sync();
          const tab = await chrome.tabs.get(m.id);
          if (
            !tab.active ||
            !belongsHere(tab) ||
            tab.pendingUrl ||
            !site(tab.url) ||
            site(tab.url) !== m.host
          )
            throw Error("A aba mudou.");
          await chrome.tabs.reload(m.id);
        } else await picker(m.id, m.host);
      }
    })().then(
      () => respond({ ok: true }),
      () =>
        respond({
          error:
            "Não foi possível selecionar o elemento. Confira a aba e os filtros do site.",
        }),
    );
    return true;
  });
  chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create(
      {
        id: "orla-block-element",
        title: "Bloquear elemento com o Orla",
        contexts: ["page", "image", "link"],
        documentUrlPatterns: ["http://*/*", "https://*/*"],
      },
      () => {
        void chrome.runtime.lastError;
      },
    );
  });
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === "orla-block-element" && tab?.id && belongsHere(tab))
      void picker(tab.id).catch(() => {});
  });
}
