import { useSettings } from "../store/settings";
import type { Details, Episode, Media, MediaRef, MediaType, Person } from "../types";
import { cached } from "./db";
import { ipc } from "./ipc";

export const image = (path: string | null, size: "w185" | "w342" | "w780" | "original") =>
  path ? `https://image.tmdb.org/t/p/${size}${path}` : undefined;

interface RawMedia {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
}
interface RawCredit {
  id: number;
  name: string;
  profile_path: string | null;
  character?: string;
  roles?: { character: string }[];
  job?: string;
  jobs?: { job: string }[];
}
interface RawDetails extends RawMedia {
  genres: { name: string }[];
  runtime?: number | null;
  seasons?: { season_number: number }[];
  created_by?: { id: number; name: string; profile_path: string | null }[];
  external_ids?: { imdb_id?: string | null };
  credits?: { cast: RawCredit[]; crew: RawCredit[] };
  aggregate_credits?: { cast: RawCredit[]; crew: RawCredit[] };
  recommendations?: { results: RawMedia[] };
}

function toMedia(r: RawMedia, fallback: MediaType): Media {
  const type: MediaType = r.media_type === "tv" || r.media_type === "movie" ? r.media_type : fallback;
  const date = r.release_date || r.first_air_date;
  return {
    type,
    id: r.id,
    title: r.title ?? r.name ?? "",
    poster: r.poster_path ?? null,
    backdrop: r.backdrop_path ?? null,
    overview: r.overview ?? "",
    year: date ? Number(date.slice(0, 4)) : null,
    rating: r.vote_average || null,
  };
}

const key = () => useSettings.getState().tmdbKey;
const get = <T>(path: string, query: Record<string, string> = {}, ttl = 3600) =>
  cached<T>(`tmdb:${path}:${JSON.stringify(query)}`, ttl, () => ipc.tmdb<T>(key(), path, query));

export async function list(path: string, type: MediaType, query: Record<string, string> = {}): Promise<Media[]> {
  const res = await get<{ results: RawMedia[] }>(path, query);
  return res.results.map((r) => toMedia(r, type));
}

export async function search(text: string): Promise<Media[]> {
  const res = await get<{ results: RawMedia[] }>("/search/multi", { query: text }, 600);
  return res.results.filter((r) => r.media_type !== "person").map((r) => toMedia(r, "movie"));
}

export async function details(ref: MediaRef): Promise<Details> {
  const credits = ref.type === "tv" ? "aggregate_credits" : "credits";
  const r = await get<RawDetails>(`/${ref.type}/${ref.id}`, {
    append_to_response: `${credits},external_ids,recommendations`,
  });
  const source = r.aggregate_credits ?? r.credits ?? { cast: [], crew: [] };
  const person = (c: RawCredit, role: string): Person => ({ id: c.id, name: c.name, role, photo: c.profile_path });
  const wanted = new Set(["Director", "Writer", "Screenplay"]);
  const labels: Record<string, string> = { Director: "Regia", Writer: "Sceneggiatura", Screenplay: "Sceneggiatura" };
  const crew = [
    ...(r.created_by ?? []).map((c) => person(c, "Creatore")),
    ...source.crew.flatMap((c) => {
      const job = c.job ?? c.jobs?.find((j) => wanted.has(j.job))?.job;
      return job && wanted.has(job) ? [person(c, labels[job] ?? job)] : [];
    }),
  ];
  return {
    ...toMedia(r, ref.type),
    imdbId: r.external_ids?.imdb_id ?? null,
    genres: r.genres.map((g) => g.name),
    runtime: r.runtime ?? null,
    seasons: (r.seasons ?? []).map((s) => s.season_number).filter((n) => n > 0),
    cast: source.cast.slice(0, 20).map((c) => person(c, c.character ?? c.roles?.[0]?.character ?? "")),
    crew: crew.filter((c, i) => crew.findIndex((o) => o.id === c.id && o.role === c.role) === i).slice(0, 8),
    similar: (r.recommendations?.results ?? []).map((m) => toMedia(m, ref.type)),
  };
}

export async function season(showId: number, number: number): Promise<Episode[]> {
  const res = await get<{
    episodes: { episode_number: number; name: string; overview: string; still_path: string | null; runtime: number | null }[];
  }>(`/tv/${showId}/season/${number}`);
  return res.episodes.map((e) => ({
    season: number,
    number: e.episode_number,
    title: e.name,
    overview: e.overview,
    still: e.still_path,
    runtime: e.runtime,
  }));
}

export async function person(id: number) {
  const p = await get<{
    name: string;
    biography: string;
    profile_path: string | null;
    combined_credits: { cast: (RawMedia & { popularity: number })[] };
  }>(`/person/${id}`, { append_to_response: "combined_credits" });
  const seen = new Set<string>();
  const credits = [...p.combined_credits.cast]
    .sort((a, b) => b.popularity - a.popularity)
    .map((c) => toMedia(c, "movie"))
    .filter((m) => m.poster && !seen.has(`${m.type}${m.id}`) && seen.add(`${m.type}${m.id}`))
    .slice(0, 30);
  return { name: p.name, biography: p.biography, photo: p.profile_path, credits };
}

/** Dominant colours of a backdrop, for the ambient background. */
export function ambientColors(path: string | null): Promise<[string, string] | null> {
  const src = image(path, "w185");
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onerror = () => resolve(null);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 2;
      canvas.height = 1;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(null);
      ctx.drawImage(img, 0, 0, 2, 1);
      const d = ctx.getImageData(0, 0, 2, 1).data;
      resolve([`rgb(${d[0]} ${d[1]} ${d[2]})`, `rgb(${d[4]} ${d[5]} ${d[6]})`]);
    };
    img.src = src;
  });
}
