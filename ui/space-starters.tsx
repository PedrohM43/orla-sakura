import { useState } from "react";
import {
  BookOpen,
  MessageCircle,
  Music2,
  Mail,
  Play,
  Radio,
  Settings2,
} from "lucide-react";
import { images, wallpapers } from "./space-tools";
import { AppIcon } from "./glyphs";
import { Tile } from "./shortcut-icon";

export const starters = {
  reading: ["Leitura", BookOpen],
  mail: ["Gmail", Mail],
  live: ["Twitch", Radio],
  chat: ["Discord", MessageCircle],
  music: ["Spotify", Music2],
} as const;

type Choice = keyof typeof starters;
const suggestions = {
  mail: {
    url: "https://mail.google.com/",
    service: "Gmail",
    line: "Caixa de entrada",
  },
  live: {
    url: "https://www.twitch.tv/",
    service: "Twitch",
    line: "Transmissões ao vivo",
  },
  chat: {
    url: "https://discord.com/app",
    service: "Discord",
    line: "Conversa da equipe",
  },
  music: {
    url: "https://open.spotify.com/",
    service: "Spotify",
    line: "Sua trilha sonora",
  },
};

export function ServiceIcon({ kind }: { kind: string }) {
  if (kind === "mail")
    return (
      <Tile
        link={{ icon: "gmail", title: "Gmail", url: suggestions.mail.url }}
      />
    );
  if (kind === "chat") return <AppIcon id="discord" name="Discord" />;
  if (kind === "music")
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="11" fill="#37e983" />
        <path
          d="M5 9q7-2.7 14 1m-13 3q6-2 12 1M7 16.5q5-1.5 10 1"
          fill="none"
          strokeWidth="1.9"
          strokeLinecap="round"
          stroke="#151422"
        />
      </svg>
    );
  if (kind === "live")
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path fill="#b18aff" d="M5 2h17v12l-6 6h-5l-3 3H6v-3H2V6z" />
        <path fill="#1a1528" d="M6 4h14v9l-4 4h-5l-3 3v-3H6z" />
        <path stroke="#bc9aff" strokeWidth="2" d="M12 7v5m4-5v5" />
      </svg>
    );
  return null;
}

// Never show a trusted service name in place of the real origin after a redirect.
export function serviceFor(host?: string) {
  return Object.entries(suggestions).find(
    ([, v]) => new URL(v.url).host === host,
  )?.[0];
}

function Study() {
  const [view, scene] = useState(4);
  return (
    <article className="os-article">
      <small>
        Estudo de cor <span>·</span> 03
      </small>
      <h2>A luz do horizonte</h2>
      <img
        src={images[view] + ".png"}
        alt={"Vista da cidade no tema " + wallpapers[view]}
      />
      <p>
        O sol já tinha sumido no mar, mas a cidade ainda brilhava em tons de
        violeta.
      </p>
      <p>Sobre a água, cada luz se alongava com o movimento das ondas.</p>
      <div className="os-flex">
        {[5, 3, 4, 7].map((v, i) => (
          <button key={v} aria-pressed={view === v} onClick={() => scene(v)}>
            {["Dia", "Entardecer", "Luar", "Noite"][i]}
          </button>
        ))}
      </div>
      <p>
        Escolha um ponto na paisagem e compare as três cenas. Qual cor aparece
        na sombra durante o dia? O que ganha destaque à noite?
      </p>
      <p>
        Use as anotações para registrar sua paleta. Para estudar outro assunto,
        abra <b>Alterar página</b> e escolha seu material.
      </p>
    </article>
  );
}

export function SpaceStarter({
  type,
  scene,
  save,
  edit,
}: {
  type: Choice;
  scene: number;
  save: (url: string) => void;
  edit: () => void;
}) {
  if (type === "reading") return <Study />;
  const item = suggestions[type],
    Icon = starters[type][1];
  const cover = "url(" + images[scene] + ".png)";
  return (
    <div
      className={"os-starter os-" + type}
      style={
        type === "live"
          ? {
              backgroundImage:
                "linear-gradient(0deg,#100820f5,transparent 94%)," + cover,
            }
          : undefined
      }
    >
      <div className="os-start-body">
        {type === "music" ? (
          <i style={{ backgroundImage: cover }} />
        ) : type === "chat" ? (
          <i>
            <ServiceIcon kind="chat" />
          </i>
        ) : type === "mail" ? (
          <i>
            <ServiceIcon kind="mail" />
          </i>
        ) : null}
        <div>
          <small>
            <Icon />
            {item.line}
          </small>
          <strong>{item.service}</strong>
        </div>
      </div>
      <div className="os-actions">
        <button
          className="os-play"
          aria-label={"Fixar e abrir " + item.service}
          title={"Fixar e abrir " + new URL(item.url).host + " no painel"}
          onClick={() => save(item.url)}
        >
          {type === "live" || type === "music" ? <Play /> : <Icon />} Fixar e
          abrir
        </button>
        <button title="Escolher outro site ou ferramenta" onClick={edit}>
          <Settings2 />
          Trocar
        </button>
      </div>
    </div>
  );
}
