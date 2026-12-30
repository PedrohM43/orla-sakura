import { belongsHere } from "./context";
async function viewport(tab: chrome.tabs.Tab) {
  const [active] = await chrome.tabs.query({
    windowId: tab.windowId,
    active: true,
  });
  if (active.id !== tab.id || active.url !== tab.url)
    throw Error("A aba mudou durante a captura.");
  const url = await chrome.tabs
    .captureVisibleTab(tab.windowId, {
      format: "png",
    })
    .catch((e: Error) => {
      if (/activeTab|<all_urls>/.test(e.message))
        throw Error(
          "Abra o painel pelo ícone do Orla ou por Alt+Shift+O nesta aba e tente novamente.",
        );
      throw e;
    });
  const [again] = await chrome.tabs.query({
    windowId: tab.windowId,
    active: true,
  });
  if (again.id !== tab.id || again.url !== tab.url)
    throw Error("A aba mudou durante a captura.");
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}
export async function capture(tab: chrome.tabs.Tab, crop: boolean) {
  if (
    !tab.id ||
    !/^https?:\/\//.test(tab.url || "") ||
    !belongsHere(tab) ||
    !tab.active ||
    (tab.splitViewId ?? -1) >= 0
  )
    throw Error("Use uma aba da web ativa e fora do modo dividido.");
  const tabId = tab.id;
  const canvas = document.createElement("canvas"),
    context = canvas.getContext("2d")!;
  if (crop) {
    const rect = await chrome.tabs.sendMessage(
      tabId,
      { cmd: "crop" },
      { frameId: 0 },
    );
    if (!rect || rect.w < 2 || rect.h < 2) return false;
    const img = await viewport(tab),
      sx = img.width / rect.vw,
      sy = img.height / rect.vh;
    canvas.width = rect.w * sx;
    canvas.height = rect.h * sy;
    context.drawImage(img, -rect.x * sx, -rect.y * sy);
  } else {
    const [m] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => ({
        x: scrollX,
        y: scrollY,
        h: Math.max(document.documentElement.scrollHeight, innerHeight),
        w: innerWidth,
        v: innerHeight,
      }),
    });
    const { x, y, h, w, v } = m.result!;
    if (!v || h > v * 40) throw Error("Página muito longa. Use o recorte.");
    const scroll = async (top: number, left = 0) => {
      const current = await chrome.tabs.get(tabId);
      if (!current.active || current.url !== tab.url)
        throw Error("A aba mudou durante a captura.");
      return (
        await chrome.scripting.executeScript({
          target: { tabId },
          func: (top, left) => {
            scrollTo({ left, top, behavior: "instant" });
            return [scrollY, innerWidth, innerHeight];
          },
          args: [top, left],
        })
      )[0].result!;
    };
    try {
      for (let pos = 0; pos < h; pos += v) {
        const [actual, cw, ch] = await scroll(pos);
        if (
          w !== cw ||
          v !== ch ||
          actual > pos + 1 ||
          actual + v < Math.min(h, pos + v) - 1
        )
          throw Error("Layout da página incompatível com captura.");
        await new Promise((resolve) => setTimeout(resolve, 590));
        const image = await viewport(tab),
          scale = image.height / v;
        if (!pos) {
          if (h * scale > 32000 || image.width * h * scale > 64000000)
            throw Error("Imagem muito grande. Use o recorte.");
          canvas.width = image.width;
          canvas.height = Math.round(h * scale);
        }
        context.drawImage(image, 0, Math.round(actual * scale));
      }
    } finally {
      await scroll(y, x).catch(() => {});
    }
  }
  const png = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) =>
      b ? resolve(b) : reject(Error("Erro ao criar imagem.")),
    ),
  );
  const data = URL.createObjectURL(png);
  try {
    await chrome.downloads.download({
      url: data,
      filename: "Orla-" + Date.now() + ".png",
      saveAs: true,
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(data), 60000);
  }
  return true;
}
