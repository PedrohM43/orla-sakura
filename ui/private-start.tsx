import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, VenetianMask, X } from "lucide-react";
import identity from "../extensions/ublock/identity.json";
import { isPrivate } from "../core/context";

export async function privatePermissions(shell: boolean, shield: boolean) {
  if (isPrivate) return;
  const items = [shield && identity.id, shell && chrome.runtime.id].filter(
    Boolean,
  );
  const current = await chrome.windows.getCurrent();
  if (current.id === undefined || current.incognito) return;
  for (const [index, id] of items.entries()) {
    const url = "chrome://extensions/?id=" + id;
    const existing = (await chrome.tabs.query({ windowId: current.id })).find(
      (t) => t.url === url,
    );
    const active = index === items.length - 1;
    if (existing?.id) {
      if (active) await chrome.tabs.update(existing.id, { active: true });
    } else await chrome.tabs.create({ windowId: current.id, url, active });
  }
}
export function PrivateStart() {
  const ref = useRef<HTMLDialogElement>(null);
  const [needs, requireAccess] = useState({ shell: false, shield: false });
  const [error, fail] = useState(false);
  const [busy, pending] = useState(false);
  const [visible, show] = useState(false);
  useEffect(() => {
    if (visible && ref.current && !ref.current.open) ref.current.showModal();
  }, [visible]);
  if (isPrivate) return null;
  const check = async () => {
    if (busy) return;
    pending(true);
    fail(false);
    try {
      const [shell, shield, info] = await Promise.all([
        new Promise<boolean>((done) =>
          chrome.extension.isAllowedIncognitoAccess(done),
        ),
        chrome.management.get(identity.id).catch(() => undefined),
        chrome.runtime
          .sendMessage({ cmd: "orla-ublock", action: "status" })
          .catch(() => undefined),
      ]);
      const missing = {
        shell: !shell,
        shield: !!shield?.enabled && !info?.incognitoAllowed,
      };
      requireAccess(missing);
      if (missing.shell || missing.shield) {
        show(true);
        return;
      }
      await chrome.windows.create({
        incognito: true,
        focused: true,
        url: chrome.runtime.getURL("index.html"),
      });
    } catch {
      fail(true);
      show(true);
    } finally {
      pending(false);
    }
  };
  const list =
    needs.shell && needs.shield
      ? "no Orla e no uBlock Origin"
      : needs.shell
        ? "no Orla"
        : "no uBlock Origin";
  return (
    <>
      <button
        className="glass icon private-start"
        aria-label="Nova janela anônima do Orla"
        title="Nova janela anônima do Orla"
        disabled={busy}
        onClick={() => void check()}
      >
        <VenetianMask />
      </button>
      {visible && (
        <dialog
          ref={ref}
          onClose={() => show(false)}
          aria-labelledby="private-setup-title"
          className="private-setup"
        >
          <div className="private-title">
            <VenetianMask size={21} />
            <strong id="private-setup-title">Janela anônima do Orla</strong>
            <button
              aria-label="Fechar configuração anônima"
              className="icon"
              onClick={() => ref.current?.close()}
            >
              <X size={18} />
            </button>
          </div>
          {error ? (
            <p role="alert">
              Não foi possível abrir a janela. Confira as permissões das
              extensões e tente novamente.
            </p>
          ) : (
            <>
              <p>
                Para usar a barra lateral, o Player e o Escudo nessa janela,
                ative <b>Permitir em modo anônimo</b> {list}. Depois, feche e
                reabra o Orla.
              </p>
              <p>
                Os componentes autorizados poderão ler e alterar as páginas
                anônimas. A sessão dos aplicativos fica separada da janela
                comum.
              </p>
              <button
                className="solid"
                onClick={() =>
                  void privatePermissions(needs.shell, needs.shield).then(
                    () => ref.current?.close(),
                    () => fail(true),
                  )
                }
              >
                Abrir permissões <ArrowUpRight size={16} />
              </button>
            </>
          )}
        </dialog>
      )}
    </>
  );
}
