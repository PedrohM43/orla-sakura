import { useState } from "react";
import { Check, Globe, Plus, RotateCcw } from "lucide-react";
import { type AppLink } from "../core/apps";
import { type Space, siteAddress } from "../core/spaces";
import {
  collections,
  collectionSite,
  type Collection,
  type SiteChoice,
} from "../core/space-sites";
import { AppIcon } from "./glyphs";

export function SiteMark({ site }: { site?: SiteChoice }) {
  if (!site) return <Globe />;
  const id = site.id;
  if (id === "netflix")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#c80d1a" d="M5 2h4v19l-4 1zm10 0h4v20l-4-1z" />
        <path fill="#ff2735" d="M5 2h4l10 20-4.6-1z" />
      </svg>
    );
  if (id === "crunchyroll")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#ff762a"
          d="M22.8 9A11 11 0 1 0 11 23 9.1 9.1 0 1 1 22.8 9ZM20 17a6 6 0 1 1-6-9 4.9 4.9 0 0 0 6 9Z"
        />
      </svg>
    );
  if (id === "prime")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect width="24" height="24" rx="6" fill="#08a6ef" />
        <path fill="white" d="M9 5v10l8-5z" />
        <path
          fill="none"
          stroke="white"
          strokeLinecap="round"
          strokeWidth="1.8"
          d="M4 16q7 6 16 0"
        />
      </svg>
    );
  if (id === "messenger")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#8692ff"
          d="M12 1a10.6 10.6 0 0 0-7.7 18l.2 4 4-2a11 11 0 1 0 3.5-20"
        />
        <path fill="white" d="m5 15 5-7 4 3 5-3-5 7-4-3z" />
      </svg>
    );
  if (id === "max" || id === "disney")
    return (
      <b aria-hidden="true" className={"os-brand-" + id}>
        {id === "max" ? "M" : "D+"}
      </b>
    );
  if (["whatsapp", "instagram", "discord", "telegram", "x"].includes(id))
    return <AppIcon id={id} name={site.name} />;
  return <Globe />;
}

function choice(url: string): SiteChoice {
  const { host } = new URL(url);
  const site = collectionSite(host);
  return site?.url === url ? site : { id: "custom", name: host, url };
}

export function CollectionEditor({
  kind,
  space,
  apps,
  save,
}: {
  kind: Collection;
  space: Space;
  apps: AppLink[];
  save: (urls: string[]) => void;
}) {
  const [selected, select] = useState(() =>
    space.order
      .slice(0, space.layout)
      .flatMap((i) => (space.slots[i].url ? [space.slots[i].url!] : [])),
  );
  const [extra, add] = useState<string[]>([]);
  const [value, set] = useState("");
  const [error, warn] = useState("");
  const catalog = new Map(collections[kind].map((site) => [site.url, site]));
  for (const url of [
    ...space.slots.flatMap((s) => (s.url ? [s.url] : [])),
    ...extra,
  ])
    if (!catalog.has(url)) catalog.set(url, choice(url));
  if (kind === "conversation") {
    for (const app of apps) {
      if (!app.id.startsWith("custom-")) continue;
      try {
        const url = siteAddress(app.url);
        if (!catalog.has(url)) catalog.set(url, { ...app, url });
      } catch {
        /* A rail shortcut may contain a search or fragment. */
      }
    }
  }
  function toggle(url: string) {
    warn("");
    if (selected.includes(url)) select(selected.filter((u) => u !== url));
    else if (selected.length < 4) select([...selected, url]);
    else warn("A grade comporta quatro páginas. Desmarque uma para trocar.");
  }
  function include() {
    try {
      const url = siteAddress(value);
      if (selected.includes(url)) return warn("Este site já está selecionado.");
      if (selected.length === 4)
        return warn("Desmarque uma página antes de adicionar outra.");
      if (!catalog.has(url)) add([...extra, url]);
      toggle(url);
      set("");
    } catch {
      warn("Use um site HTTPS sem credenciais, parâmetros ou fragmentos.");
    }
  }
  return (
    <div className="os-collection">
      <p>
        {kind === "conversation"
          ? "Os apps usam a sessão da barra lateral. Se uma conta estiver desconectada, entre no próprio site."
          : "Escolha os sites de filmes, séries e animes que vão abrir juntos. A reprodução depende de cada serviço."}
      </p>
      <div className="os-flex">
        <strong aria-live="polite">{selected.length} de 4 páginas</strong>
        <div className="os-fill" />
        <button
          onClick={() => {
            warn("");
            set("");
            select(collections[kind].slice(0, 3).map((s) => s.url));
          }}
        >
          <RotateCcw /> Usar padrão
        </button>
      </div>
      <div className="os-choices" role="group" aria-label="Páginas do espaço">
        {[...catalog.values()].map((site) => {
          const n = selected.indexOf(site.url);
          const address = new URL(site.url);
          const urlLabel =
            address.host + (address.pathname === "/" ? "" : address.pathname);
          return (
            <button
              type="button"
              role="checkbox"
              key={site.url}
              aria-checked={n >= 0}
              aria-label={site.id === "custom" ? urlLabel : site.name}
              title={site.url}
              onClick={() => toggle(site.url)}
            >
              <SiteMark site={site} />
              <span dir="auto">
                {site.name}
                <small dir="ltr">{urlLabel}</small>
              </span>
              <b aria-hidden="true">{n >= 0 ? n + 1 : ""}</b>
            </button>
          );
        })}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          include();
        }}
      >
        <label htmlFor="os-extra">Adicionar site</label>
        <div className="os-flex">
          <input
            id="os-extra"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={value}
            onChange={(e) => {
              set(e.target.value);
              warn("");
            }}
            maxLength={2048}
            placeholder="https://exemplo.com"
          />
          <button
            className="os-neutral"
            aria-label="Adicionar à seleção"
            title="Adicionar à seleção"
            disabled={!value.trim()}
          >
            <Plus />
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      <button
        className="os-strong"
        disabled={!selected.length || !!value.trim()}
        onClick={() => save(selected)}
      >
        <Check /> Salvar e abrir
      </button>
    </div>
  );
}
