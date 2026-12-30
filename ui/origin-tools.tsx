import { useEffect, useState } from "react";
import {
  Activity,
  ListFilter,
  Settings2,
  SlidersHorizontal,
  VenetianMask,
  ArrowUpRight,
} from "lucide-react";
import type { OriginStats } from "../shields/ublock";
import identity from "../extensions/ublock/identity.json";
import { isPrivate } from "../core/context";

export function useOrigin(tabId?: number) {
  const [info, set] = useState<OriginStats>();
  const [access, allow] = useState(false);
  useEffect(() => {
    let live = true;
    let tick: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      if (!live) return;
      if (document.visibilityState !== "hidden") {
        const [data, permitted] = await Promise.all([
          chrome.runtime
            .sendMessage({ cmd: "orla-ublock", action: "status", tabId })
            .catch(() => undefined),
          new Promise<boolean>((ok) =>
            chrome.extension.isAllowedIncognitoAccess(ok),
          ),
        ]);
        if (!live) return;
        allow(permitted);
        set(data?.ready ? data : undefined);
      }
      tick = setTimeout(refresh, 1800);
    };
    void refresh();
    return () => {
      live = false;
      clearTimeout(tick);
    };
  }, [tabId]);
  return { info, access };
}

const tools = [
  ["dashboard", "Painel completo", Settings2],
  ["lists", "Listas", ListFilter],
  ["filters", "Meus filtros", SlidersHorizontal],
  ["log", "Registro", Activity],
] as const;

export function OriginTools({
  info,
  access,
  enabled,
}: {
  info: OriginStats;
  access: boolean;
  enabled: boolean;
}) {
  const [failed, error] = useState(false);
  const open = async (action: string) => {
    const ok = await chrome.runtime
      .sendMessage({ cmd: "orla-ublock", action })
      .catch(() => false);
    error(!ok);
  };
  const permissions = async () => {
    try {
      // Create both detail pages before either extension is reloaded. The
      // user is the only one who can grant or revoke these permissions.
      const components = [
        !access && chrome.runtime.id,
        !info.incognitoAllowed && identity.id,
      ].filter(Boolean);
      const win = await chrome.windows.getCurrent();
      if (win.incognito || win.id === undefined) return;
      for (const [index, id] of components.entries()) {
        await chrome.tabs.create({
          windowId: win.id,
          url: "chrome://extensions/?id=" + id,
          active: index === components.length - 1,
        });
      }
      error(false);
    } catch {
      error(true);
    }
  };
  return (
    <section className="origin-tools" aria-label="uBlock Origin">
      <div className="origin-heading">
        <div>
          <strong>uBlock Origin</strong>
          <small>Completo · {info.version}</small>
        </div>
        <span
          className={!enabled || !info.enabled || info.trusted ? "paused" : ""}
        >
          {!enabled || !info.enabled || info.trusted ? "Pausado" : "Ativo"}
        </span>
      </div>
      <div className="origin-actions">
        {tools.map(([cmd, name, Icon]) => (
          <button key={cmd} onClick={() => void open(cmd)}>
            <Icon size={15} />
            {name}
          </button>
        ))}
      </div>
      {info.trusted && (
        <button className="origin-link" onClick={() => void open("trusted")}>
          Site nas exceções do uBlock <ArrowUpRight size={15} />
        </button>
      )}
      {isPrivate ? (
        <p>
          O registro e os filtros editados no painel do uBlock duram até fechar
          a última janela anônima.
        </p>
      ) : access && info.incognitoAllowed ? (
        <small className="origin-private">
          <VenetianMask size={16} /> Permitido em guias anônimas
        </small>
      ) : (
        <div className="origin-permissions">
          <button className="origin-link" onClick={() => void permissions()}>
            <VenetianMask size={16} />
            Configurar guias anônimas
            <ArrowUpRight size={15} />
          </button>
          <p>
            Ative “Permitir em modo anônimo”{" "}
            {!access && !info.incognitoAllowed
              ? "nas duas telas que vão abrir"
              : access
                ? "no uBlock Origin"
                : "no Orla"}
            . Depois, reabra o Orla.
          </p>
        </div>
      )}
      {failed && (
        <p role="alert">
          Não foi possível abrir. Confira as extensões do Orla.
        </p>
      )}
    </section>
  );
}
