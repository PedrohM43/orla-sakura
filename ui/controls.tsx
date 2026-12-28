import { useState } from "react";
import { RotateCcw, X, Keyboard } from "lucide-react";
import { change } from "../core/settings";
import {
  directions,
  motions,
  defaultGestures,
  defaultKeys,
  localActions,
  bind,
  keyOf,
  label,
  ranges,
  rules,
  type Action,
  type Gestures,
} from "../core/customize";
import { Row, Toggle, launch, type Props } from "./common";

export function Controls({ p, toast }: Props) {
  const [active, setActive] = useState<Action>();
  const [css, edit] = useState(p.css);
  const mac = navigator.platform.startsWith("Mac");
  return (
    <>
      <h3>Teclas nas páginas do Orla</h3>
      <p>
        Selecione uma ação e pressione uma letra ou número com Ctrl, ⌘ ou Alt.
        Shift é opcional. Esc cancela. O navegador e o sistema podem reservar
        certas combinações.
      </p>
      {Object.entries(localActions).map(([key, name]) => {
        const action = key as Action;
        return (
          <div className="key-row" key={key}>
            <button
              className="row"
              data-record={action}
              aria-pressed={active === action}
              onClick={() => setActive(action)}
              onBlur={() => setActive(undefined)}
              onKeyDown={(e) => {
                if (active !== action || e.key === "Tab") return;
                e.stopPropagation();
                e.preventDefault();
                if (e.key === "Escape") {
                  setActive(undefined);
                  return;
                }
                const key = keyOf(e.nativeEvent);
                if (!key || e.repeat) return;
                try {
                  const keys = bind(p.keys, action, key);
                  setActive(undefined);
                  void change({ keys });
                } catch (error) {
                  toast((error as Error).message);
                }
              }}
            >
              {name}
              <span>
                {active === action
                  ? "Pressione as teclas"
                  : label(p.keys[action], mac)}
              </span>
            </button>
            {p.keys[action] && (
              <button
                title={"Remover atalho de " + name}
                className="icon"
                onClick={() => change({ keys: bind(p.keys, action, "") })}
              >
                <X />
              </button>
            )}
          </div>
        );
      })}
      <Row action={() => launch("chrome://extensions/shortcuts")}>
        <Keyboard />
        Atalhos em todos os sites
      </Row>
      <h3>Gestos do mouse</h3>
      <Toggle
        label="Arrastar com o botão direito"
        value={p.gestures}
        set={(gestures) => change({ gestures })}
        sub="Recarregue os sites após ativar ou desativar."
      />
      {p.gestures &&
        Object.entries(directions).map(([name, title]) => (
          <label className="row" key={name}>
            {title}
            <select
              value={p.motions[name as keyof Gestures]}
              onChange={(e) =>
                change({ motions: { ...p.motions, [name]: e.target.value } })
              }
            >
              {Object.entries(motions).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        ))}
      <Row
        action={() => change({ motions: defaultGestures, keys: defaultKeys })}
      >
        <RotateCcw />
        Restaurar teclas e gestos
      </Row>
      <h3>Variáveis CSS da interface</h3>
      <p>
        Escolha medidas em pixels para a largura do painel, busca, espaço entre
        atalhos e tamanho do texto. Somente estas propriedades são permitidas.
      </p>
      <div className="var-list">
        {Object.entries(ranges).map(([name, [low, high]]) => (
          <div key={name}>
            <code>{name}</code>
            <small>
              {low} a {high} px
            </small>
          </div>
        ))}
      </div>
      <textarea
        className="css-edit"
        aria-label="Variáveis CSS"
        spellCheck={false}
        maxLength={400}
        rows={5}
        placeholder={"--panel-width: 420px;\n--tile-gap: 18px;"}
        value={css}
        onChange={(e) => edit(e.target.value)}
      />
      <div className="inline apply-css">
        <button
          className="solid"
          onClick={async () => {
            try {
              rules(css);
              await change({ css });
              toast("Medidas aplicadas.");
            } catch (e) {
              toast((e as Error).message);
            }
          }}
        >
          Aplicar CSS
        </button>
        <button
          className="row"
          onClick={() => {
            edit("");
            void change({ css: "" });
          }}
        >
          Restaurar medidas
        </button>
      </div>
    </>
  );
}
