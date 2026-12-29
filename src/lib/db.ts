import Database from "@tauri-apps/plugin-sql";
import type { Media, MediaRef, MediaType, Progress } from "../types";

let connection: Promise<Database> | null = null;
const db = () => (connection ??= Database.load("sqlite:app.db"));
const now = () => Math.floor(Date.now() / 1000);

export async function loadSetting(key: string): Promise<string | null> {
  const rows = await (await db()).select<{ value: string }[]>("SELECT value FROM settings WHERE key = $1", [key]);
  return rows[0]?.value ?? null;
}

export async function saveSetting(key: string, value: string): Promise<void> {
  await (await db()).execute("INSERT OR REPLACE INTO settings (key, value) VALUES ($1, $2)", [key, value]);
}

export async function saveProgress(p: Omit<Progress, "updated_at">): Promise<void> {
  await (await db()).execute(
    `INSERT OR REPLACE INTO progress
     (media_type, tmdb_id, season, episode, position, duration, title, poster, backdrop, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [p.media_type, p.tmdb_id, p.season, p.episode, p.position, p.duration, p.title, p.poster, p.backdrop, now()],
  );
}

export async function progressFor(ref: MediaRef): Promise<Progress[]> {
  return (await db()).select<Progress[]>(
    "SELECT * FROM progress WHERE media_type = $1 AND tmdb_id = $2 ORDER BY updated_at DESC",
    [ref.type, ref.id],
  );
}

/** Latest entry per title, excluding the finished ones. */
export async function continueWatching(): Promise<Progress[]> {
  const rows = await (await db()).select<Progress[]>("SELECT * FROM progress ORDER BY updated_at DESC LIMIT 200");
  const seen = new Set<string>();
  return rows.filter((r) => {
    const key = `${r.media_type}:${r.tmdb_id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return r.position < r.duration * 0.95;
  });
}

interface FavoriteRow {
  media_type: MediaType;
  tmdb_id: number;
  title: string;
  poster: string | null;
  backdrop: string | null;
}

export async function favorites(): Promise<Media[]> {
  const rows = await (await db()).select<FavoriteRow[]>("SELECT * FROM favorites ORDER BY added_at DESC");
  return rows.map((r) => ({
    type: r.media_type,
    id: r.tmdb_id,
    title: r.title,
    poster: r.poster,
    backdrop: r.backdrop,
    overview: "",
    year: null,
    rating: null,
  }));
}

export async function isFavorite(ref: MediaRef): Promise<boolean> {
  const rows = await (await db()).select<unknown[]>(
    "SELECT 1 FROM favorites WHERE media_type = $1 AND tmdb_id = $2",
    [ref.type, ref.id],
  );
  return rows.length > 0;
}

export async function setFavorite(m: Media, on: boolean): Promise<void> {
  const conn = await db();
  if (on) {
    await conn.execute(
      "INSERT OR REPLACE INTO favorites (media_type, tmdb_id, title, poster, backdrop, added_at) VALUES ($1,$2,$3,$4,$5,$6)",
      [m.type, m.id, m.title, m.poster, m.backdrop, now()],
    );
  } else {
    await conn.execute("DELETE FROM favorites WHERE media_type = $1 AND tmdb_id = $2", [m.type, m.id]);
  }
}

/** JSON cache with expiry. A broken cache never blocks the request. */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  try {
    const rows = await (await db()).select<{ value: string }[]>(
      "SELECT value FROM cache WHERE key = $1 AND expires_at > $2",
      [key, now()],
    );
    if (rows[0]) return JSON.parse(rows[0].value) as T;
  } catch (e) {
    console.warn("cache read failed", e);
  }
  const value = await load();
  try {
    await (await db()).execute("INSERT OR REPLACE INTO cache (key, value, expires_at) VALUES ($1,$2,$3)", [
      key,
      JSON.stringify(value),
      now() + ttlSeconds,
    ]);
  } catch (e) {
    console.warn("cache write failed", e);
  }
  return value;
}
