import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Gamepad2,
  Gauge,
  Cpu,
  MemoryStick,
  Wifi,
  X,
  Leaf,
  Zap,
  Layers,
  Globe2,
  Activity,
  Undo2,
  ChevronDown,
  EyeOff,
  Shield,
} from "lucide-react";
import {
  measureTotal,
  monitor,
  observeWindow,
  type Measures,
  type ProcessRow,
  type TileRow,
} from "../core/processes";
import { sessionStore } from "../core/session";
import { belongsHere, isPrivate } from "../core/context";
import {
  activeKey,
  modeKey,
  suspendedKey,
  modeOf,
  editSpaces,
  type Mode,
} from "../core/spaces";
import { releaseIdle, wakeReleased } from "../core/resource-control";
import { canSleep, type Settings } from "../core/settings";
import { returnKey, type ReturnPoint } from "../core/space-return";

type Line = Measures & { key: string; label: string; panel?: boolean };
type Metric = keyof Measures;
const stats = [
  ["cpu", "CPU", Cpu, "#c8a2ff"],
  ["ram", "RAM", MemoryStick, "#66e1ce"],
  ["network", "Rede", Wifi, "#ff93c9"],
] as const;
const number = (n: number, decimal = 1) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: decimal });
function value(v: number | undefined, k: Metric, compact = false) {
  if (v === undefined || !Number.isFinite(v)) return <>—</>;
  const [n, unit] =
    k === "cpu"
      ? [number(v), "%"]
      : k === "network"
        ? v >= 125000
          ? [number(v / 125000, 2), "Mb/s"]
          : [number(v / 125), "kb/s"]
        : v >= 1073741824 && !compact
          ? [number(v / 1073741824, 2), "GiB"]
          : [number(v / 1048576, 0), "MiB"];
  return (
    <>
      {n}
      <span> {unit}</span>
    </>
  );
}
function Spark({ points, color }: { points: number[]; color: string }) {
  const id = useId();
  if (points.length < 2) return <i className="oc-wait" aria-hidden="true" />;
  const low = Math.min(...points),
    high = Math.max(...points);
  const delta = Math.max(0.1, high - low);
  const coordinates = points.map((v, i) => [
    (i * 104) / (points.length - 1) + 2,
    high === low ? 18 : 30 - (25 * (v - low)) / delta,
  ]);
  const line = coordinates
    .map(([x, y]) => x.toFixed(2) + "," + y.toFixed(2))
    .join(" ");
  const [x, y] = coordinates[coordinates.length - 1];
  return (
    <svg
      className="oc-chart"
      aria-hidden="true"
      viewBox="0 0 110 38"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".32" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon
        points={coordinates[0][0] + ",38 " + line + " " + x + ",38"}
        fill={"url(#" + id + ")"}
      />
      <polyline
        points={line}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx={x} cy={y} r="2.5" fill={color} />
    </svg>
  );
}
function tabLabel(t: chrome.tabs.Tab) {
  try {
    const address = new URL(t.url ?? "");
    return /^(https?:)$/.test(address.protocol)
      ? address.hostname.replace(/^www\./, "")
      : "Orla";
  } catch {
    return "Aba";
  }
}

