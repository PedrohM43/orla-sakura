import { useState, useEffect } from "react";
import { Gamepad2, Gauge, Activity, Monitor, Wifi, Layers } from "lucide-react";
import { monitor, observe, type Usage } from "../core/processes";
import { sessionStore } from "../core/session";
import { belongsHere, isPrivate } from "../core/context";
import type { Settings } from "../core/settings";

export function OrlaControl({ p }: { p: Settings }) {
  const [usage, setUsage] = useState<Usage>(),
    [active, setActive] = useState<number>(),
    [count, tabs] = useState([0, 0]),
    [owner, win] = useState<number>(),
    [gaming, setGaming] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    const load = async () => {
      const all = (await chrome.tabs.query({ currentWindow: true })).filter(
        belongsHere,
      );
      const picked = all.find((t) => t.active);
      if (!picked || !live) return;
      win(picked.windowId);
      setActive(picked.id);
      tabs([all.length, all.filter((t) => t.discarded).length]);
      const key = "orla.game:" + picked.windowId;
      const state = await sessionStore().get(key);
      if (live) setGaming(state[key] === true);
    };
    const refresh = () => void load().catch(() => {});
    const watch = (changes: Record<string, unknown>) => {
      if (Object.keys(changes).some((k) => k.startsWith("orla.game:")))
        refresh();
    };
    refresh();
    sessionStore().onChanged.addListener(watch);
    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onRemoved.addListener(refresh);
    chrome.tabs.onCreated.addListener(refresh);
    const poll = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, 4000);
    return () => {
      live = false;
      clearInterval(poll);
      chrome.tabs.onActivated.removeListener(refresh);
      chrome.tabs.onRemoved.removeListener(refresh);
      chrome.tabs.onCreated.removeListener(refresh);
      sessionStore().onChanged.removeListener(watch);
    };
  }, []);
  useEffect(() => {
    setUsage(undefined);
    if (!p.monitor || !active || isPrivate) return;
    let stop: (() => void) | undefined;
    const start = () => {
      stop?.();
      if (!document.hidden) stop = observe(active, setUsage);
    };
    start();
    document.addEventListener("visibilitychange", start);
    return () => {
      stop?.();
      document.removeEventListener("visibilitychange", start);
    };
  }, [p.monitor, active]);
  const fmt = (v: number | undefined, unit: string, scale = 1) =>
    v === undefined
      ? "—"
      : (v / scale).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) +
        unit;
  return (
    <div className="os-control">
      <div className="os-flex">
        <Gauge size={19} />
        <strong>Orla Control</strong>
      </div>
      <div className="os-stats">
        <span>
          <Layers /> Abas <b>{count[0]}</b>
        </span>
        <span>
          Suspensas <b>{count[1]}</b>
        </span>
      </div>
      {!isPrivate && p.monitor && (
        <>
          <div className="os-meters">
            <div>
              <Activity /> CPU <b>{fmt(usage?.cpu, "%")}</b>
            </div>
            <div>
              <Monitor /> RAM <b>{fmt(usage?.ram, " MiB", 1048576)}</b>
            </div>
            <div>
              <Wifi /> Rede <b>{fmt(usage?.network, " KiB/s", 1024)}</b>
            </div>
          </div>
          <small>
            {usage
              ? "Processos da aba ativa, sem os apps WebView2."
              : "Sem leitura de processos disponível."}
          </small>
        </>
      )}
      {!p.monitor && !isPrivate && (
        <button
          className="os-neutral"
          onClick={() => {
            setError("");
            void monitor(true).catch((e) => setError(e.message));
          }}
        >
          Ativar métricas da aba
        </button>
      )}
      {isPrivate && (
        <small>Dados de processos ocultos na janela anônima.</small>
      )}
      <button
        className="os-strong"
        role="switch"
        aria-checked={gaming}
        disabled={!owner || (!gaming && !p.sleep)}
        onClick={() =>
          void sessionStore()
            .set({ ["orla.game:" + owner]: !gaming })
            .catch(() => setError("Falha ao salvar o modo."))
        }
      >
        <Gamepad2 /> Modo Gaming <b>{gaming ? "Ligado" : "Desligado"}</b>
      </button>
      <small>
        {p.sleep
          ? "Nesta janela, antecipa a suspensão de abas elegíveis para 2 min. Preserva reprodução e formulários em uso."
          : "Ative a suspensão de abas em Desempenho."}
      </small>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
