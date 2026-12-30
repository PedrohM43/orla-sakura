import { useState } from "react";
import {
  BookOpen,
  MessageCircle,
  Music2,
  Play,
  Radio,
  Settings2,
} from "lucide-react";
import { images, wallpapers } from "./space-tools";
import { AppIcon } from "./glyphs";

export const starters = {
  reading: ["Luz e cor", BookOpen],
  live: ["Ao vivo", Radio],
  chat: ["Discord", MessageCircle],
  music: ["Spotify", Music2],
} as const;

type Choice = keyof typeof starters;
const suggestions = {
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

function Study() {
  const [view, scene] = useState(5);
  return (
    <article className="os-article">
      <small>
        Caderno de arte <span>/</span> Orla
      </small>
      <h2>Entre luz e cor</h2>
      <p>
        A luz muda a cidade ao longo do dia. Repare no reflexo das janelas e nas
        sombras dos prédios.
      </p>
      <img
        src={images[view] + ".png"}
        alt={"Vista da cidade no tema " + wallpapers[view]}
      />
      <div className="os-flex">
        {[5, 3, 7].map((v, i) => (
          <button key={v} aria-pressed={view === v} onClick={() => scene(v)}>
            {["Dia", "Entardecer", "Noite"][i]}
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
            <AppIcon id="discord" name="Discord" />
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
          <Play /> Fixar e abrir
        </button>
        <button title="Escolher outro site ou ferramenta" onClick={edit}>
          <Settings2 />
          Trocar
        </button>
      </div>
    </div>
  );
}
