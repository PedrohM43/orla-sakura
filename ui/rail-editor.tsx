import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowDown,
  Folder,
  FolderPlus,
  FolderMinus,
  Pencil,
  GripVertical,
  Plus,
  Trash2,
  X,
  Check,
} from "lucide-react";
import { controlPane, type Action, type RailState } from "../core/pane-api";
import { railIcons, privateWidthKey, type RailEdit } from "../core/rail-plan";
import { connectRailDrag } from "../core/rail-drag";
import { clampRail, iconWidth } from "../core/pane-layout";
import type { AppLink } from "../core/apps";
import { profileOrPrivate } from "../core/session";
import { isPrivate } from "../core/context";
import { AppIcon } from "./glyphs";
import { Toggle, type Props } from "./common";

export function RailWidthControl({ p, toast }: Pick<Props, "p" | "toast">) {
  const [draft, show] = useState<number>();
  const [local, setLocal] = useState<number>();
  const pointer = useRef(false);
  const rev = useRef(0);
  useEffect(() => {
    if (!isPrivate) return;
    let live = true;
    const store = profileOrPrivate();
    const read = () =>
      void store.get(privateWidthKey).then((d) => {
        if (live && typeof d[privateWidthKey] === "number")
          setLocal(clampRail(d[privateWidthKey]));
      });
    const changed = (d: Record<string, unknown>) => {
      if (d[privateWidthKey]) read();
    };
    read();
    store.onChanged.addListener(changed);
    return () => {
      live = false;
      store.onChanged.removeListener(changed);
    };
  }, []);
  const current = local ?? iconWidth(p.slimRail, p.railPx);
  const width = draft ?? current;
  async function save(n: number) {
    const mine = ++rev.current;
    show(n);
    try {
      await controlPane({ type: "railSize", width: n });
    } catch {
      toast("Não foi possível salvar a largura da barra.");
    } finally {
      if (mine === rev.current) show(undefined);
    }
  }
  return (
    <>
      <Toggle
        label="Barra lateral fina"
        sub="Ative para usar 34 px ou desative para voltar a 46 px."
        value={width === 34}
        set={(on) => void save(on ? 34 : 46)}
      />
      <section className="rail-size" aria-label="Tamanho da barra">
        <label htmlFor="rail-size-input">
          Largura da barra <output>{width} px</output>
        </label>
        <div className="rail-size-line">
          <span>32</span>
          <input
            type="range"
            id="rail-size-input"
            aria-label="Largura da barra"
            aria-valuetext={width + " pixels"}
            min="32"
            max="72"
            step="1"
            value={width}
            onPointerDown={(e) => {
              pointer.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onChange={(e) => {
              const n = e.currentTarget.valueAsNumber;
              if (pointer.current) show(n);
              else void save(n);
            }}
            onPointerUp={(e) => {
              pointer.current = false;
              void save(e.currentTarget.valueAsNumber);
            }}
            onPointerCancel={() => {
              pointer.current = false;
              show(undefined);
            }}
            onDoubleClick={() => void save(46)}
          />
          <span>72</span>
        </div>
        <div className="rail-size-picks">
          {(
            [
              ["Fina", 34],
              ["Padrão", 46],
              ["Larga", 60],
            ] as const
          ).map(([title, value]) => (
            <button
              type="button"
              key={title}
              aria-pressed={value === width}
              onClick={() => void save(value)}
            >
              {title} · {value}
            </button>
          ))}
        </div>
        {isPrivate && <small>A largura vale só nesta sessão anônima.</small>}
      </section>
    </>
  );
}

type EditorProps = {
  s: RailState;
  toast: Props["toast"];
  extra: AppLink[];
  include: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
};
export function RailEditor({ s, toast, extra, include, remove }: EditorProps) {
  const plan = s.railPlan!,
    space = s.spaceId!;
  const [editing, edit] = useState<string>();
  const [name, setName] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const send = useRef<(a: Action) => void>(() => {});
  const [removing, ask] = useState<string>();
  async function run(action: Action) {
    try {
      await controlPane(action);
      return true;
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Não foi possível mover o atalho.",
      );
      return false;
    }
  }
  send.current = (a) => void run(a);
  const apply = (edit: RailEdit) => run({ type: "organize", space, edit });
  useEffect(() => {
    if (list.current)
      return connectRailDrag(list.current, space, (a) => send.current(a));
  }, [space]);
  return (
    <div className="rail-edit">
      <div className="rail-edit-title">
        <h3>Atalhos · {s.spaceName}</h3>
        <button
          type="button"
          className="rail-new"
          onClick={() => {
            edit("");
            setName("");
          }}
        >
          <FolderPlus /> Nova pasta
        </button>
      </div>
      <p>Arraste os ícones para mudar a ordem ou solte um app em uma pasta.</p>
      {editing !== undefined && (
        <form
          key={editing}
          className="rail-name"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await apply(
                editing
                  ? { op: "rename", id: editing, name }
                  : { op: "create", name },
              )
            ) {
              edit(undefined);
              setName("");
              toast(
                editing
                  ? "Pasta renomeada."
                  : "Pasta criada. Arraste um aplicativo para ela.",
              );
            }
          }}
        >
          <input
            autoFocus
            aria-label="Nome da pasta"
            placeholder="Nome da pasta"
            maxLength={28}
            required
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                edit(undefined);
              }
            }}
          />
          <button
            type="submit"
            className="icon"
            title={editing ? "Salvar nome" : "Criar pasta"}
            disabled={!name.trim()}
          >
            <Check />
          </button>
          <button
            type="button"
            className="icon"
            title="Cancelar"
            onClick={() => edit(undefined)}
          >
            <X />
          </button>
        </form>
      )}
      <div className="rail-edit-list" ref={list}>
        {railIcons(s, true).map((item) => {
          const f = item.folder,
            parent = plan.folders.find((x) => x.items.includes(item.id));
          const row = parent?.items ?? plan.order;
          const at = row.indexOf(item.id);
          return (
            <div
              key={item.id}
              data-orla-item={item.id}
              className={"rail-entry" + (f ? " group" : parent ? " child" : "")}
            >
              <div className="rail-entry-line">
                <span
                  className="rail-grip"
                  draggable
                  title={"Arrastar " + item.name}
                >
                  <GripVertical />
                  {f ? <Folder /> : <AppIcon {...item} />}
                </span>
                <span className="rail-title" title={item.name} draggable>
                  {item.name}
                  {f && (
                    <small>
                      {f.items.length === 1
                        ? "1 app"
                        : f.items.length + " apps"}
                    </small>
                  )}
                </span>
                <button
                  type="button"
                  className="icon"
                  title={"Subir " + item.name}
                  disabled={at < 1}
                  onClick={() =>
                    void apply({ op: "move", id: item.id, delta: -1 })
                  }
                >
                  <ArrowUp />
                </button>
                <button
                  type="button"
                  className="icon"
                  title={"Descer " + item.name}
                  disabled={at >= row.length - 1}
                  onClick={() =>
                    void apply({ op: "move", id: item.id, delta: 1 })
                  }
                >
                  <ArrowDown />
                </button>
                {f && (
                  <button
                    type="button"
                    className="icon"
                    title={"Renomear " + f.name}
                    onClick={() => {
                      edit(f.id);
                      setName(f.name);
                    }}
                  >
                    <Pencil />
                  </button>
                )}
                <button
                  type="button"
                  className="icon"
                  title={(f ? "Desfazer pasta " : "Retirar ") + item.name}
                  onClick={() => {
                    if (f)
                      void apply({ op: "dissolve", id: f.id }).then((ok) => {
                        if (ok) {
                          if (editing === f.id) edit(undefined);
                          toast(
                            "Pasta desfeita. Os atalhos continuam na barra.",
                          );
                        }
                      });
                    else ask(removing === item.id ? undefined : item.id);
                  }}
                >
                  {f ? <FolderMinus /> : <Trash2 />}
                </button>
              </div>
              {!f && (
                <div className="rail-folder-move">
                  <small title={item.host}>{item.host}</small>
                  {plan.folders.length > 0 && (
                    <select
                      aria-label={"Pasta de " + item.name}
                      value={parent?.id ?? ""}
                      onChange={(e) =>
                        void apply({
                          op: "assign",
                          id: item.id,
                          folder: e.currentTarget.value,
                        })
                      }
                    >
                      <option value="">Sem pasta</option>
                      {plan.folders.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
              {removing === item.id && (
                <div className="rail-confirm">
                  <p>
                    Retirar {item.name} de todos os espaços? A sessão do app
                    será mantida.
                  </p>
                  <button type="button" onClick={() => ask(undefined)}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      ask(undefined);
                      void remove(item.id);
                    }}
                  >
                    Retirar ícone
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {extra.length > 0 && (
        <details>
          <summary>Mais apps neste espaço</summary>
          {extra.map((x) => (
            <button
              className="row"
              type="button"
              key={x.id}
              onClick={() =>
                void include(x.id).catch(() =>
                  toast("Não foi possível incluir o atalho."),
                )
              }
            >
              <AppIcon {...x} />
              {x.name}
              <Plus />
            </button>
          ))}
        </details>
      )}
    </div>
  );
}
