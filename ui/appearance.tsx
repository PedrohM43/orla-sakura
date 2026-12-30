import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  CalendarDays,
  Check,
  ChevronRight,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSun,
  CloudSunRain,
  Droplets,
  Image as Picture,
  PawPrint,
  ImagePlus,
  MapPin,
  Moon,
  Palette,
  RefreshCw,
  Search,
  Snowflake,
  Sun,
  Sunrise,
  Sunset,
  Trash2,
} from "lucide-react";
import { change, scenes } from "../core/settings";
import {
  condition,
  daylightAt,
  palettes,
  recent,
  snow,
  storm,
  wet,
  type City,
  type Tone,
} from "../core/atmosphere";
import { searchCities, selectCity, updateWeather } from "../core/weather";
import type { Ambience } from "./ambience";
import { setPhoto } from "./wallpaper";
import { Row, Toggle, type Props } from "./common";

type AppearanceProps = Props & { view: Ambience };
function Sky({ code, day = true }: { code: number; day?: boolean }) {
  const Icon = storm(code)
    ? CloudLightning
    : snow(code)
      ? Snowflake
      : wet(code)
        ? CloudRain
        : code === 45 || code === 48
          ? CloudFog
          : code === 3
            ? Cloud
            : code === 2
              ? day
                ? CloudSun
                : CloudMoon
              : day
                ? Sun
                : Moon;
  return <Icon aria-hidden="true" />;
}
export function WeatherButton({
  view: { weather, now },
  open,
}: {
  view: Ambience;
  open: () => void;
}) {
  const f = weather?.forecast;
  const live = recent(f, now);
  const day = live && daylightAt(f, now);
  const label = live
    ? weather?.city.name + " · " + f.degrees + " °C · " + condition(f.code, day)
    : "Previsão do tempo";
  return (
    <button
      className="glass weather-chip"
      aria-label="Previsão do tempo"
      title={label}
      onClick={open}
    >
      {live ? (
        <>
          <Sky code={f.code} day={day} />
          <b>{f.degrees}°</b>
          <span>{weather?.city.name}</span>
        </>
      ) : (
        <>
          <CloudSunRain aria-hidden="true" />
          <span>Previsão</span>
        </>
      )}
    </button>
  );
}
function CitySearch({ choose }: { choose: (c: City) => void }) {
  const [query, setQuery] = useState("");
  const [cities, setCities] = useState<City[]>([]);
  const [status, announce] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  return (
    <div className="city-search">
      <h3>Escolha uma cidade</h3>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          pending.current?.abort();
          const active = new AbortController();
          pending.current = active;
          setCities([]);
          announce("Buscando cidades…");
          try {
            const list = await searchCities(query, active.signal);
            if (!active.signal.aborted) {
              setCities(list);
              announce(
                list.length
                  ? ""
                  : "Nenhuma cidade encontrada. Tente outro nome.",
              );
            }
          } catch {
            if (!active.signal.aborted)
              announce(
                "Não foi possível buscar cidades. Confira sua conexão e tente de novo.",
              );
          }
        }}
      >
        <input
          type="search"
          aria-label="Nome da cidade"
          placeholder="Ex. Belo Horizonte"
          minLength={2}
          maxLength={80}
          required
          autoComplete="off"
          value={query}
          onChange={(e) => {
            pending.current?.abort();
            setQuery(e.target.value);
            setCities([]);
            announce("");
          }}
        />
        <button
          aria-label="Buscar cidade"
          className="sky-search"
          disabled={query.trim().length < 2}
        >
          <Search size={18} />
        </button>
      </form>
      <p className="sky-note">
        A busca envia o nome digitado ao Open-Meteo. Ao escolher uma cidade,
        você ativa a previsão e o tema automático com as coordenadas aproximadas
        dela.
      </p>
      <div role="status">{status}</div>
      {cities.map((city, i) => (
        <button key={i} className="city-result" onClick={() => choose(city)}>
          <MapPin />
          <span>
            <strong>{city.name}</strong>
            <small>{city.area}</small>
          </span>
          <ChevronRight />
        </button>
      ))}
    </div>
  );
}
function WeatherPage({ p, view: { weather, now }, show }: AppearanceProps) {
  const [editing, edit] = useState(false);
  const [busy, wait] = useState(false);
  const [error, say] = useState("");
  const f = weather?.forecast;
  const live = recent(f, now);
  const time = (t: number) =>
    new Date(t).toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: f?.zone,
    });
  const request = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    wait(true);
    say("");
    try {
      await fn();
    } catch {
      say("Não foi possível salvar a alteração. Tente de novo.");
    } finally {
      wait(false);
    }
  };
  return (
    <div className="sky-editor" aria-busy={busy}>
      {weather && (
        <>
          <div className="sky-card">
            <div className="city-label">
              <MapPin size={17} />
              <strong>{weather.city.name}</strong>
              <button
                className="icon"
                title="Atualizar previsão"
                aria-label="Atualizar previsão"
                disabled={busy}
                onClick={() => request(() => updateWeather(true))}
              >
                <RefreshCw size={16} />
              </button>
            </div>
            <small>{weather.city.area}</small>
            {live ? (
              <>
                <div className="degrees">
                  <Sky code={f.code} day={daylightAt(f, now)} />
                  {f.degrees}°
                  <span>{condition(f.code, daylightAt(f, now))}</span>
                </div>
                <div className="sun-path">
                  {f.days[0]?.sunrise && (
                    <span>
                      <Sunrise /> {time(f.days[0].sunrise)}
                    </span>
                  )}
                  {f.days[0]?.sunset && (
                    <span>
                      <Sunset /> {time(f.days[0].sunset)}
                    </span>
                  )}
                  <small>Atualizado às {time(f.updated)}</small>
                </div>
              </>
            ) : (
              <p role="status">
                {weather.failedAt
                  ? "Previsão indisponível agora."
                  : "Buscando previsão…"}
              </p>
            )}
          </div>
          {weather.failedAt && (
            <p role="status">
              {live
                ? "Exibindo a última previsão disponível."
                : "O Orla tentará atualizar novamente."}{" "}
              {!live && p.sceneMode === "weather"
                ? "O tema segue a hora do computador por enquanto."
                : ""}
            </p>
          )}
          {live && (
            <div className="daystrip">
              <h3>
                <CalendarDays size={16} /> Próximos dias
              </h3>
              {f.days.map((d, i) => (
                <div
                  className="day-forecast"
                  key={d.time}
                  title={condition(d.code)}
                >
                  <span>
                    {i === 0
                      ? "Hoje"
                      : new Date(d.time).toLocaleDateString("pt-BR", {
                          weekday: "short",
                          timeZone: f.zone,
                        })}
                  </span>
                  <span aria-label={condition(d.code)}>
                    <Sky code={d.code} />
                  </span>
                  <small>
                    <Droplets size={13} />
                    {d.rain == null ? "—" : d.rain + "%"}
                  </small>
                  <span>{d.low}°</span>
                  <b>{d.high}°</b>
                </div>
              ))}
            </div>
          )}
          <Toggle
            label="Usar o clima no tema"
            value={p.sceneMode === "weather"}
            set={(v) =>
              change({
                sceneMode: v ? "weather" : p.manualPhoto ? "photo" : "fixed",
              })
            }
            sub="Acompanha a chuva e os horários do sol na cidade escolhida."
          />
          <Row action={() => edit(!editing)}>
            <MapPin />
            {editing ? "Cancelar troca" : "Trocar cidade"}
          </Row>
          <Row
            action={() =>
              request(async () => {
                await selectCity();
                await change((prev) =>
                  prev.sceneMode === "weather" ? { sceneMode: "time" } : {},
                );
                edit(false);
              })
            }
          >
            <Trash2 />
            Desativar previsão e apagar cidade
          </Row>
        </>
      )}
      {(!weather || editing) && (
        <CitySearch
          choose={(city) =>
            request(async () => {
              await selectCity(city);
              await change({ sceneMode: "weather" });
              edit(false);
              await updateWeather();
            })
          }
        />
      )}
      {error && <p role="alert">{error}</p>}
      <p className="sky-note">
        Previsão por{" "}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>
        . A cidade fica neste perfil. A previsão é atualizada a cada 30 minutos
        com a nova aba visível ou o tema por clima ativo.
      </p>
      <Row action={() => show("appearance")}>
        <Palette />
        Editar tema
      </Row>
    </div>
  );
}

