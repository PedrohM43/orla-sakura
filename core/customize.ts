// The editor accepts declarations for four size tokens only. Never send
// a raw user-supplied stylesheet, selector, URL or expression to the DOM.
export const ranges = {
  "--panel-width": [350, 560],
  "--search-width": [560, 820],
  "--tile-gap": [4, 28],
  "--text-size": [13, 18],
} as const;
export function rules(input: string) {
  if (typeof input !== "string" || input.length > 400)
    throw Error("Use até 400 caracteres.");
  const result: Record<string, string> = {};
  for (const declaration of input.split(";")) {
    if (!declaration.trim()) continue;
    const pair = declaration.match(
      /^\s*(--[a-z-]+)\s*:\s*([1-9]\d{0,2})px\s*$/,
    );
    if (!pair || !Object.hasOwn(ranges, pair[1]))
      throw Error(
        "Use somente as propriedades listadas com um valor inteiro em px.",
      );
    const name = pair[1] as keyof typeof ranges;
    if (Object.hasOwn(result, name)) throw Error("Propriedade repetida.");
    const [min, max] = ranges[name];
    if (+pair[2] < min || +pair[2] > max)
      throw Error(
        "Escolha um valor de " + min + " a " + max + "px para " + name + ".",
      );
    result[name] = pair[2] + "px";
  }
  return result;
}
export function safeRules(input: string) {
  try {
    return rules(input);
  } catch {
    return {};
  }
}
export const directions = {
  left: "← Esquerda",
  right: "→ Direita",
  up: "↑ Para cima",
  down: "↓ Para baixo",
};
export const motions = {
  back: "Voltar",
  forward: "Avançar",
  top: "Início da página",
  bottom: "Fim da página",
  reload: "Recarregar",
  off: "Sem ação",
};
export type Gestures = Record<keyof typeof directions, keyof typeof motions>;
export const defaultGestures: Gestures = {
  left: "back",
  right: "forward",
  up: "top",
  down: "reload",
};

export const localActions = {
  commands: "Paleta de comandos",
  panel: "Meu espaço",
  privacy: "Privacidade",
  options: "Personalizar",
  performance: "Desempenho",
  vault: "Cofre",
  permissions: "Permissões por site",
  extensions: "Extensões",
  clear: "Menu de limpeza",
  controls: "Atalhos e gestos",
};
export type Action = keyof typeof localActions;
export type Bindings = Partial<Record<Action, string>>;
export const defaultKeys: Bindings = { commands: "Ctrl+K" };
export function keyOf(
  event: Pick<
    KeyboardEvent,
    "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"
  >,
) {
  const key = event.key.toUpperCase();
  if (
    !/^[A-Z0-9]$/.test(key) ||
    !(event.ctrlKey || event.metaKey || event.altKey) ||
    (event.ctrlKey && event.metaKey)
  )
    return "";
  return [
    event.ctrlKey || event.metaKey ? "Ctrl" : "",
    event.altKey ? "Alt" : "",
    event.shiftKey ? "Shift" : "",
    key,
  ]
    .filter(Boolean)
    .join("+");
}
export function label(value: string | undefined, mac: boolean) {
  if (!value) return "Sem atalho";
  return value
    .replace("Ctrl", mac ? "⌘" : "Ctrl")
    .replace("Alt", mac ? "⌥" : "Alt")
    .replaceAll("+", " ");
}
export function bind(
  keys: Bindings,
  action: Action,
  shortcut: string,
): Bindings {
  if (
    shortcut &&
    Object.entries(keys).some(([k, v]) => k !== action && v === shortcut)
  )
    throw Error("Essa combinação já está em uso no Orla.");
  return { ...keys, [action]: shortcut };
}
