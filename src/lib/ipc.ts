import { invoke } from "@tauri-apps/api/core";
import type { Resolution, Stream, StreamResult, Track } from "../types";

export interface SubtitleRequest {
  videoUrl: string;
  videoHash: string | null;
  imdbId: string;
  language: string;
  season: number | null;
  episode: number | null;
  year: number | null;
  releaseType: string | null;
  fps: number | null;
}

export const ipc = {
  tmdb: <T>(key: string, path: string, query: Record<string, string> = {}) =>
    invoke<T>("tmdb_get", { key, path, query }),
  addonCheck: (manifest: string) => invoke<string>("addon_check", { manifest }),
  findStreams: (addons: string[], mediaType: string, id: string, language: string, resolution: Resolution) =>
    invoke<StreamResult>("find_streams", { addons, mediaType, id, language, resolution }),
  subtitle: (request: SubtitleRequest, openSubtitlesKey: string, subdlKey: string) =>
    invoke<{ path: string; matched: "hash" | "release" } | null>("fetch_subtitle", {
      request,
      openSubtitlesKey,
      subdlKey,
    }),
  load: (streams: Stream[], start: number, alang: string, slang: string) =>
    invoke<number>("player_load", { urls: streams.map((s) => s.url), start, alang, slang, timeoutSecs: 20 }),
  stop: () => invoke<void>("player_stop"),
  set: (name: string, value: string | number) => invoke<void>("player_set", { name, value: String(value) }),
  seek: (seconds: number, absolute = false) => invoke<void>("player_seek", { seconds, absolute }),
  tracks: () => invoke<Track[]>("player_tracks"),
  addSubtitle: (path: string, lang: string) => invoke<void>("player_sub_add", { path, lang }),
  snapshot: () => invoke<string>("player_snapshot"),
};
