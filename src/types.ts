export type MediaType = "movie" | "tv";
export type Resolution = "4K" | "1080p" | "720p" | "480p";
export const RESOLUTIONS: Resolution[] = ["4K", "1080p", "720p", "480p"];

export interface MediaRef {
  type: MediaType;
  id: number;
}

export interface Media extends MediaRef {
  title: string;
  poster: string | null;
  backdrop: string | null;
  overview: string;
  year: number | null;
  rating: number | null;
}

export interface Episode {
  season: number;
  number: number;
  title: string;
  overview: string;
  still: string | null;
  runtime: number | null;
}

export interface Person {
  id: number;
  name: string;
  role: string;
  photo: string | null;
}

export interface Details extends Media {
  imdbId: string | null;
  genres: string[];
  runtime: number | null;
  seasons: number[];
  cast: Person[];
  crew: Person[];
  similar: Media[];
}

export interface Stream {
  url: string;
  resolution: Resolution;
  hdr: string[];
  codec: string | null;
  languages: string[];
  cached: boolean;
  seeders: number;
  sizeBytes: number;
  releaseType: string | null;
  fileName: string | null;
  videoHash: string | null;
}

export interface StreamResult {
  streams: Stream[];
  unplayable: number;
  failed_addons: number;
}

export interface Track {
  id: number;
  kind: "video" | "audio" | "sub";
  lang: string | null;
  title: string | null;
  codec: string | null;
  channels: number | null;
  external: boolean;
  selected: boolean;
}

export interface PlayerSnapshot {
  position: number;
  duration: number;
  paused: boolean;
  buffering: boolean;
  ended: boolean;
  volume: number;
  subDelay: number;
}

export interface Progress {
  media_type: MediaType;
  tmdb_id: number;
  season: number;
  episode: number;
  position: number;
  duration: number;
  title: string;
  poster: string | null;
  backdrop: string | null;
  updated_at: number;
}
