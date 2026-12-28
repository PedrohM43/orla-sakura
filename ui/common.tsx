import { useEffect, useState, type ReactNode } from "react";
import { ChevronRight, Check, Plus, X } from "lucide-react";
import {
  validLink,
  change,
  settings,
  defaults,
  type Settings,
} from "../core/settings";
export function usePrefs() {
  const [p, set] = useState(defaults);
  useEffect(() => {
    let generation = 0;
    const refresh = async () => {
      const id = ++generation;
      const current = await settings();
      if (id === generation) set(current);
    };
    void refresh();
    const listener = (d: Record<string, chrome.storage.StorageChange>) => {
      if (d.prefs) void refresh();
    };
    chrome.storage.onChanged.addListener(listener);
    return () => {
      generation++;
      chrome.storage.onChanged.removeListener(listener);
    };
  }, []);
  return p;
}
export type Props = {
  p: Settings;
  show: (name: string) => void;
  toast: (text: string) => void;
  dismiss?: () => void;
};
export function Row({
  children,
  action,
  tip,
}: {
  children: ReactNode;
  action: () => void;
  tip?: string;
}) {
  return (
    <button className="row" title={tip} onClick={action}>
      {children}
      <ChevronRight size={16} />
    </button>
  );
}
export function Toggle({
  label,
  value,
  set,
  sub,
}: {
  label: string;
  value: boolean;
  set: (v: boolean) => void;
  sub?: string;
}) {
  return (
    <button
      className="row"
      role="switch"
      aria-checked={value}
      onClick={() => set(!value)}
    >
      <span>
        {label}
        {sub && <small>{sub}</small>}
      </span>
      <i className={"switch " + (value ? "on" : "")} />
    </button>
  );
}
export function Chooser({
  options,
  value,
  set,
}: {
  options: Record<string, string>;
  value: string;
  set: (v: string) => void;
}) {
  return (
    <div className="choices">
      {Object.entries(options).map(([key, text]) => (
        <button aria-pressed={key === value} key={key} onClick={() => set(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}
export function DomainList({
  p,
  field,
  toast,
}: {
  p: Settings;
  field: "trusted" | "exclude" | "blocked";
  toast: Props["toast"];
}) {
  const [raw, set] = useState("");
  const save = (edit: (domains: string[]) => string[]) =>
    change((latest) => {
      const domains = edit(latest[field]);
      if (domains.length > 200) throw Error("O limite é de 200 entradas.");
      return { [field]: domains };
    }).catch((e) =>
      toast(e instanceof Error ? e.message : "Não foi possível salvar."),
    );
  return (
    <>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            const host = new URL(validLink(raw)).hostname.replace(/\.$/, "");
            if (
              !/^[a-z0-9.-]+$/.test(host) ||
              host === "localhost" ||
              p[field].length >= 200
            )
              throw Error("Confira o domínio ou o limite de 200 entradas.");
            void save((domains) => [...new Set([...domains, host])]);
            set("");
          } catch {
            toast("Informe um domínio válido.");
          }
        }}
      >
        <input
          value={raw}
          placeholder="exemplo.com"
          aria-label="Domínio"
          onChange={(e) => set(e.target.value)}
        />
        <button className="solid" aria-label="Adicionar domínio">
          <Plus size={17} />
        </button>
      </form>
      {p[field].map((d) => (
        <button
          className="row"
          key={d}
          onClick={() => save((domains) => domains.filter((x) => x !== d))}
        >
          {d}
          <X size={16} />
        </button>
      ))}
    </>
  );
}
export function launch(url: string) {
  if (
    !/^https?:\/\//.test(url) &&
    !/^chrome:\/\/(settings|extensions|downloads|history|bookmarks|discards|newtab|flags|version)(\/|$)/.test(
      url,
    )
  )
    throw Error("Destino não permitido.");
  return chrome.tabs.create({ url });
}
export function Submit({ children }: { children: ReactNode }) {
  return (
    <button className="solid" type="submit">
      <Check size={16} />
      {children}
    </button>
  );
}
