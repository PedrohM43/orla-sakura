import type { StreamJob } from "./video-provider";
export const videoDocument = "video-background.html";
export const videoConnection = "orla-video-transport";
export const inBackground = "Pode fechar a aba. Mantenha o Orla aberto.";
export const videoOfflineError =
  "Não foi possível preparar o vídeo em segundo plano. Tente novamente.";
export type VideoJob = {
  key: string;
  title: string;
  height: number;
  percent: number;
  phase:
    | "waiting"
    | "loading"
    | "joining"
    | "saving"
    | "done"
    | "canceled"
    | "failed";
  bytes: number;
  error?: string;
};
export const phaseLabel: Record<VideoJob["phase"], string> = {
  waiting: "Na fila de downloads",
  loading: "Baixando em segundo plano",
  joining: "Juntando vídeo e áudio",
  saving: "Salvando arquivo",
  done: "Download concluído",
  canceled: "Download cancelado",
  failed: "Falha no download",
};
export type VideoCommand =
  | { op: "start"; stream: StreamJob; owner: string }
  | { op: "list" | "idle" }
  | { op: "get" | "cancel"; key: string; owner?: string };
export type VideoReply = {
  job?: VideoJob;
  jobs?: VideoJob[];
  idle?: boolean;
  error?: string;
};
