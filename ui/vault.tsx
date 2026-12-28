import { useEffect, useState, useRef } from "react";
import {
  LockKeyhole,
  KeyRound,
  Trash2,
  Eye,
  EyeOff,
  Download,
  FileUp,
} from "lucide-react";
import type { Envelope, Secret } from "../sync/crypto";
import {
  type Login,
  entries,
  unlock,
  updateVault,
  saveFile,
  loadFile,
} from "../sync/vault";
import { warnings } from "../sync/check";
import { syncFolder } from "../sync/folder";
import { snapshot, inspect, merge } from "../sync/archive";
import { type Props, Submit } from "./common";
export function Vault({ toast }: Props) {
  const [secret, key] = useState<Secret>(),
    [box, setBox] = useState<Envelope>(),
    [rows, list] = useState<Login[]>([]),
    [busy, setBusy] = useState(false),
    [ready, readyNow] = useState(false);
  const [reveal, view] = useState(-1),
    [err, error] = useState(""),
    [incoming, choose] = useState<File>();
  const [syncPass, setSync] = useState(""),
    [pass, setPass] = useState(""),
    [repeat, confirmPass] = useState("");
  const generation = useRef(0);
  const [advice, advise] = useState<string[]>([]);
  useEffect(() => {
    advise([]);
    view(-1);
  }, [rows]);
  function lock() {
    generation.current++;
    key(undefined);
    list([]);
    setPass("");
    confirmPass("");
    setSync("");
    view(-1);
    choose(undefined);
    error("");
    void read();
  }
  async function read() {
    const d = await chrome.storage.local.get("vault");
    setBox(d.vault as Envelope | undefined);
    readyNow(true);
  }
  useEffect(() => {
    void read();
    return () => {
      generation.current++;
    };
  }, []);
  useEffect(() => {
    if (!secret) return;
    let timer = window.setTimeout(lock, 120000);
    const reset = () => {
      clearTimeout(timer);
      timer = window.setTimeout(lock, 120000);
    };
    const hide = () => {
      if (document.hidden) lock();
    };
    document.addEventListener("visibilitychange", hide);
    // A side panel can stay visible when the user switches tabs.
    chrome.tabs.onActivated.addListener(lock);
    window.addEventListener("keydown", reset);
    window.addEventListener("pointerdown", reset);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", hide);
      chrome.tabs.onActivated.removeListener(lock);
      window.removeEventListener("keydown", reset);
      window.removeEventListener("pointerdown", reset);
    };
  }, [secret]);
  async function task(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    error("");
    try {
      await fn();
    } catch (e) {
      error(e instanceof Error ? e.message : "Operação não concluída.");
    } finally {
      setBusy(false);
    }
  }
  async function save(next: Login[]) {
    const id = generation.current;
    const e = await updateVault(box, secret!, next);
    if (id !== generation.current) return;
    setBox(e);
    list(next);
    view(-1);
    toast("Cofre salvo.");
  }
  function combine(extra: Login[]) {
    const all = [...rows];
    for (const item of extra)
      if (
        !all.some(
          (row) =>
            row.site === item.site &&
            row.user === item.user &&
            row.password === item.password,
        )
      )
        all.push(item);
    return all;
  }
  if (!ready) return <p>Abrindo…</p>;
  return (
    <>
      <div className="banner">
        <LockKeyhole />
        <div>
          <b>
            {secret ? "Cofre aberto" : box ? "Cofre bloqueado" : "Novo cofre"}
          </b>
          <small>AES-256-GCM · Argon2id</small>
        </div>
        {secret && <button onClick={lock}>Bloquear</button>}
      </div>
      {err && <p role="alert">{err}</p>}
      {!secret ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void task(async () => {
              const id = generation.current;
              if (!box && pass !== repeat)
                throw Error("As frases não conferem.");
              const info = await unlock(box, pass);
              if (generation.current !== id || document.hidden) return;
              if (!box) setBox(await updateVault(undefined, info.secret, []));
              if (generation.current !== id || document.hidden) return;
              key(info.secret);
              list(info.logins);
              setPass("");
              confirmPass("");
            });
          }}
        >
          <p>
            {box
              ? "Use a frase deste perfil. O cofre bloqueia após dois minutos sem interação, ao trocar de aba ou ao ocultar a página."
              : "Escolha uma frase de pelo menos 12 caracteres. Não há recuperação se você a perder. Edição experimental, use apenas dados de teste."}
          </p>
          <input
            type="password"
            aria-label="Frase secreta"
            autoComplete="off"
            placeholder="Frase secreta"
            required
            minLength={12}
            value={pass}
            onChange={(e) => setPass(e.target.value)}
          />
          {!box && (
            <input
              type="password"
              aria-label="Confirmar frase"
              placeholder="Confirmar frase"
              autoComplete="off"
              required
              value={repeat}
              onChange={(e) => confirmPass(e.target.value)}
            />
          )}
          <button className="solid" disabled={busy}>
            {busy ? "Aguarde…" : box ? "Desbloquear" : "Criar cofre"}
          </button>
        </form>
      ) : (
        <>
          <h3>Senhas · {rows.length}</h3>
          {!!rows.length && (
            <button
              className="row"
              disabled={busy}
              onClick={() =>
                task(async () => {
                  const id = generation.current;
                  const result = await warnings(rows);
                  if (id === generation.current) {
                    advise(result);
                    toast(
                      "Registros com alerta · " + result.filter(Boolean).length,
                    );
                  }
                })
              }
            >
              Verificar senhas neste dispositivo
            </button>
          )}
          {!!advice.length && (
            <p>
              Confere senhas comuns, curtas ou repetidas. Uma senha sem alerta
              ainda pode ter sido exposta.
            </p>
          )}
          {rows.map((l, i) => (
            <div className="row" key={i}>
              <KeyRound />
              <span>
                {l.site}
                <small>{l.user}</small>
                {advice[i] && (
                  <small>
                    <b>{advice[i]}</b>
                  </small>
                )}
                {reveal === i && <code>{l.password}</code>}
              </span>
              <button
                className="icon"
                aria-label="Exibir ou ocultar senha"
                onClick={() => view(reveal === i ? -1 : i)}
              >
                {reveal === i ? <EyeOff /> : <Eye />}
              </button>
              <button
                className="icon"
                aria-label="Apagar senha"
                onClick={() => {
                  if (confirm("Apagar esta senha?"))
                    void task(() => save(rows.filter((_, j) => j !== i)));
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.currentTarget;
              const data = new FormData(f);
              void task(async () => {
                await save(combine(entries([Object.fromEntries(data)])));
                f.reset();
              });
            }}
          >
            <input name="site" required placeholder="Site" aria-label="Site" />
            <input
              name="user"
              autoComplete="off"
              placeholder="Usuário"
              aria-label="Usuário"
            />
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              aria-label="Senha"
              placeholder="Senha"
            />
            <Submit>Salvar senha</Submit>
          </form>
          <button className="row" onClick={() => saveFile(box!)}>
            <Download />
            Exportar cofre criptografado
          </button>
          <h3>Transferência entre dispositivos</h3>
          <p>
            Use uma pasta sincronizada de sua confiança. O arquivo completo
            inclui favoritos, até 5 mil páginas do histórico, lista de extensões
            e senhas. Ele é criptografado antes de sair do perfil.
          </p>
          <div className="stack">
            <input
              placeholder="Frase do arquivo (12+ caracteres)"
              aria-label="Frase do arquivo"
              type="password"
              value={syncPass}
              autoComplete="off"
              onChange={(e) => setSync(e.target.value)}
            />
            <button
              className="solid"
              disabled={busy || syncPass.length < 12}
              onClick={() =>
                task(async () => {
                  const id = generation.current;
                  await syncFolder(
                    syncPass,
                    rows,
                    save,
                    () => generation.current === id,
                  );
                  setSync("");
                  toast("Operação de pasta encerrada.");
                })
              }
            >
              Sincronizar com pasta
            </button>
            <small>
              Selecione a mesma pasta nos dispositivos. A mesclagem é manual e
              pode restaurar itens apagados. Cada perfil grava seu próprio
              arquivo.
            </small>
            <button
              className="solid"
              disabled={busy || syncPass.length < 12}
              onClick={() =>
                task(async () => {
                  const file = await snapshot(rows, syncPass);
                  saveFile(file);
                  setSync("");
                })
              }
            >
              <Download size={16} />
              Exportar dados completos
            </button>
            <label className="file">
              <FileUp size={16} />
              {incoming?.name || "Escolher arquivo criptografado"}
              <input
                type="file"
                accept=".json"
                onChange={(e) => choose(e.target.files?.[0])}
              />
            </label>
            {incoming && (
              <button
                className="solid"
                disabled={busy || syncPass.length < 12}
                onClick={() =>
                  task(async () => {
                    const id = generation.current;
                    if (incoming.size > 12500000)
                      throw Error("Arquivo muito grande.");
                    const context = JSON.parse(
                      await incoming.slice(0, 12500000).text(),
                    ).context;
                    const source = await loadFile(
                      incoming,
                      context === "vault" ? "vault" : "sync",
                    );
                    if (source.context === "vault") {
                      const { logins } = await unlock(source, syncPass);
                      if (
                        id === generation.current &&
                        confirm(
                          "Mesclar " +
                            logins.length +
                            " senhas com o cofre local?",
                        )
                      )
                        await save(combine(logins));
                    } else {
                      const data = await inspect(source, syncPass);
                      if (
                        id === generation.current &&
                        confirm(
                          "Mesclar " +
                            data.bookmarks.length +
                            " favoritos, " +
                            data.history.length +
                            " páginas e " +
                            data.logins.length +
                            " senhas? As extensões serão apenas listadas.",
                        )
                      ) {
                        await save(combine(data.logins));
                        await merge(data);
                        toast("Arquivo importado.");
                      }
                    }
                    choose(undefined);
                    setSync("");
                  })
                }
              >
                Importar e mesclar
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}