function Wallpapers({ view, p }: AppearanceProps) {
  const chooser = useRef<HTMLInputElement>(null);
  const [error, say] = useState("");
  const [busy, wait] = useState(false);
  const save = async (file?: File) => {
    wait(true);
    say("");
    try {
      await setPhoto(file);
      await change((prev) =>
        file
          ? { sceneMode: "photo" }
          : prev.sceneMode === "photo"
            ? { sceneMode: "fixed" }
            : { manualPhoto: false },
      );
    } catch (e) {
      say(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Não foi possível guardar a imagem neste perfil.",
      );
    } finally {
      wait(false);
    }
  };
  return (
    <div className="wall-editor">
      <button
        className="wall-choose"
        disabled={busy}
        onClick={() => chooser.current?.click()}
      >
        <ImagePlus size={19} /> Escolher imagem do computador
      </button>
      <p className="sky-note">
        JPG, PNG ou WebP de até 12 MB. A imagem fica só neste perfil.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="wall-gallery">
        {[3, 5, 4, 6, 7, 8, 0, 1, 2].map((i) => (
          <button
            aria-pressed={p.sceneMode === "fixed" && p.scene === i}
            key={i}
            onClick={() => change({ scene: i, sceneMode: "fixed" })}
          >
            <i className={"scene" + i} />
            <span>{scenes[i].label}</span>
            <Check />
          </button>
        ))}
        {view.photo && (
          <button
            aria-pressed={p.sceneMode === "photo"}
            onClick={() => change({ sceneMode: "photo" })}
          >
            <i style={{ backgroundImage: "url(" + view.photo + ")" }} />
            <span>Minha imagem</span>
            <Check />
          </button>
        )}
      </div>
      <input
        hidden
        type="file"
        ref={chooser}
        accept="image/jpeg,image/png,image/webp"
        aria-label="Arquivo de papel de parede"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) void save(file);
        }}
      />
      {view.photo && (
        <Row
          action={() => {
            if (!busy) void save();
          }}
        >
          <Trash2 />
          Remover minha imagem
        </Row>
      )}
      <p className="sky-note">
        Ao escolher um fundo, ele permanece fixo até você reativar o modo
        automático.
      </p>
    </div>
  );
}
function ThemePage({ view, p, show }: AppearanceProps) {
  const photo = p.sceneMode === "photo" && view.photo;
  const manual = p.sceneMode === "fixed" || p.sceneMode === "photo";
  const modes = [
    {
      key: "fixed",
      label: "Manual",
      text: "Mantenha o papel de parede que escolheu.",
    },
    {
      key: "time",
      label: "Horário",
      text: "O fundo muda de manhã, ao entardecer e à noite, pelo relógio do computador.",
    },
    {
      key: "weather",
      label: "Clima",
      text:
        "O fundo acompanha o sol e a chuva em " +
        (view.weather?.city.name || "sua cidade") +
        ".",
    },
  ] as const;
  return (
    <div className="theme-editor">
      <div
        className={"theme-preview scene" + view.scene}
        style={
          photo ? { backgroundImage: "url(" + view.photo + ")" } : undefined
        }
      >
        <span>{photo ? "Minha imagem" : scenes[view.scene].caption}</span>
      </div>
      <Row action={() => show("wallpapers")}>
        <Picture />
        Trocar papel de parede
      </Row>
      <Row action={() => show("companion")}>
        <PawPrint />
        Meu Muse
      </Row>
      <h3>Mudar o tema</h3>
      <div className="sky-modes">
        {modes.map((m) => (
          <button
            key={m.key}
            aria-pressed={m.key === "fixed" ? manual : p.sceneMode === m.key}
            onClick={() => {
              if (m.key === "weather" && !view.weather) {
                show("weather");
                return;
              }
              if (m.key === "fixed" && manual) return;
              void change({
                sceneMode:
                  m.key === "fixed" && p.manualPhoto && view.photo
                    ? "photo"
                    : m.key,
              });
            }}
          >
            {m.label}
          </button>
        ))}
      </div>
      <p className="sky-note">
        {modes.find((m) => m.key === (manual ? "fixed" : p.sceneMode))?.text}
      </p>
      <Row action={() => show("weather")}>
        <CloudSunRain />
        {view.weather
          ? "Previsão em " + view.weather.city.name
          : "Configurar previsão"}
      </Row>
      <h3>Cor dos menus e da barra</h3>
      <Toggle
        value={p.menuTone === "auto"}
        label="Combinar com o fundo"
        set={(v) => change({ menuTone: v ? "auto" : view.tone, theme: "dark" })}
      />
      <div className="palettes">
        {(Object.keys(palettes) as Tone[]).map((t) => (
          <button
            key={t}
            style={
              {
                "--base": palettes[t].base,
                "--secondary": palettes[t].soft,
                "--color": palettes[t].accent,
              } as CSSProperties
            }
            aria-pressed={p.menuTone === t}
            onClick={() => change({ menuTone: t, theme: "dark" })}
          >
            <i>
              <Check size={16} />
            </i>
            {palettes[t].label}
          </button>
        ))}
      </div>
      <Row action={() => show("options")}>
        <Palette />
        Mais opções de aparência
      </Row>
    </div>
  );
}
export function Appearance(props: AppearanceProps & { page: string }) {
  if (props.page === "weather") return <WeatherPage {...props} />;
  if (props.page === "wallpapers") return <Wallpapers {...props} />;
  return <ThemePage {...props} />;
}
