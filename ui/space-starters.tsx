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

const lessons = [
  {
    scene: 5,
    label: "Dia",
    text: "A luz do sol deixa as nuvens quase brancas. Entre os prédios, as sombras ganham tons de azul.",
    prompt:
      "Escolha uma fachada. Que cor você usaria para pintar o lado que ficou na sombra?",
  },
  {
    scene: 3,
    label: "Entardecer",
    text: "O rosa do céu chega às janelas. Nos prédios mais distantes, o violeta já ocupa quase toda a fachada.",
    prompt:
      "Compare o contorno dos prédios com o céu. Onde as duas cores quase se misturam?",
  },
  {
    scene: 4,
    label: "Luar",
    text: "O céu e o mar têm tons próximos de azul. Um ponto de luz na costa desenha um caminho sobre a água.",
    prompt:
      "Observe os reflexos. Que cor você escolheria para a parte mais clara de cada onda?",
  },
  {
    scene: 7,
    label: "Noite",
    text: "Na chuva, as luzes dos prédios se espalham. As gotas atravessam o céu violeta em linhas finas.",
    prompt:
      "Compare esta cena com a de luar. Qual detalhe chama sua atenção primeiro em cada uma?",
  },
] as const;

function Study({ position, edit }: { position: string; edit: () => void }) {
  // Only the selected illustration belongs to this tab. A reorder preserves
  // the logical position. Never put the journal or its text in web storage.
  const key = "orla.study.scene:" + position;
  const [index, select] = useState(() => {
    try {
      const saved = sessionStorage.getItem(key);
      const found = lessons.findIndex((v) => String(v.scene) === saved);
      if (found >= 0) return found;
    } catch {
      /* session storage unavailable */
    }
    return 2;
  });
  const lesson = lessons[index];
  return (
    <article className="os-article">
      <small>
        Estudo de cor <span>·</span> {index + 1} de {lessons.length}
      </small>
      <h2>A luz do horizonte</h2>
      <img
        src={images[lesson.scene] + ".png"}
        alt={"Paisagem no tema " + wallpapers[lesson.scene]}
      />
      <div className="os-flex" role="group" aria-label="Iluminação da paisagem">
        {lessons.map((item, i) => (
          <button
            key={item.scene}
            aria-pressed={i === index}
            onClick={() => {
              select(i);
              try {
                sessionStorage.setItem(key, String(item.scene));
              } catch {
                /* local selection still works */
              }
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <section aria-live="polite" aria-atomic="true">
        <p>{lesson.text}</p>
        <p>{lesson.prompt}</p>
      </section>
      <p>Registre sua paleta no caderno.</p>
      <button type="button" className="os-replace-reading" onClick={edit}>
        <BookOpen size={15} /> Escolher outro material
      </button>
    </article>
  );
}

export function SpaceStarter({
  type,
  position,
  scene,
  save,
  edit,
}: {
  type: Choice;
  position: string;
  scene: number;
  save: (url: string) => void;
  edit: () => void;
}) {
  if (type === "reading") return <Study position={position} edit={edit} />;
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
