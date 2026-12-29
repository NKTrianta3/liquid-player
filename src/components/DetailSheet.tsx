import { useEffect, useState } from "react";
import { isFavorite, progressFor, setFavorite } from "../lib/db";
import { ambientColors, details, image, season } from "../lib/media";
import { play } from "../lib/playback";
import { usePlayer } from "../store/player";
import { useUi } from "../store/ui";
import type { Details, Episode, MediaRef, Progress } from "../types";
import { Carousel } from "./Carousel";

export function DetailSheet({ target }: { target: MediaRef }) {
  const { back, openPerson, notify } = useUi();
  const session = usePlayer((s) => s.session);
  const [data, setData] = useState<Details | null>(null);
  const [favorite, setFav] = useState(false);
  const [history, setHistory] = useState<Progress[]>([]);
  const [seasonNo, setSeasonNo] = useState<number | null>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [colors, setColors] = useState<[string, string] | null>(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    setEpisodes([]);
    Promise.all([details(target), isFavorite(target), progressFor(target)])
      .then(([d, fav, h]) => {
        if (!alive) return;
        setData(d);
        setFav(fav);
        setHistory(h);
        setSeasonNo(d.type === "tv" ? (h[0]?.season ?? d.seasons[0] ?? null) : null);
        void ambientColors(d.backdrop).then((c) => alive && setColors(c));
      })
      .catch(notify);
    return () => {
      alive = false;
    };
  }, [target, notify]);

  // Refresh progress bars when the player closes.
  useEffect(() => {
    if (!session) progressFor(target).then(setHistory).catch(notify);
  }, [session, target, notify]);

  useEffect(() => {
    if (seasonNo === null) return;
    let alive = true;
    season(target.id, seasonNo)
      .then((e) => alive && setEpisodes(e))
      .catch(notify);
    return () => {
      alive = false;
    };
  }, [target.id, seasonNo, notify]);

  const ratio = (e: Episode) => {
    const p = history.find((h) => h.season === e.season && h.episode === e.number);
    return p ? p.position / p.duration : 0;
  };

  return (
    <div data-layer className="fixed inset-0 z-30 overflow-y-auto bg-[#07070a] pb-16">
      <div className="orb -top-40 -left-40" style={{ backgroundColor: colors?.[0] }} />
      <div className="orb -right-40 top-1/2" style={{ backgroundColor: colors?.[1] }} />
      <button className="glass fixed top-4 left-4 z-40 cursor-pointer rounded-full px-4 py-2" aria-label="Chiudi" onClick={back}>
        ✕
      </button>
      {!data ? (
        <p className="p-24">Caricamento…</p>
      ) : (
        <div className="relative">
          <header className="relative h-[60vh]">
            <img
              src={image(data.backdrop, "original")}
              alt=""
              className="size-full object-cover [mask-image:linear-gradient(to_bottom,black_40%,transparent)]"
            />
            <div className="absolute bottom-0 left-12 max-w-2xl">
              <h1 className="text-4xl font-bold">{data.title}</h1>
              <p className="mt-2 text-sm text-white/70">
                {[
                  data.year,
                  data.type === "tv" ? `${data.seasons.length} stagioni` : data.runtime && `${data.runtime} min`,
                  data.genres.join(", "),
                  data.rating && `★ ${data.rating.toFixed(1)}`,
                ]
                  .filter(Boolean)
                  .join("  ·  ")}
              </p>
              <div className="mt-4 flex gap-3">
                <button className="btn btn-primary" onClick={() => void play(data)}>
                  ▶ {history.length ? "Riprendi" : "Riproduci"}
                </button>
                <button
                  className="btn glass"
                  onClick={() => {
                    setFavorite(data, !favorite).then(() => setFav(!favorite), notify);
                  }}
                >
                  {favorite ? "✓ In Libreria" : "+ Aggiungi a Libreria"}
                </button>
              </div>
            </div>
          </header>
          <p className="mt-6 max-w-3xl px-12 text-white/80">{data.overview}</p>

          {seasonNo !== null && (
            <section className="mt-8 px-12">
              <select className="glass" aria-label="Stagione" value={seasonNo} onChange={(e) => setSeasonNo(Number(e.target.value))}>
                {data.seasons.map((n) => (
                  <option key={n} value={n}>
                    Stagione {n}
                  </option>
                ))}
              </select>
              <ul className="mt-4 space-y-3">
                {episodes.map((e) => (
                  <li key={e.number}>
                    <button className="glass flex w-full cursor-pointer gap-4 rounded-2xl p-3 text-left" onClick={() => void play(data, e)}>
                      <div className="relative aspect-video w-48 flex-none overflow-hidden rounded-xl bg-white/5">
                        {e.still && <img src={image(e.still, "w780")} alt="" loading="lazy" className="size-full object-cover" />}
                        {ratio(e) > 0 && (
                          <span className="absolute bottom-0 left-0 h-1 bg-white" style={{ width: `${ratio(e) * 100}%` }} />
                        )}
                      </div>
                      <div>
                        <p className="font-semibold">
                          {e.number}. {e.title}
                        </p>
                        <p className="text-xs text-white/60">{e.runtime ? `${e.runtime} min` : ""}</p>
                        <p className="mt-1 line-clamp-3 text-sm text-white/75">{e.overview}</p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-8">
            <h2 className="px-12 text-lg font-semibold">Cast</h2>
            <div className="row">
              {data.cast.map((p) => (
                <button key={p.id} className="card w-32 text-center" onClick={() => openPerson(p.id)}>
                  <div className="aspect-[2/3] overflow-hidden rounded-2xl bg-white/5">
                    {p.photo && <img src={image(p.photo, "w342")} alt="" loading="lazy" className="size-full object-cover" />}
                  </div>
                  <p className="mt-2 text-sm font-medium">{p.name}</p>
                  <p className="text-xs text-white/55">{p.role}</p>
                </button>
              ))}
            </div>
            <ul className="flex flex-wrap gap-3 px-12">
              {data.crew.map((c) => (
                <li key={`${c.id}${c.role}`}>
                  <button className="glass cursor-pointer rounded-xl px-3 py-2 text-left" onClick={() => openPerson(c.id)}>
                    <span className="block text-xs text-white/55">{c.role}</span>
                    {c.name}
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <Carousel title="Titoli simili" items={data.similar} />
        </div>
      )}
    </div>
  );
}
