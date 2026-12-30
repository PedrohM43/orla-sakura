import { useEffect, useState } from "react";
import { defaults, type Settings } from "../core/settings";
import {
  menuBase,
  palettes,
  resolveScene,
  resolveTone,
  type Weather,
} from "../core/atmosphere";
import { readWeather, updateWeather, weatherKey } from "../core/weather";
import { photoKey, readPhoto } from "./wallpaper";

export function useAmbience(p: Settings, home = false) {
  const [now, tick] = useState(Date.now);
  const [weather, setWeather] = useState<Weather>();
  const [photo, setPhoto] = useState("");
  useEffect(() => {
    let generation = 0;
    const read = async () => {
      const id = ++generation;
      const data = await readWeather();
      if (id === generation) {
        // The new observation may be newer than the last clock tick.
        tick(Date.now());
        setWeather(data);
      }
    };
    const changed = (delta: Record<string, chrome.storage.StorageChange>) => {
      if (delta[weatherKey]) void read();
    };
    chrome.storage.local.onChanged.addListener(changed);
    void read();
    return () => {
      generation++;
      chrome.storage.local.onChanged.removeListener(changed);
    };
  }, []);
  const hasCity = !!weather;
  useEffect(() => {
    let timer = 0;
    function update() {
      clearTimeout(timer);
      if (document.hidden) return;
      const t = Date.now();
      tick(t);
      if (home && hasCity) void updateWeather().catch(() => {});
      timer = window.setTimeout(update, 60_000 - (t % 60_000) + 30);
    }
    if (home || p.sceneMode === "weather" || p.sceneMode === "time") {
      update();
      document.addEventListener("visibilitychange", update);
    }
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [p.sceneMode, home, hasCity]);
  useEffect(() => {
    if (!home) return;
    let url = "",
      generation = 0;
    const read = async () => {
      const id = ++generation;
      const hasFile = (await chrome.storage.local.get(photoKey))[photoKey];
      const blob = hasFile
        ? await readPhoto().catch(() => undefined)
        : undefined;
      if (id !== generation) return;
      if (url) URL.revokeObjectURL(url);
      url = blob ? URL.createObjectURL(blob) : "";
      setPhoto(url);
    };
    const changed = (delta: Record<string, chrome.storage.StorageChange>) => {
      if (delta[photoKey]) void read();
    };
    chrome.storage.local.onChanged.addListener(changed);
    void read();
    return () => {
      generation++;
      if (url) URL.revokeObjectURL(url);
      chrome.storage.local.onChanged.removeListener(changed);
    };
  }, [home]);
  const scene = resolveScene(p.sceneMode, p.scene, weather?.forecast, now);
  const tone = resolveTone(p.sceneMode, scene, p.menuTone);
  const palette = palettes[tone];
  const variables = {
    "--orla-menu": menuBase(tone, p.menuTone === "auto", p.theme === "black"),
    "--orla-layer": palette.soft,
    "--orla-glow": palette.accent,
    "--accent": p.accent === defaults.accent ? palette.accent : p.accent,
    "--radius": p.round + "px",
  };
  return { now, weather, photo, scene, tone, variables };
}
export type Ambience = ReturnType<typeof useAmbience>;
