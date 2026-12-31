// Only public starting addresses are stored. Authentication stays inside the
// selected profile's WebView2 environment, shared with the app rail.
import { socialApps } from "./apps";

export type SiteChoice = { id: string; name: string; url: string };
export type Collection = "conversation" | "cinema";
export const isCollection = (id: string): id is Collection =>
  id === "conversation" || id === "cinema";

export const collections: Record<Collection, SiteChoice[]> = {
  conversation: [
    ...["whatsapp", "instagram", "discord", "telegram", "x"].map((id) =>
      socialApps.find((app) => app.id === id)!,
    ),
    { id: "messenger", name: "Messenger", url: "https://www.messenger.com/" },
  ],
  cinema: [
    { id: "netflix", name: "Netflix", url: "https://www.netflix.com/" },
    { id: "prime", name: "Prime Video", url: "https://www.primevideo.com/" },
    {
      id: "crunchyroll",
      name: "Crunchyroll",
      url: "https://www.crunchyroll.com/",
    },
    { id: "disney", name: "Disney+", url: "https://www.disneyplus.com/" },
    { id: "max", name: "HBO Max", url: "https://www.hbomax.com/" },
  ],
};

const byHost = new Map(
  Object.values(collections)
    .flat()
    .map((app) => [new URL(app.url).host, app]),
);
export function collectionSite(host?: string) {
  return host ? byHost.get(host) : undefined;
}
