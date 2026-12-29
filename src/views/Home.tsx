import { useEffect, useState } from "react";
import { Carousel, type CardItem } from "../components/Carousel";
import { Hero } from "../components/Hero";
import { continueWatching } from "../lib/db";
import { ambientColors, list } from "../lib/media";
import { usePlayer } from "../store/player";
import { useSettings } from "../store/settings";
import { useUi } from "../store/ui";
import type { Media, MediaType } from "../types";

const ROWS: { title: string; path: string; type: MediaType; query?: Record<string, string> }[] = [
  { title: "Di tendenza", path: "/trending/all/week", type: "movie" },
  { title: "Film popolari", path: "/movie/popular", type: "movie" },
  { title: "Serie TV", path: "/tv/popular", type: "tv" },
  { title: "Azione", path: "/discover/movie", type: "movie", query: { with_genres: "28" } },
  { title: "Commedia", path: "/discover/movie", type: "movie", query: { with_genres: "35" } },
  { title: "Fantascienza", path: "/discover/movie", type: "movie", query: { with_genres: "878" } },
];

export function Home() {
  const tmdbKey = useSettings((s) => s.tmdbKey);
  const playing = usePlayer((s) => !!s.session);
  const { notify, go } = useUi();
  const [rows, setRows] = useState<{ title: string; items: Media[] }[]>([]);
  const [resume, setResume] = useState<CardItem[]>([]);
  const [colors, setColors] = useState<[string, string] | null>(null);
  const hero = rows[0]?.items.find((m) => m.backdrop);

  useEffect(() => {
    if (!tmdbKey) return;
    let alive = true;
    Promise.allSettled(ROWS.map((r) => list(r.path, r.type, r.query))).then((results) => {
      if (!alive) return;
      setRows(results.map((res, i) => ({ title: ROWS[i]!.title, items: res.status === "fulfilled" ? res.value : [] })));
      const failed = results.find((r) => r.status === "rejected");
      if (failed) notify(failed.reason);
    });
    return () => {
      alive = false;
    };
  }, [tmdbKey, notify]);

  useEffect(() => {
    if (playing) return;
    continueWatching()
      .then((items) =>
        setResume(
          items.map((p) => ({
            type: p.media_type,
            id: p.tmdb_id,
            title: p.title,
            poster: p.poster,
            backdrop: p.backdrop,
            overview: "",
            year: null,
            rating: null,
            progress: p.position / p.duration,
          })),
        ),
      )
      .catch(notify);
  }, [playing, notify]);

  useEffect(() => {
    if (hero) void ambientColors(hero.backdrop).then(setColors);
  }, [hero]);

  if (!tmdbKey) {
    return (
      <div className="grid h-screen place-items-center">
        <button className="btn btn-primary" onClick={() => go("settings")}>
          Configura TMDB per iniziare
        </button>
      </div>
    );
  }
  return (
    <div className="pb-16">
      <div className="orb -top-40 -left-40" style={{ backgroundColor: colors?.[0] }} />
      <div className="orb -right-40 top-1/2" style={{ backgroundColor: colors?.[1] }} />
      <div className="relative">
        {hero ? <Hero media={hero} /> : <div className="h-[78vh] animate-pulse bg-white/5" />}
        <Carousel title="Continua a guardare" items={resume} wide />
        {rows.map((r) => (
          <Carousel key={r.title} title={r.title} items={r.items} />
        ))}
      </div>
    </div>
  );
}
