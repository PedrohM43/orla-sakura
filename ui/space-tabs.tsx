import { useEffect, useState } from "react";
import { ArrowUpRight, Check, Plus, X } from "lucide-react";
import { isPrivate } from "../core/context";
import { maxSpaceTabs, type Space } from "../core/spaces";
import { restoreSpaceTabs, windowAddresses } from "../core/space-tabs";

type Props = {
  space: Space;
  owner: number;
  edit: (save: (s: Space) => void) => Promise<void>;
  done: () => void;
};

export function SpaceTabs({ space, owner, edit, done }: Props) {
  const [open, list] = useState<string[]>([]),
    [message, tell] = useState(""),
    [busy, pause] = useState(false);
  const saved = space.tabs || [];
  useEffect(() => {
    let alive = true,
      seq = 0;
    function read() {
      const rev = ++seq;
      void chrome.tabs
        .query({ windowId: owner })
        .then((rows) => {
          if (alive && rev === seq)
            list([...windowAddresses(rows, owner).keys()]);
        })
        .catch(() => {
          if (alive) tell("Não foi possível listar as abas.");
        });
    }
    read();
    chrome.tabs.onUpdated.addListener(read);
    chrome.tabs.onRemoved.addListener(read);
    chrome.tabs.onCreated.addListener(read);
    return () => {
      alive = false;
      chrome.tabs.onUpdated.removeListener(read);
      chrome.tabs.onRemoved.removeListener(read);
      chrome.tabs.onCreated.removeListener(read);
    };
  }, [owner]);
  const available = open.filter((url) => !saved.includes(url));
  function toggle(url: string, add: boolean) {
    tell("");
    void edit((s) => {
      const tabs = s.tabs || [];
      if (add && tabs.length >= maxSpaceTabs)
        throw Error("Limite de abas atingido.");
      s.tabs = add
        ? [...new Set([...tabs, url])]
        : tabs.filter((t) => t !== url);
      if (!s.tabs.length) delete s.restoreTabs;
    }).catch(() => tell("Não foi possível atualizar as abas."));
  }
  async function resume(only?: string) {
    pause(true);
    tell("");
    try {
      const r = await restoreSpaceTabs(owner, space, only);
      if (only) done();
      else
        tell(
          r.ungrouped
            ? "Abas abertas. Não foi possível criar o grupo."
            : r.created
              ? "Novas abas em segundo plano (" +
                r.created +
                "). Já abertas (" +
                r.reused +
                ")."
              : "As abas já estão abertas nesta janela.",
        );
    } catch {
      tell(
        "Não foi possível retomar todas as abas. Confira a janela e tente de novo.",
      );
    } finally {
      pause(false);
    }
  }
  return (
    <>
      <small>
        {isPrivate
          ? "Endereços temporários até fechar a última janela anônima."
          : "Só os endereços que você escolher ficam neste perfil."}{" "}
        Use links públicos. Ignoramos endereços com parâmetros, fragmentos e
        credenciais.
      </small>
      <b>
        Guardadas em {space.name} · {saved.length}/{maxSpaceTabs}
      </b>
      {saved.length > 0 ? (
        <>
          <div className="os-tab-rows">
            {saved.map((url) => (
              <div key={url} className="os-flex">
                <button
                  disabled={busy}
                  title={url}
                  onClick={() => void resume(url)}
                >
                  {open.includes(url) ? <Check /> : <ArrowUpRight />}
                  <span dir="ltr">{url.slice(8)}</span>
                </button>
                <button
                  disabled={busy}
                  aria-label={"Esquecer " + url.slice(8)}
                  title="Remover do espaço sem fechar a aba"
                  onClick={() => toggle(url, false)}
                >
                  <X />
                </button>
              </div>
            ))}
          </div>
          <button
            className="os-toggle"
            role="switch"
            aria-checked={!!space.restoreTabs}
            onClick={() =>
              void edit((s) => {
                s.restoreTabs = !s.restoreTabs;
              }).catch(() => tell("Confira as preferências."))
            }
          >
            <i />
            Reabrir ao entrar neste espaço
          </button>
          <button
            className="os-strong"
            disabled={busy}
            onClick={() => void resume()}
          >
            Retomar abas
          </button>
        </>
      ) : (
        <small>Escolha uma aba abaixo para guardá-la.</small>
      )}
      {message && <small role="status">{message}</small>}
      <b>Disponíveis nesta janela</b>
      {available.length ? (
        <div className="os-tab-rows">
          {available.map((url) => (
            <button
              key={url}
              title={url}
              aria-label={"Guardar " + url.slice(8)}
              disabled={busy || saved.length >= maxSpaceTabs}
              onClick={() => toggle(url, true)}
            >
              <Plus />
              <span dir="ltr">{url.slice(8)}</span>
            </button>
          ))}
        </div>
      ) : (
        <small>Abra um site HTTPS em uma aba comum e volte aqui.</small>
      )}
      <button className="os-neutral" onClick={done}>
        Concluir
      </button>
    </>
  );
}
