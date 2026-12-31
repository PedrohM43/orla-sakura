import { Tile } from "./shortcut-icon";
import { useState, useEffect, useRef } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Trash2,
  ArrowUpRight,
} from "lucide-react";
import { notesKey, type Space } from "../core/spaces";
import { profileOrPrivate } from "../core/session";
import { destination, type Settings } from "../core/settings";
import { isPrivate } from "../core/context";
export const images: Record<number, string> = {
  3: "sakura",
  4: "luar",
  5: "solar",
  6: "garoa",
  7: "chuva-noturna",
  8: "bruma",
};
export const wallpapers: Record<number, string> = {
  3: "Sakura",
  4: "Luar",
  5: "Solar",
  6: "Garoa",
  7: "Chuva noturna",
  8: "Bruma",
};

export function SpaceHome({
  space,
  p,
  toast,
}: {
  space: Space;
  p: Settings;
  toast: (s: string) => void;
}) {
  const [time, clock] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => clock(new Date()), 10000);
    return () => clearInterval(id);
  }, []);
  return (
    <div
      className="os-home"
      style={{
        backgroundImage:
          "linear-gradient(90deg,#110a295e,transparent 85%),url(" +
          images[space.scene] +
          ".png)",
      }}
    >
      <div className="os-time">
        {time.toLocaleTimeString("pt-BR", {
          hour: "2-digit",
          minute: "2-digit",
        })}
      </div>
      <span>
        {time.toLocaleDateString("pt-BR", {
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
      </span>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            const q = String(new FormData(e.currentTarget).get("query") || "");
            const address = destination(q, p.engine);
            if (address) void chrome.tabs.create({ url: address });
          } catch {
            toast("Confira o endereço.");
          }
        }}
      >
        <Search size={18} />
        <input
          name="query"
          aria-label="Pesquisar na web"
          placeholder="Pesquisar na web"
          autoComplete="off"
        />
        <button aria-label="Pesquisar">
          <ArrowUpRight />
        </button>
      </form>
      {p.showLinks && (
        <div className="os-shortcuts">
          {p.links.slice(0, 4).map((link, i) => (
            <button
              key={i}
              onClick={() => {
                try {
                  const url = new URL(link.url);
                  if (["https:", "http:"].includes(url.protocol))
                    void chrome.tabs.create({ url: url.href });
                } catch {
                  toast("Link inválido.");
                }
              }}
            >
              <b aria-hidden="true">
                <Tile link={link} />
              </b>
              <span>{link.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Calendar() {
  const [today] = useState(() => new Date()),
    [month, set] = useState(
      () => new Date(today.getFullYear(), today.getMonth(), 1),
    );
  const start = month.getDay(),
    length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const move = (n: number) =>
    set(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <div className="os-tile-body os-calendar">
      <div className="os-flex">
        <strong>
          {month.toLocaleDateString("pt-BR", {
            month: "long",
            year: "numeric",
          })}
        </strong>
        <button aria-label="Mês anterior" onClick={() => move(-1)}>
          <ChevronLeft />
        </button>
        <button aria-label="Próximo mês" onClick={() => move(1)}>
          <ChevronRight />
        </button>
      </div>
      <div className="os-dates">
        {["D", "S", "T", "Q", "Q", "S", "S"].map((day, i) => (
          <b key={i}>{day}</b>
        ))}
        {Array.from({ length }, (_, i) => (
          <span
            key={i}
            style={{ gridColumnStart: i === 0 ? start + 1 : undefined }}
            aria-current={
              month.getFullYear() === today.getFullYear() &&
              month.getMonth() === today.getMonth() &&
              i + 1 === today.getDate()
                ? "date"
                : undefined
            }
          >
            {i + 1}
          </span>
        ))}
      </div>
      <button
        className="os-neutral"
        onClick={() => set(new Date(today.getFullYear(), today.getMonth(), 1))}
      >
        Hoje
      </button>
    </div>
  );
}
type Task = { label: string; done: boolean };
// Preserve the latest edit across quick layout changes, even if the component
// unmounts while storage is still handling the previous keystroke.
const writing = new Map<string, Promise<void>>();
export function SpaceNotes({
  space,
  index,
  tasks,
}: {
  space: Pick<Space, "id">;
  index: number;
  tasks: boolean;
}) {
  const key = notesKey(space.id, index) + (tasks ? ":tasks" : ":text");
  const [text, write] = useState(""),
    [items, list] = useState<Task[]>([]),
    [ready, load] = useState(false),
    [failed, error] = useState(false);
  const revision = useRef(0);
  useEffect(() => {
    let live = true;
    const area = profileOrPrivate();
    const read = async () => {
      while (writing.has(key)) await writing.get(key);
      return area.get(key);
    };
    void read()
      .then((data) => {
        if (!live) return;
        const value = data[key];
        if (typeof value === "string") write(value.slice(0, 12000));
        if (Array.isArray(value))
          list(
            value
              .filter(
                (t) =>
                  typeof t?.label === "string" && typeof t.done === "boolean",
              )
              .slice(0, 100),
          );
        load(true);
      })
      .catch(() => error(true));
    return () => {
      live = false;
    };
  }, [key]);
  function save(value: string | Task[]) {
    if (typeof value === "string") write(value);
    else list(value);
    const latest = ++revision.current;
    const next = (writing.get(key) ?? Promise.resolve())
      .then(async () => {
        if (latest === revision.current)
          await profileOrPrivate().set({ [key]: value });
      })
      .then(() => error(false))
      .catch(() => error(true))
      .finally(() => {
        if (writing.get(key) === next) writing.delete(key);
      });
    writing.set(key, next);
  }
  return (
    <div
      className={
        "os-tile-body os-journal" + (tasks ? " os-tasks" : " os-notes")
      }
    >
      {tasks && (
        <div className="os-date">
          Hoje ·{" "}
          {new Date().toLocaleDateString("pt-BR", {
            day: "numeric",
            month: "long",
          })}
        </div>
      )}
      <h2>{tasks ? "Minhas tarefas" : "Minhas anotações"}</h2>
      {tasks && items.length > 0 && (
        <small>
          {items.filter((t) => t.done).length} de {items.length}{" "}
          {items.length === 1 ? "tarefa concluída" : "tarefas concluídas"}
        </small>
      )}
      {tasks ? (
        <>
          <form
            className="os-flex"
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(
                new FormData(e.currentTarget).get("item") || "",
              ).trim();
              if (!ready || !name || items.length >= 100) return;
              save([...items, { label: name, done: false }]);
              e.currentTarget.reset();
            }}
          >
            <input
              name="item"
              aria-label="Nova tarefa"
              placeholder="Nova tarefa"
              maxLength={110}
              autoComplete="off"
              disabled={!ready || items.length >= 100}
            />
            <button
              disabled={!ready || items.length >= 100}
              aria-label="Adicionar tarefa"
            >
              <Plus />
            </button>
          </form>
          {items.map((t, i) => (
            <div key={i} className="os-flex os-task">
              <button
                role="checkbox"
                aria-checked={t.done}
                onClick={() =>
                  save(
                    items.map((v, n) =>
                      n === i ? { ...v, done: !v.done } : v,
                    ),
                  )
                }
              >
                <i>{t.done && <Check />}</i>
                {t.label}
              </button>
              <button
                aria-label={"Remover tarefa " + t.label}
                onClick={() => save(items.filter((_, j) => i !== j))}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </>
      ) : (
        <textarea
          aria-label="Minhas notas"
          disabled={!ready}
          value={text}
          placeholder="Escreva aqui…"
          maxLength={12000}
          onChange={(e) => save(e.currentTarget.value)}
        />
      )}
      <small role="status">
        {failed
          ? "Não foi possível acessar o armazenamento."
          : isPrivate
            ? "Temporário nesta sessão anônima."
            : "Salvamento local neste perfil."}
      </small>
    </div>
  );
}
