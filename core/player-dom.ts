declare const __ORLA_PLAYER_ART__: Record<string, string>;
const icons = new Map<string, SVGElement>();
export function icon(key: string) {
  if (!icons.has(key)) {
    const doc = new DOMParser().parseFromString(
      __ORLA_PLAYER_ART__[key],
      "image/svg+xml",
    );
    const source = doc.documentElement;
    if (source.localName !== "svg") return document.createTextNode("");
    // Input is local build-time Lucide artwork. Never insert a site's markup.
    function copy(el: Element) {
      const dest = document.createElementNS(
        "http://www.w3.org/2000/svg",
        el.localName,
      );
      for (const item of el.attributes)
        dest.setAttribute(item.name, item.value);
      for (const child of el.children) dest.append(copy(child));
      return dest;
    }
    const svg = copy(source);
    svg.setAttribute("aria-hidden", "true");
    icons.set(key, svg);
  }
  return icons.get(key)!.cloneNode(true);
}
export function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  text?: string,
) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}
export function nameButton(b: HTMLButtonElement, t: string, g?: string) {
  if (b.title === t && b.childNodes.length) return;
  b.title = t;
  b.setAttribute("aria-label", t);
  if (g) b.replaceChildren(icon(g));
}
export function button(
  glyph: string,
  title: string,
  click: (e: MouseEvent) => void,
  cls = "",
  label = false,
) {
  const b = node("button", cls);
  b.type = "button";
  nameButton(b, title, glyph);
  if (label) b.append(node("span", "", title));
  b.addEventListener("click", (e) => {
    if (!e.isTrusted) return;
    e.preventDefault();
    e.stopPropagation();
    click(e);
  });
  return b;
}
export function surfaceRoot(el: HTMLElement, css: string) {
  const shadow = el.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  shadow.adoptedStyleSheets = [sheet];
  el.dir = "ltr";
  el.lang = "pt-BR";
  return shadow;
}