type Board = {
  spaceId: string;
  mode: Mode;
  set: (next: Mode) => Promise<void>;
  usage: TileRow[];
  labels: Map<string, string>;
};
export function OrlaControl({
  p,
  board,
  close,
}: {
  p: Settings;
  board?: Board;
  close?: () => void;
}) {
  const [tabs, setTabs] = useState<chrome.tabs.Tab[]>([]),
    [owner, win] = useState<number>(),
    [origin, setOrigin] = useState<number | null>(),
    [state, setMode] = useState<Mode>("standard"),
    [err, error] = useState(""),
    [message, note] = useState(""),
    [busy, working] = useState(false),
    [released, undo] = useState<number[]>([]),
    [metric, sort] = useState<Metric>("ram"),
    [rows, read] = useState<ProcessRow[]>([]),
    [history, record] = useState<Measures[]>([]),
    [available, api] = useState(true);
  const ids = useRef(new Set<number>());
  const mode = board?.mode ?? state;
  const allowed = !!p.monitor && !isPrivate;
  useEffect(() => {
    let live = true,
      rev = 0;
    const refresh = async () => {
      if (document.hidden) return;
      const seq = ++rev;
      try {
        const all = (await chrome.tabs.query({ currentWindow: true })).filter(
          belongsHere,
        );
        const id = all.find((t) => t.active)?.windowId;
        if (!id || !live || seq !== rev) return;
        const key = modeKey(id),
          pending = suspendedKey(id),
          prefs = await sessionStore().get([key, pending, returnKey(id)]);
        if (!live || seq !== rev) return;
        setOrigin((prefs[returnKey(id)] as ReturnPoint | undefined)?.origin);
        ids.current = new Set(
          all.filter((t) => !t.discarded && t.id).map((t) => t.id!),
        );
        const stored = prefs[pending];
        undo(
          Array.isArray(stored)
            ? all.flatMap((t) =>
                t.id && t.discarded && stored.includes(t.id) ? [t.id] : [],
              )
            : [],
        );
        win(id);
        setTabs(all);
        setMode(modeOf(prefs[key]));
      } catch {
        /* closing */
      }
    };
    const changed = (changes: Record<string, unknown>) => {
      if (
        Object.keys(changes).some(
          (k) =>
            k.startsWith("orla.game:") ||
            k.startsWith("orla.spaceReturn:") ||
            k.startsWith("orla.manualDiscard:"),
        )
      )
        void refresh();
    };
    const sync = () => void refresh();
    sync();
    sessionStore().onChanged.addListener(changed);
    chrome.tabs.onActivated.addListener(sync);
    chrome.tabs.onRemoved.addListener(sync);
    chrome.tabs.onCreated.addListener(sync);
    chrome.tabs.onAttached.addListener(sync);
    chrome.tabs.onDetached.addListener(sync);
    const onChange = (_id: number, c: chrome.tabs.OnUpdatedInfo) => {
      if (
        c.url ||
        c.status ||
        c.discarded !== undefined ||
        c.audible !== undefined ||
        c.pinned !== undefined
      )
        sync();
    };
    chrome.tabs.onUpdated.addListener(onChange);
    document.addEventListener("visibilitychange", sync);
    const timer = window.setInterval(sync, 5000);
    return () => {
      live = false;
      clearInterval(timer);
      sessionStore().onChanged.removeListener(changed);
      chrome.tabs.onActivated.removeListener(sync);
      chrome.tabs.onCreated.removeListener(sync);
      chrome.tabs.onRemoved.removeListener(sync);
      chrome.tabs.onAttached.removeListener(sync);
      chrome.tabs.onDetached.removeListener(sync);
      chrome.tabs.onUpdated.removeListener(onChange);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  useEffect(() => {
    read([]);
    record([]);
    if (!allowed || !owner) return;
    let stop: (() => void) | undefined,
      stale = 0;
    const start = () => {
      stop?.();
      stop = undefined;
      window.clearTimeout(stale);
      if (document.hidden) {
        read([]);
        record([]);
        return;
      }
      try {
        stop = observeWindow(
          () => ids.current,
          (sample) => {
            read(sample);
            window.clearTimeout(stale);
            stale = window.setTimeout(() => read([]), 4800);
          },
        );
        api(!!stop);
      } catch {
        api(false);
      }
    };
    start();
    document.addEventListener("visibilitychange", start);
    return () => {
      stop?.();
      window.clearTimeout(stale);
      document.removeEventListener("visibilitychange", start);
    };
  }, [allowed, owner]);
  const visible = useMemo(() => {
    const list: Line[] = [];
    if (!allowed) return list;
    for (const sample of rows) {
      const t = tabs.find((t) => t.id === sample.tabId);
      if (sample.tabId !== undefined && (!t || t.discarded)) continue;
      list.push({
        ...sample,
        key: "tab" + sample.tabId,
        label: t ? tabLabel(t) : "Processo compartilhado",
      });
    }
    if (board)
      for (const tile of board.usage) {
        const label = board.labels.get(tile.id);
        if (label) list.push({ ...tile, key: tile.id, label, panel: true });
      }
    return list;
  }, [rows, tabs, board, allowed]);
  const totals: Measures = {
    ram: measureTotal(visible, "ram"),
    cpu: measureTotal(visible, "cpu"),
    network: measureTotal(
      visible.filter((v) => !v.panel),
      "network",
    ),
  };
  const last = useRef(totals);
  last.current = totals;
  useEffect(() => {
    record([]);
    if (!allowed || !owner) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) record((old) => [...old.slice(-31), last.current]);
    }, 1100);
    return () => clearInterval(timer);
  }, [allowed, owner, board?.spaceId]);
  const run = async (fn: () => Promise<void>) => {
    error("");
    note("");
    working(true);
    try {
      await fn();
    } catch (e) {
      error(e instanceof Error ? e.message : "A operação não foi concluída.");
    } finally {
      working(false);
    }
  };
  function preset(value: Mode) {
    if (!owner) return;
    const next = mode === value ? "standard" : value;
    void run(async () => {
      if (board) await board.set(next);
      else {
        const key = activeKey(owner);
        const id = (await sessionStore().get(key))[key];
        if (typeof id === "string")
          await editSpaces((d) => {
            const s = d.list.find((s) => s.id === id);
            if (s) s.mode = next;
          });
        await sessionStore().set({ [modeKey(owner)]: next });
      }
      setMode(next);
    });
  }
  const idle = tabs.filter(
    (t) => t.id !== origin && canSleep(t, p, Date.now(), true),
  ).length;
  const sleeping = tabs.filter((t) => t.discarded).length;
  const info = !p.sleep
    ? "Suspensão desligada em Desempenho."
    : mode === "standard"
      ? "Abas inativas após " + p.sleep + " min."
      : mode === "gaming"
        ? "Suspende abas elegíveis após " + Math.min(p.sleep, 2) + " min."
        : "Suspende abas após " +
          Math.min(p.sleep, 5) +
          " min e reduz a memória solicitada por painéis ocultos.";
  const sorted = [...visible].sort(
    (a, b) => (b[metric] ?? -1) - (a[metric] ?? -1),
  );
  return (
    <section className="os-control oc-panel" aria-label="Orla Control 2.0">
      <div className="oc-heading">
        <Gauge />
        <strong>Orla Control</strong>
        <b>2.0</b>
        <div className="os-fill" />
        {allowed && (
          <button
            title="Desligar medições deste perfil"
            aria-label="Desligar medições deste perfil"
            disabled={busy}
            onClick={() => void run(() => monitor(false))}
          >
            <EyeOff />
          </button>
        )}
        {close && (
          <button
            title="Recolher Orla Control"
            aria-label="Recolher Orla Control"
            onClick={close}
          >
            <X />
          </button>
        )}
      </div>
      <div className="oc-scroll">
        {isPrivate ? (
          <div className="oc-private">
            <Shield />
            Medições ocultas na sessão anônima.
          </div>
        ) : (
          <>
            <div className={"oc-readings" + (!allowed ? " oc-off" : "")}>
              {stats.map(([k, label, Icon, color]) => (
                <div
                  className="oc-stat"
                  key={k}
                  title={
                    k === "network"
                      ? "Taxa das abas do Chromium"
                      : k === "cpu"
                        ? "Uso dos processos identificados. Cada núcleo pode contribuir até 100%."
                        : "Memória privada dos processos identificados nesta janela."
                  }
                >
                  <div>
                    <span style={{ color }}>
                      <Icon />
                      {label}
                    </span>
                    <b>{value(totals[k], k)}</b>
                  </div>
                  {allowed ? (
                    <Spark
                      color={color}
                      points={
                        history
                          .map((v) => v[k])
                          .slice(
                            history.map((v) => v[k]).lastIndexOf(undefined) + 1,
                          ) as number[]
                      }
                    />
                  ) : null}
                </div>
              ))}
            </div>
            {!allowed && (
              <div className="oc-consent">
                <button
                  className="os-neutral"
                  disabled={busy}
                  onClick={() => void run(() => monitor(true))}
                >
                  <Activity />
                  Ativar medições
                </button>
                <small>
                  O Chromium vai pedir acesso aos processos. Os dados ficam no
                  dispositivo.
                </small>
              </div>
            )}
            {allowed && (!available || !visible.length) && (
              <small className="oc-info">
                {available
                  ? "Sem leitura atribuível a esta janela."
                  : "Medições do Chromium indisponíveis."}
              </small>
            )}
          </>
        )}
        <div className="oc-modes">
          {(
            [
              ["gaming", "Modo Gaming", Gamepad2, "2 minutos"],
              ["saving", "Modo Economia", Leaf, "5 minutos"],
            ] as const
          ).map(([key, label, Icon, delay]) => (
            <button
              key={key}
              role="switch"
              aria-checked={mode === key}
              disabled={busy || !owner || (!p.sleep && mode !== key)}
              title={"Suspensão após até " + delay + " de inatividade"}
              onClick={() => preset(key)}
            >
              <Icon />
              {label}
              <i />
            </button>
          ))}
          <small>{info}</small>
        </div>
        <div className="oc-pages">
          <div className="oc-caption">
            <strong>{allowed ? "Uso por página" : "Abas da janela"}</strong>
            {allowed && (
              <label>
                <select
                  aria-label="Ordenar uso por página"
                  value={metric}
                  onChange={(e) => sort(e.currentTarget.value as Metric)}
                >
                  {stats.map(([k, n]) => (
                    <option value={k} key={k}>
                      {n}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </label>
            )}
          </div>
          {allowed && !!sorted.length && (
            <div className="oc-items">
              {sorted.map((r) => (
                <div
                  key={r.key}
                  data-kind={r.panel ? "panel" : "tab"}
                  title={r.label + (r.panel ? " · Painel" : " · Chromium")}
                >
                  {r.panel ? <Layers /> : <Globe2 />}
                  <span dir="auto">{r.label}</span>
                  <b>{value(r[metric], metric, true)}</b>
                </div>
              ))}
            </div>
          )}
          <div className="oc-count">
            <Layers />
            {tabs.length} {tabs.length === 1 ? "aba" : "abas"}
            <span>
              {sleeping} {sleeping === 1 ? "suspensa" : "suspensas"}
            </span>
          </div>
        </div>
      </div>
      <div className="oc-footer">
        {err && <small role="alert">{err}</small>}
        {message && <small role="status">{message}</small>}
        {released.length > 0 && (
          <button
            className="oc-wake"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const n = await wakeReleased(owner!, released);
                undo([]);
                note(
                  n
                    ? n === 1
                      ? "1 aba reativada."
                      : n + " abas reativadas."
                    : "Nenhuma dessas abas continua suspensa nesta janela.",
                );
              })
            }
          >
            <Undo2 /> Reativar abas
          </button>
        )}
        <button
          className="os-strong"
          disabled={busy || !owner || !p.sleep}
          title="Suspender abas inativas há pelo menos 2 minutos. Áudio, vídeo, formulários em uso, abas fixadas e divisões ficam protegidos."
          onClick={() =>
            void run(async () => {
              const ids = await releaseIdle(owner!);
              note(
                ids.length
                  ? ids.length === 1
                    ? "1 aba suspensa."
                    : ids.length + " abas suspensas."
                  : "Nenhuma aba elegível agora.",
              );
            })
          }
        >
          <Zap />
          Liberar memória
        </button>
        <small>
          {allowed
            ? "Rede só das abas do Chromium"
            : idle === 0
              ? "Nenhuma aba ociosa"
              : idle === 1
                ? "1 aba inativa para verificar"
                : idle + " abas inativas para verificar"}
        </small>
      </div>
    </section>
  );
}
