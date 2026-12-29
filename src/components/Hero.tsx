import { useEffect, useState } from "react";
import { details, image } from "../lib/media";
import { findStreams, play } from "../lib/playback";
import { useSettings } from "../store/settings";
import { useUi } from "../store/ui";
import type { Details, Media } from "../types";

export function Hero({ media }: { media: Media }) {
  const open = useUi((s) => s.open);
  const addons = useSettings((s) => s.addons);
  const [full, setFull] = useState<Details | null>(null);
  const [badge, setBadge] = useState("");

  useEffect(() => {
    let alive = true;
    setFull(null);
    setBadge("");
    details(media)
      .then(async (d) => {
        if (!alive) return;
        setFull(d);
        if (d.type !== "movie" || !addons.length) return;
        const { streams } = await findStreams(d, null);
        const quality = ["4K", "1080p", "720p", "480p"].find((r) => streams.some((s) => s.resolution === r));
        const hdr = streams.some((s) => s.resolution === quality && s.hdr.length) ? " HDR" : "";
        if (alive && quality) setBadge(quality + hdr);
      })
      // The badge is decorative: a failure just hides it.
      .catch((e) => console.warn(e));
    return () => {
      alive = false;
    };
  }, [media, addons]);

  const length = full?.type === "tv" ? `${full.seasons.length} stagioni` : full?.runtime ? `${full.runtime} min` : null;
  return (
    <header className="relative h-[78vh] min-h-120">
      <img
        src={image(media.backdrop, "original")}
        alt=""
        className="absolute inset-0 size-full object-cover [mask-image:linear-gradient(to_bottom,black_55%,transparent)]"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-[#07070a]/90 via-[#07070a]/40 to-transparent" />
      <div className="absolute bottom-16 left-12 max-w-xl">
        <h1 className="text-5xl font-bold tracking-tight">{media.title}</h1>
        <p className="mt-3 flex items-center gap-3 text-sm text-white/70">
          {[media.year, length, media.rating && `★ ${media.rating.toFixed(1)}`].filter(Boolean).join("  ·  ")}
          {badge && <span className="glass rounded-md px-2 py-0.5 text-xs">{badge}</span>}
        </p>
        <p className="mt-3 line-clamp-3 text-white/80">{media.overview}</p>
        <div className="mt-6 flex gap-3">
          <button className="btn btn-primary" disabled={!full} onClick={() => full && void play(full)}>
            ▶ Riproduci
          </button>
          <button className="btn glass" onClick={() => open(media)}>
            Dettagli
          </button>
        </div>
      </div>
    </header>
  );
}
