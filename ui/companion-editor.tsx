import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ImagePlus,
  LoaderCircle,
  RefreshCw,
  Trash2,
  Star,
  CloudRain,
  Smile,
  Moon,
} from "lucide-react";
import {
  assistantSite,
  assistantSites,
  character,
  initialCompanion,
  localModel,
  mascots,
  readCompanion,
  selectMascot,
  shortName,
  type Companion,
  type Portrait,
} from "../core/companion";
import { Toggle, type Props } from "./common";
import {
  portraitFile,
  saveFriend,
  useFriend,
  usePortrait,
  type Friend,
} from "./companion-store";
import { askLocal } from "./companion-local";
import { MascotArt } from "./mascot-art";
import { useReducedMotion, useVisibleTab } from "./companion-motion";

const options = [
  ["mini", "Mini"],
  ["friend", "Companheiro"],
  ["scene", "Imersivo"],
] as const;
const expressions = [
  ["happy", "Ao interagir", Smile],
  ["rain", "Na chuva", CloudRain],
  ["rest", "Em descanso", Moon],
] as const;
function Sample({ file }: { file: Blob }) {
  const preview = usePortrait(file);
  return <img src={preview} alt="" />;
}
export function CompanionEditor(props: Props) {
  const editable =
    window === window.top && !chrome.extension.inIncognitoContext;
  const friend = useFriend(editable);
  if (!editable) return <p>Abra Meu Muse na nova aba comum do Orla.</p>;
  return friend ? (
    <Editor {...props} value={friend} />
  ) : (
    <p role="status">Carregando Meu Muse…</p>
  );
}
function Editor({ value, dismiss, toast }: Props & { value: Friend }) {
  const [p, set] = useState(value.prefs);
  const [pictures, put] = useState(value.images);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [models, list] = useState<string[]>([]);
  const [detecting, scan] = useState(false);
  const [modelIssue, alert] = useState("");
  const task = useRef<AbortController | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const role = useRef<Portrait>("base");
  const picture = usePortrait(pictures.base);
  const reduced = useReducedMotion();
  const visible = useVisibleTab();
  const personal = p.avatar === "custom" && !!pictures.base;
  const chosen = character(p.avatar);
  const patch = (values: Partial<Companion>) =>
    set((before) => ({ ...before, ...values }));
  const server = assistantSite(p.assistant);
  useEffect(() => () => task.current?.abort(), []);
  function selectImage(slot: Portrait) {
    role.current = slot;
    file.current?.click();
  }
  function remove(slot: Portrait) {
    fail("");
    put((current) => {
      const next = { ...current };
      delete next[slot];
      return next;
    });
    if (slot === "base")
      set((current) => ({
        ...selectMascot(
          current,
          current.avatar === "custom" ? "nox" : current.avatar,
        ),
        round: false,
      }));
  }
  async function importImage(image: File, slot: Portrait) {
    setBusy(true);
    fail("");
    try {
      const blob = await portraitFile(image);
      put((before) => ({ ...before, [slot]: blob }));
      if (slot === "base")
        patch({ avatar: "custom", round: image.type === "image/jpeg" });
    } catch (e) {
      fail(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Não foi possível usar a imagem. Tente outro arquivo.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function discover() {
    task.current?.abort();
    const check = new AbortController();
    task.current = check;
    scan(true);
    alert("");
    try {
      const r = await askLocal({ action: "list" }, check.signal);
      if (check.signal.aborted || r.type !== "models") return;
      list(r.models);
      set((prev) => ({
        ...prev,
        model: r.models.includes(prev.model) ? prev.model : r.models[0] || "",
      }));
      if (!r.models.length)
        alert(
          "O Ollama está aberto, mas não encontrei modelos locais. Instale um modelo de conversa no Ollama e atualize a lista.",
        );
    } catch (e) {
      if (!check.signal.aborted)
        alert(e instanceof Error ? e.message : "O Ollama não está disponível.");
    } finally {
      if (!check.signal.aborted) scan(false);
    }
  }
  function choose(id: string) {
    fail("");
    alert("");
    const target = assistantSite(id);
    if (target) {
      task.current?.abort();
      scan(false);
      patch({ assistant: target.id });
    } else if (id === "ollama") {
      patch({ assistant: "ollama" });
      void discover();
    }
  }
  async function save() {
    if (busy || detecting) return;
    if (p.enabled && !shortName(p.name)) {
      fail("Dê um nome ao seu mascote.");
      return;
    }
    if (p.enabled && p.assistant === "ollama" && !localModel(p.model)) {
      alert("Selecione um modelo do Ollama ou escolha uma IA do painel.");
      return;
    }
    setBusy(true);
    fail("");
    try {
      await saveFriend({ prefs: readCompanion(p), images: pictures });
      dismiss?.();
      toast("Meu Muse salvo.");
    } catch {
      fail("Não consegui salvar neste perfil. Verifique o espaço disponível.");
      setBusy(false);
    }
  }
  return (
    <div className="friend-editor">
      <Toggle
        label="Mostrar mascote"
        value={p.enabled}
        set={(enabled) => patch({ enabled })}
      />
      {!p.enabled ? (
        <p className="friend-small">
          O mascote ficará oculto na nova aba. Suas imagens e a IA escolhida
          ficarão salvas neste perfil.
        </p>
      ) : (
        <>
          <div className="friend-banner">
            <button
              className="friend-preview"
              aria-label="Escolher imagem do mascote"
              disabled={busy}
              onClick={() => selectImage("base")}
            >
              {personal ? (
                <img
                  src={picture}
                  data-round={p.round || p.mode === "mini"}
                  alt=""
                />
              ) : (
                <MascotArt
                  id={chosen.id}
                  animated={p.motion && !reduced && visible}
                />
              )}
            </button>
            <div>
              <div className="friend-sample">
                <Star fill="currentColor" />
                <strong dir="auto">{shortName(p.name) || chosen.name}</strong>
              </div>
              <span className="friend-kind">
                {personal ? "Minha imagem" : chosen.kind}
              </span>
              <button
                className="friend-import"
                disabled={busy}
                onClick={() => selectImage("base")}
              >
                <ImagePlus />
                {pictures.base ? "Trocar imagem" : "Usar minha imagem"}
              </button>
            </div>
          </div>
          <div
            className="mascot-picker"
            role="group"
            aria-label="Escolher mascote"
          >
            {mascots.map((item) => (
              <button
                type="button"
                key={item.id}
                aria-pressed={item.id === p.avatar}
                aria-label={item.name}
                title={item.kind}
                disabled={busy}
                onClick={() => set((before) => selectMascot(before, item.id))}
              >
                <MascotArt id={item.id} />
                <span>{item.name}</span>
                {item.id === p.avatar && <Check aria-hidden="true" />}
              </button>
            ))}
          </div>
          {pictures.base && (
            <div className="friend-photo">
              <button
                type="button"
                aria-pressed={personal}
                disabled={busy}
                onClick={() => patch({ avatar: "custom" })}
              >
                <img src={picture} alt="" /> Minha imagem
                {personal && <Check aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="icon"
                aria-label="Remover minha imagem"
                title="Remover minha imagem"
                disabled={busy}
                onClick={() => remove("base")}
              >
                <Trash2 />
              </button>
            </div>
          )}
          <input
            hidden
            ref={file}
            type="file"
            aria-label="Arquivo do mascote"
            accept="image/png,image/jpeg,image/webp"
            onChange={(event) => {
              const f = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (f) void importImage(f, role.current);
            }}
          />
          <p className="friend-small">
            PNG, JPG ou WebP de até 8 MB. A imagem fica só neste perfil.
          </p>
          <Toggle
            label="Animações do mascote"
            value={p.motion}
            set={(motion) => patch({ motion })}
          />
          {p.motion && p.mode !== "mini" && (
            <Toggle
              label="Passear pela nova aba"
              value={p.roam}
              set={(roam) => patch({ roam })}
            />
          )}
          {p.motion && reduced && (
            <p className="friend-small">
              As animações estão pausadas porque o sistema usa movimento
              reduzido.
            </p>
          )}
          <div className="friend-pair">
            <label>
              Nome do mascote
              <input
                type="text"
                value={p.name}
                placeholder={chosen.name}
                autoComplete="off"
                maxLength={24}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <label>
              Como te chamar
              <input
                type="text"
                value={p.nickname}
                autoComplete="off"
                maxLength={24}
                placeholder="Opcional"
                onChange={(e) => patch({ nickname: e.target.value })}
              />
            </label>
          </div>
          <label className="friend-source">
            IA do mascote
            <span className="friend-select">
              <select
                aria-label="IA do mascote"
                value={p.assistant}
                onChange={(e) => choose(e.target.value)}
              >
                <optgroup label="Conversa no painel">
                  {assistantSites.map((app) => (
                    <option key={app.id} value={app.id}>
                      {app.id === "muse" ? "Muse.ai" : app.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Respostas no balão">
                  <option value="ollama">Ollama · neste PC</option>
                </optgroup>
              </select>
              <ChevronDown />
            </span>
          </label>
          {server ? (
            <p className="friend-small">
              Ao clicar no mascote, você conversa em{" "}
              <b>{new URL(server.url).hostname}</b> no painel. Use o login do
              site, sem chave de API. O Orla não envia sua imagem nem suas abas.
            </p>
          ) : (
            <div className="friend-local">
              <p className="friend-small">
                O Ollama precisa estar aberto neste PC. Só o texto desta
                conversa vai para o modelo local.
              </p>
              <div>
                <select
                  aria-label="Modelo do Ollama"
                  value={p.model}
                  disabled={detecting}
                  onChange={(e) => patch({ model: e.target.value })}
                >
                  {!p.model && <option value="">Escolher modelo</option>}
                  {Array.from(
                    new Set([...models, ...(p.model ? [p.model] : [])]),
                  ).map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="icon"
                  title="Buscar modelos locais"
                  aria-label="Buscar modelos locais"
                  disabled={detecting}
                  onClick={() => void discover()}
                >
                  {detecting ? (
                    <LoaderCircle className="friend-spinner" />
                  ) : (
                    <RefreshCw />
                  )}
                </button>
              </div>
            </div>
          )}
          <h3>Na nova aba</h3>
          <div
            className="friend-segments"
            role="group"
            aria-label="Visual do mascote"
          >
            {options.map(([mode, text]) => (
              <button
                key={mode}
                onClick={() => patch({ mode })}
                aria-pressed={p.mode === mode}
              >
                {text}
              </button>
            ))}
          </div>
          <p className="friend-small">
            {p.mode === "mini"
              ? "Avatar fixo, com um atalho para personalizar."
              : p.mode === "scene"
                ? "Personagem maior, com detalhes que acompanham o horário e a chuva."
                : "Personagem e saudação de acordo com o horário."}
          </p>
          <h3>
            {p.motion && p.roam && p.mode !== "mini"
              ? "Posição inicial"
              : "Posição"}
          </h3>
          <div
            className="friend-segments"
            role="group"
            aria-label="Posição do mascote"
          >
            {(
              [
                ["left", "Esquerda"],
                ["center", "Centro"],
                ["right", "Direita"],
              ] as const
            ).map(([side, text]) => (
              <button
                key={side}
                aria-pressed={p.side === side}
                onClick={() => patch({ side })}
              >
                {text}
              </button>
            ))}
          </div>
          <label className="friend-range">
            Tamanho{" "}
            <input
              type="range"
              min="65"
              max="130"
              step="5"
              value={p.size}
              aria-label="Tamanho do mascote"
              onChange={(e) => patch({ size: Number(e.target.value) })}
            />
            <output>{p.size}%</output>
          </label>
          {personal && p.mode !== "mini" && (
            <Toggle
              label="Recorte circular"
              value={p.round}
              set={(round) => patch({ round })}
            />
          )}
          {(personal || !pictures.base) && (
            <details>
              <summary>Expressões opcionais</summary>
              <p className="friend-small">
                Escolha outras imagens do mesmo personagem. Sem elas, a imagem
                principal continua aparecendo.
              </p>
              {expressions.map(([slot, text, Icon]) => {
                const blob = pictures[slot];
                return (
                  <div key={slot} className="friend-expression">
                    <button
                      onClick={() => selectImage(slot)}
                      aria-label={"Escolher imagem · " + text}
                      disabled={busy}
                    >
                      {blob ? <Sample file={blob} /> : <Icon />}
                      {text}
                      <ImagePlus />
                    </button>
                    {blob && (
                      <button
                        className="icon"
                        onClick={() => remove(slot)}
                        aria-label={"Remover imagem · " + text}
                        disabled={busy}
                      >
                        <Trash2 />
                      </button>
                    )}
                  </div>
                );
              })}
            </details>
          )}
        </>
      )}
      <div className="friend-actions">
        {(error || (!server && modelIssue)) && (
          <p role="alert">{error || modelIssue}</p>
        )}
        <button
          disabled={busy || detecting}
          onClick={() => {
            set({ ...initialCompanion });
            put({});
            fail("");
            alert("");
          }}
        >
          Restaurar padrão
        </button>
        <button
          className="friend-save"
          onClick={() => void save()}
          disabled={busy || detecting}
        >
          <Check />
          Salvar
        </button>
      </div>
    </div>
  );
}
