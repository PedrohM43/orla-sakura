import { useState, useEffect } from "react";
import { profileOrPrivate } from "../core/session";
import { Clock3, Trash2, Settings2 } from "lucide-react";
import { Row, launch, type Props } from "./common";
import {
  kinds,
  idOf,
  storedRules,
  secureOrigin,
  type TemporaryRule,
  type Kind,
  type Edit,
} from "../core/permissions";
export function Permissions({ toast }: Props) {
  const [list, update] = useState<TemporaryRule[]>([]);
  const [site, setSite] = useState("");
  const [kind, setKind] = useState<Kind>("camera");
  const [action, setAction] = useState<"block" | "ask">("block");
  const [minutes, setMinutes] = useState(60);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const sync = () => {
      void storedRules().then(update);
    };
    sync();
    profileOrPrivate().onChanged.addListener(sync);
    return () => profileOrPrivate().onChanged.removeListener(sync);
  }, []);
  async function edit(change: Edit) {
    setBusy(true);
    try {
      const res = await chrome.runtime.sendMessage({
        cmd: "permission",
        edit: change,
      });
      if (!res?.ok) throw Error(res?.error || "Não foi possível aplicar.");
      update(await storedRules());
      toast("Regras atualizadas. Recarregue a página.");
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  let origin = "";
  try {
    origin = secureOrigin(site);
  } catch {}
  return (
    <>
      <Row action={() => launch("chrome://settings/content")}>
        <Settings2 />
        Permissões e acessos concedidos
      </Row>
      <h3>Regra temporária</h3>
      <p>
        Somente para a origem HTTPS indicada. Ao expirar, volta a valer a
        configuração do navegador. Não encerra uma chamada em andamento.
      </p>
      <form
        className="rule-editor"
        onSubmit={(e) => {
          e.preventDefault();
          if (origin)
            void edit({ add: { kind, site: origin, action, minutes } });
        }}
      >
        <label>
          Site HTTPS
          <input
            required
            autoComplete="off"
            placeholder="exemplo.com"
            value={site}
            onChange={(e) => setSite(e.target.value)}
          />
        </label>
        <label>
          Recurso
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as Kind)}
          >
            {Object.entries(kinds).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <div className="inline">
          <select
            aria-label="Regra"
            value={action}
            onChange={(e) => setAction(e.target.value as typeof action)}
          >
            <option value="block">Bloquear</option>
            <option value="ask">Perguntar</option>
          </select>
          <select
            aria-label="Validade"
            value={minutes}
            onChange={(e) => setMinutes(+e.target.value)}
          >
            <option value={15}>15 minutos</option>
            <option value={60}>1 hora</option>
            <option value={480}>8 horas</option>
            <option value={1440}>24 horas</option>
          </select>
        </div>
        <small>{origin || "Digite um endereço válido."}</small>
        <button type="submit" disabled={busy || !origin} className="solid">
          <Clock3 size={16} /> Aplicar regra
        </button>
      </form>
      <h3>Regras ativas ({list.length})</h3>
      {list.map((r) => (
        <button
          className="row"
          key={idOf(r)}
          title="Excluir regra"
          disabled={busy}
          onClick={() => edit({ remove: idOf(r) })}
        >
          <div>
            <b>
              {kinds[r.kind]} · {r.action === "ask" ? "Perguntar" : "Bloquear"}
            </b>
            <small>{r.origin}</small>
            <small>Até {new Date(r.until).toLocaleString("pt-BR")}</small>
          </div>
          <Trash2 size={16} />
        </button>
      ))}
    </>
  );
}
