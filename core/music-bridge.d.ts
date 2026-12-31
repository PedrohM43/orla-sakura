import type { MusicData, MusicId, MusicCommand } from "./music-api";
export function musicBridge(
  provider: MusicId,
  command: MusicCommand,
  value: number,
): MusicData | null;
