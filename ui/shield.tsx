import { profileOrPrivate, sessionStore } from "../core/session";
import { belongsHere, isPrivate } from "../core/context";
import { useEffect, useState } from "react";
import {
  BadgeCheck,
  ChevronDown,
  EyeOff,
  ListFilter,
  Pipette,
  Power,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Undo2,
  X,
} from "lucide-react";
import { change, type Settings } from "../core/settings";
import { youtubeHosts } from "../core/video-site";
import {
  parsePersonal,
  hostname,
  onHost,
  textLimit,
} from "../shields/personal";
import { shieldPage, zero, total, type Counts } from "../shields/stats";
import type { Props } from "./common";
import { OriginTools, useOrigin } from "./origin-tools";

declare const __ORLA_SHIELD_LISTS__: Record<
  string,
  {
    rules: number;
    updated: string;
    hosts: number;
    sites?: number;
    visual?: number;
    exceptions: number;
    standalone?: { rules: number; hosts: number };
  }
>;
const lists = __ORLA_SHIELD_LISTS__;
const format = (n: number) => n.toLocaleString("pt-BR");
const fmtDate = (s: string) => {
  if (!s) return "local";
  if (s.endsWith("GMT"))
    return new Date(s).toLocaleDateString("pt-BR", { timeZone: "UTC" });
  const x = s.replace("! Version: ", "").replace(/\D/g, "");
  return x.slice(6, 8) + "/" + x.slice(4, 6) + "/" + x.slice(0, 4);
};
type Site = { id: number; host: string };
function activeSite(t?: chrome.tabs.Tab): Site | undefined {
  if (!t?.url || !belongsHere(t) || !t.id || !/^https?:\/\//.test(t.url))
    return;
  const host = new URL(t.url).hostname.replace(/\.$/, "");
  if (hostname(host)) return { id: t.id, host };
}
function usePage(settingsOnly: boolean) {
  const [site, setSite] = useState<Site>();
  const [policyWarning, setWarning] = useState(false);
  const [counts, setCounts] = useState({ page: zero(), profile: zero() });
  useEffect(() => {
    let stopped = false,
      generation = 0;
    const read = async () => {
      const token = ++generation;
      const tab = settingsOnly
        ? undefined
        : activeSite(
            (await chrome.tabs.query({ active: true, currentWindow: true }))[0],
          );
      const key = tab ? shieldPage(tab.id) : "";
      const [profile, record] = await Promise.all([
        profileOrPrivate().get(["orlaShieldTotals", "policyError"]),
        sessionStore().get(key),
      ]);
      if (token !== generation || stopped) return;
      setSite(tab);
      setWarning(!!profile.policyError);
      setCounts({
        page: (record[key] as Counts) || zero(),
        profile: (profile.orlaShieldTotals as Counts) || zero(),
      });
    };
    const update = () => {
      void read().catch(() => {});
    };
    const changed = (diff: Record<string, chrome.storage.StorageChange>) => {
      if (
        diff.orlaShieldTotals ||
        diff.policyError ||
        Object.keys(diff).some((k) => k.startsWith("orla-shield:"))
      )
        update();
    };
    const moved = (_: number, info: chrome.tabs.OnUpdatedInfo) => {
      if (info.url || info.status === "complete") update();
    };
    update();
    chrome.storage.onChanged.addListener(changed);
    if (isPrivate) sessionStore().onChanged.addListener(changed);
    chrome.tabs.onActivated.addListener(update);
    chrome.tabs.onUpdated.addListener(moved);
    return () => {
      stopped = true;
      chrome.storage.onChanged.removeListener(changed);
      if (isPrivate) sessionStore().onChanged.removeListener(changed);
      chrome.tabs.onActivated.removeListener(update);
      chrome.tabs.onUpdated.removeListener(moved);
    };
  }, [settingsOnly]);
  return { site, policyWarning, ...counts };
}
function Switch({
  label,
  active,
  note,
  toggle,
}: {
  label: string;
  active: boolean;
  note: string;
  toggle: () => void;
}) {
  return (
    <button
      className="filter-toggle"
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={active}
      onClick={toggle}
    >
      <span>
        {label}
        <small>{note}</small>
      </span>
      <i className={"switch " + (active ? "on" : "")} />
    </button>
  );
}
function Editor({
  p,
  after,
}: {
  p: Settings;
  after: (status: string) => void;
}) {
  const [draft, set] = useState(p.personalFilters),
    [start, setStart] = useState(p.personalFilters);
  const [error, fail] = useState("");
  const reset = () => {
    set(p.personalFilters);
    setStart(p.personalFilters);
    fail("");
  };
  useEffect(() => {
    if (draft === start) reset();
  }, [p.personalFilters]);
  const save = async () => {
    try {
      const next = draft.trim();
      parsePersonal(next);
      await change((latest) => {
        if (latest.personalFilters !== start)
          throw Error(
            "Os filtros mudaram em outra janela. Reabra a lista antes de salvar.",
          );
        return { personalFilters: next };
      });
      set(next);
      setStart(next);
      fail("");
      after("Filtros salvos.");
    } catch (err) {
      fail(err instanceof Error ? err.message : "Confira os filtros.");
    }
  };
  return (
    <div className="filter-edit">
      <p>
        Uma regra por linha. Para permitir, use @@ no início da regra de rede ou
        #@# no lugar de ##.
      </p>
      <textarea
        aria-label="Editar filtros pessoais"
        rows={5}
        spellCheck={false}
        value={draft}
        maxLength={textLimit}
        onChange={(e) => {
          set(e.target.value);
          fail("");
        }}
        placeholder={"||ads.exemplo.com^\nportal.com.br##.banner"}
      />
      {error && <p role="alert">{error}</p>}
      <div>
        <button onClick={reset}>
          {p.personalFilters === start ? "Descartar" : "Reabrir lista"}
        </button>
        <button
          className="filter-accent"
          disabled={draft === start}
          onClick={save}
        >
          Salvar filtros
        </button>
      </div>
    </div>
  );
}
export function ShieldPanel({
  p,
  settingsOnly = false,
}: Props & { settingsOnly?: boolean }) {
  const { site, page, profile, policyWarning } = usePage(settingsOnly);
  const { info, access } = useOrigin(site?.id);
  const originCount = (site ? info?.page : info?.total) ?? 0;
  const [note, setNote] = useState(""),
    [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNote("");
    try {
      await work();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível atualizar o bloqueador.",
      );
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    setNote("");
    setError("");
  }, [site?.id, site?.host]);
  const parent = site && p.trusted.find((d) => onHost(site.host, d));
  const inherited = !!site && !!parent && parent !== site.host;
  const enabled = p.adBlock && !parent;
  const active = enabled && !busy;
  const count = site ? page : profile;
  const flag =
    (
      field:
        | "adBlock"
        | "youtubeAds"
        | "hideAds"
        | "portugueseFilters"
        | "communityFilters"
        | "regionalFilters"
        | "serverFilters",
    ) =>
    () =>
      void run(async () => {
        await change((latest) => ({ [field]: !latest[field] }));
        setNote(
          field === "youtubeAds"
            ? "Recarregue o YouTube para aplicar."
            : "Preferência salva.",
        );
      });
  const onOff = () => {
    if (!site || !p.adBlock) return flag("adBlock")();
    void run(async () => {
      await change((latest) => {
        const domains = latest.trusted;
        if (domains.some((h) => h !== site.host && onHost(site.host, h)))
          throw Error("Ajuste a exceção do domínio em Privacidade.");
        const trusted = domains.includes(site.host)
          ? domains.filter((h) => h !== site.host)
          : [...domains, site.host];
        if (trusted.length > 200)
          throw Error("Há 200 exceções. Remova uma em Privacidade.");
        return { trusted };
      });
      setNote(enabled ? "Bloqueio pausado aqui." : "Bloqueio retomado.");
    });
  };
  const label =
    !site || !p.adBlock
      ? "Bloqueador geral"
      : "Bloquear anúncios em " + site.host;
  const state = policyWarning
    ? "Verifique a proteção"
    : !p.adBlock
      ? "Pausado em todos os sites"
      : parent
        ? "Pausado neste site"
        : site
          ? "Proteção neste site"
          : "Proteção global";
  const refresh = () =>
    void run(async () => {
      if (!site) return;
      const reply = await chrome.runtime.sendMessage({
        cmd: "orla-shield-reload",
        id: site.id,
        host: site.host,
      });
      if (!reply?.ok)
        throw Error("A página mudou. Confira a aba antes de recarregar.");
    });
  const pick = () =>
    void run(async () => {
      if (!site) return;
      const reply = await chrome.runtime.sendMessage({
        cmd: "orla-shield-select",
        id: site.id,
        host: site.host,
      });
      if (!reply?.ok)
        throw Error(reply?.error || "Não foi possível iniciar o seletor.");
    });
  const filters = p.personalFilters
    .split("\n")
    .map((x) => x.trim())
    .filter((x) => x && !x.startsWith("!"));
  const local = site && filters.filter((x) => x.startsWith(site.host + "##"));
  const undo = (line: string) =>
    void run(async () => {
      await change((latest) => ({
        personalFilters: latest.personalFilters
          .split("\n")
          .filter((x) => x.trim() !== line)
          .join("\n"),
      }));
      setNote("Filtro removido.");
    });
  const countLists =
    2 +
    [
      p.portugueseFilters,
      p.communityFilters,
      p.regionalFilters,
      p.serverFilters,
    ].filter(Boolean).length;
  const stats = (name: string) => {
    const k = name === "servers" ? "hosts" : "rules",
      list = lists[name];
    return (
      format(list[k] + (p.communityFilters ? 0 : (list.standalone?.[k] ?? 0))) +
      (k === "hosts" ? " domínios · " : " regras · ") +
      fmtDate(list.updated)
    );
  };
  return (
    <div className="orla-shield">
      <section
        className={
          "shield-hero" + (enabled && !policyWarning ? "" : " shield-paused")
        }
      >
        <div className="shield-status">
          <div>
            <small>
              {enabled && !policyWarning ? <ShieldCheck /> : <ShieldOff />}
              {state}
            </small>
            <strong title={site?.host}>
              {site?.host || "Bloqueador do Orla"}
            </strong>
          </div>
          <button
            aria-label={label}
            role="switch"
            aria-checked={site && !p.adBlock ? false : enabled}
            disabled={busy || (inherited && p.adBlock)}
            title={enabled ? "Pausar bloqueio" : "Ativar bloqueio"}
            onClick={onOff}
          >
            <Power />
          </button>
        </div>
        <div className="shield-numbers">
          <div>
            <b>{format(total(count) + originCount)}</b>
            <span>{site ? "Nesta página" : "Bloqueios"}</span>
          </div>
          <div>
            <b>
              {site
                ? format(total(profile) + (info?.total ?? 0))
                : p.adBlock
                  ? (info?.lists ?? countLists)
                  : 0}
            </b>
            <span>
              {site
                ? isPrivate
                  ? "Sessão anônima"
                  : "Neste perfil"
                : "Listas ativas"}
            </span>
          </div>
        </div>
        <details className="shield-stats">
          <summary>
            Ver por categoria <ChevronDown />
          </summary>
          {info && (
            <div>
              <span>uBlock Origin</span>
              <b>{format(originCount)}</b>
            </div>
          )}
          {(
            [
              ["ads", "Anúncios"],
              ["privacy", "Rastreamento"],
              ["threat", "Ameaças"],
              ["other", "Outros filtros"],
            ] as const
          ).map(([k, title]) => (
            <div key={k}>
              <span>{title}</span>
              <b>{format(count[k])}</b>
            </div>
          ))}
          <p>
            Requisições bloqueadas que o navegador informou. Um anúncio pode
            gerar vários pedidos. Elementos ocultos e filtros do player ficam
            fora da soma.
          </p>
        </details>
      </section>
      {isPrivate && (
        <p>
          As contagens são desta sessão. Preferências, exceções e filtros salvos
          pelo Orla ficam no perfil.
        </p>
      )}
      {policyWarning && !settingsOnly && (
        <p role="alert">
          Uma configuração pode não ter sido aplicada. Consulte Privacidade para
          ver os detalhes.
        </p>
      )}
      {site && (
        <div className="shield-tools">
          <button className="filter-accent" disabled={!active} onClick={pick}>
            <Pipette />
            Bloquear elemento
          </button>
          <button
            aria-label="Recarregar página"
            title="Recarregar página"
            disabled={busy}
            onClick={refresh}
          >
            <RefreshCw />
          </button>
        </div>
      )}
      {inherited && (
        <p>O domínio {parent} está nas exceções da tela de Privacidade.</p>
      )}
      {(note || error) && (
        <p role={error ? "alert" : "status"}>
          {error ||
            note +
              " " +
              (site
                ? "Recarregue para aplicar à página."
                : "Recarregue os sites abertos.")}
        </p>
      )}
      {info && <OriginTools info={info} access={access} enabled={enabled} />}
      {!!local?.length && (
        <details className="shield-group">
          <summary>
            <Undo2 />
            Ocultos neste site <small>{local.length}</small>
            <ChevronDown />
          </summary>
          {local.map((rule) => (
            <button
              className="shield-rule"
              key={rule}
              title="Remover este filtro"
              onClick={() => undo(rule)}
            >
              <code>{rule.split("##")[1]}</code>
              <X />
            </button>
          ))}
        </details>
      )}
      <section className="shield-choices">
        {(!site || youtubeHosts.includes(site.host)) && (
          <Switch
            label="Filtrar anúncios no player do YouTube"
            active={p.youtubeAds}
            note="Recarregue a aba para aplicar."
            toggle={flag("youtubeAds")}
          />
        )}
        {!info && (
          <>
            <Switch
              label="Ocultar espaços de anúncios"
              active={p.hideAds}
              note="Banners e blocos patrocinados"
              toggle={flag("hideAds")}
            />
            <details className="shield-group">
              <summary>
                <ListFilter />
                Listas de filtros <small>{countLists}</small>
                <ChevronDown />
              </summary>
              <div className="shield-sources">
                {["ads", "privacy"].map((id, i) => (
                  <div className="shield-fixed" key={id}>
                    <span>
                      {i ? "EasyPrivacy" : "EasyList"}
                      <small>{stats(id)}</small>
                    </span>
                    <BadgeCheck />
                  </div>
                ))}
                <Switch
                  label="EasyList Português"
                  note={stats("portuguese")}
                  active={p.portugueseFilters}
                  toggle={flag("portugueseFilters")}
                />
                <Switch
                  label="uBlock Origin · uAssets"
                  note={stats("community")}
                  active={p.communityFilters}
                  toggle={flag("communityFilters")}
                />
                <Switch
                  label="AdGuard · Português e espanhol"
                  note={stats("regional")}
                  active={p.regionalFilters}
                  toggle={flag("regionalFilters")}
                />
                <Switch
                  label="Servidores · Peter Lowe"
                  note={stats("servers")}
                  active={p.serverFilters}
                  toggle={flag("serverFilters")}
                />
                <p>
                  Listas locais com regras compatíveis, incluindo exceções.
                  Atualizadas com o Orla.
                </p>
              </div>
            </details>
          </>
        )}
        <details className="shield-group">
          <summary>
            <EyeOff />
            {info ? "Filtros locais do Orla" : "Meus filtros"}{" "}
            <small>{filters.length}</small>
            <ChevronDown />
          </summary>
          <Editor p={p} after={setNote} />
        </details>
        {site && p.adBlock && (
          <Switch
            label="Bloqueador geral"
            active={p.adBlock}
            toggle={flag("adBlock")}
            note="Anúncios e rastreadores em todos os sites"
          />
        )}
      </section>
      {!enabled && (
        <p>
          As regras de segurança e os bloqueios manuais de domínios continuam
          valendo.
        </p>
      )}
      {!site && !settingsOnly && (
        <p>
          Abra o escudo em um site para pausá-lo só ali ou ocultar um elemento.
        </p>
      )}
    </div>
  );
}
