import { useSettings } from "../store/settings";
import { emptySnapshot, usePlayer, type Session } from "../store/player";
import { useUi } from "../store/ui";
import type { Details, Episode, Resolution, Stream, Track } from "../types";
import { progressFor, saveProgress } from "./db";
import { ipc } from "./ipc";
import { season } from "./media";

const ISO3: Record<string, string[]> = {
  it: ["it", "ita"],
  en: ["en", "eng"],
  ja: ["ja", "jpn"],
  es: ["es", "spa"],
  fr: ["fr", "fre", "fra"],
  de: ["de", "ger", "deu"],
};
const TAG: Record<string, string> = { it: "ITA", en: "ENG", ja: "JAP" };
export const sameLang = (lang: string | null, wanted: string) =>
  !!lang && (ISO3[wanted] ?? [wanted]).includes(lang.toLowerCase());

let busy = false;

export async function findStreams(media: Details, episode: Episode | null) {
  const s = useSettings.getState();
  if (!s.addons.length) throw new Error("Aggiungi almeno un addon nelle Impostazioni");
  if (!media.imdbId) throw new Error("Questo titolo non ha un identificativo IMDb");
  const id = episode ? `${media.imdbId}:${episode.season}:${episode.number}` : media.imdbId;
  return ipc.findStreams(s.addons, media.type, id, TAG[s.audioLang] ?? "MULTI", s.resolution);
}

/** Embedded first; only if missing, search online by file hash, then by release. */
async function applySubtitles(session: Session, wantSubs: boolean) {
  const s = useSettings.getState();
  const tracks = await ipc.tracks();
  const audio = tracks.find((t) => t.kind === "audio" && sameLang(t.lang, s.audioLang));
  if (audio) await ipc.set("aid", audio.id);

  if (!wantSubs) {
    await ipc.set("sid", "no");
    return;
  }
  const embedded = tracks.filter((t) => t.kind === "sub" && !t.external && sameLang(t.lang, s.subLang));
  // Prefer a full track over a "forced" one.
  const best = embedded.find((t) => !/forced|forzat/i.test(t.title ?? "")) ?? embedded[0];
  if (best) {
    await ipc.set("sid", best.id);
    return;
  }
  const { media, episode, current } = session;
  if (!media.imdbId) return;
  const found = await ipc.subtitle(
    {
      videoUrl: current.url,
      videoHash: current.videoHash,
      imdbId: media.imdbId,
      language: s.subLang,
      season: episode?.season ?? null,
      episode: episode?.number ?? null,
      year: media.year,
      releaseType: current.releaseType,
      fps: null,
    },
    s.openSubtitlesKey,
    s.subdlKey,
  );
  if (usePlayer.getState().session?.current.url !== current.url) return;
  if (!found) {
    useUi.getState().notify("Nessun sottotitolo compatibile trovato");
    return;
  }
  await ipc.addSubtitle(found.path, s.subLang);
  if (found.matched === "release") useUi.getState().notify("Sottotitoli non verificati: regola con G / H");
}

export async function refreshTracks() {
  usePlayer.setState({ tracks: await ipc.tracks() });
}

export async function applySubtitleStyle() {
  const s = useSettings.getState();
  await ipc.set("sub-font-size", s.subFontSize);
  await ipc.set("sub-pos", s.subPosition);
  await ipc.set("sub-border-style", s.subBox ? "background-box" : "outline-and-shadow").catch(() => undefined);
  await ipc.set("sub-back-color", s.subBox ? "#80000000" : "#00000000");
}

/** Loads the first stream that starts among `candidates`, then restores tracks. */
async function start(base: Omit<Session, "current">, candidates: Stream[], from: number, wantSubs: boolean) {
  const s = useSettings.getState();
  const index = await ipc.load(candidates, from, (ISO3[s.audioLang] ?? [s.audioLang]).join(","), s.subLang);
  const current = candidates[index];
  if (!current) throw new Error("sorgente non valida");
  const session: Session = { ...base, current };
  usePlayer.setState({ session, frozen: null, loading: false });
  // Subtitle problems must never stop playback.
  try {
    await applySubtitleStyle();
    await applySubtitles(session, wantSubs);
    await refreshTracks();
  } catch (e) {
    useUi.getState().notify(e);
  }
}

export async function play(media: Details, episode: Episode | null = null) {
  if (busy) return;
  busy = true;
  usePlayer.setState({ loading: true });
  try {
    const history = await progressFor(media);
    let target = episode;
    if (media.type === "tv" && !target) {
      const last = history[0];
      const episodes = await season(media.id, last?.season ?? media.seasons[0] ?? 1);
      target = episodes.find((e) => e.number === last?.episode) ?? episodes[0] ?? null;
      if (!target) throw new Error("Nessun episodio disponibile");
    }
    const saved = history.find((p) => p.season === (target?.season ?? 0) && p.episode === (target?.number ?? 0));
    const from = saved && saved.position < saved.duration * 0.95 ? saved.position : 0;

    const result = await findStreams(media, target);
    if (!result.streams.length) {
      throw new Error(
        result.unplayable
          ? "Solo sorgenti torrent senza link diretto: configura un servizio Debrid nell'addon"
          : "Nessuna sorgente trovata",
      );
    }
    usePlayer.setState({ snapshot: emptySnapshot, tracks: [], frozen: null });
    await start(
      { media, episode: target, streams: result.streams },
      result.streams.slice(0, 8),
      from,
      useSettings.getState().subtitlesOn,
    );
  } catch (e) {
    useUi.getState().notify(e instanceof Error ? e.message : e);
    usePlayer.setState({ loading: false });
  } finally {
    busy = false;
  }
}

export async function switchResolution(resolution: Resolution) {
  const { session, snapshot, tracks } = usePlayer.getState();
  if (!session || busy) return;
  const candidates = session.streams.filter((s) => s.resolution === resolution);
  if (!candidates.length) return;
  busy = true;
  const position = snapshot.position;
  const audio = tracks.find((t) => t.kind === "audio" && t.selected);
  const sub = tracks.find((t) => t.kind === "sub" && t.selected);
  const frozen = await ipc.snapshot().catch(() => null);
  usePlayer.setState({ frozen, loading: true });
  // Keep the languages chosen in this session.
  const settings = useSettings.getState();
  const patch = {
    resolution,
    subtitlesOn: !!sub,
    audioLang: shortLang(audio) ?? settings.audioLang,
    subLang: shortLang(sub) ?? settings.subLang,
  };
  try {
    await settings.update(patch);
    await start(session, candidates, position, !!sub);
  } catch (e) {
    // The player was closed meanwhile: do not reopen anything.
    if (!usePlayer.getState().session || e === "annullato") return;
    useUi.getState().notify(e);
    // Go back to the source that was working.
    await start(session, [session.current], position, !!sub).catch((err) => useUi.getState().notify(err));
  } finally {
    usePlayer.setState({ frozen: null, loading: false });
    busy = false;
  }
}

function shortLang(track: Track | undefined): string | undefined {
  return Object.keys(ISO3).find((k) => sameLang(track?.lang ?? null, k));
}

export async function persist() {
  const { session, snapshot, loading } = usePlayer.getState();
  // While loading, the snapshot may already belong to the next file.
  if (loading || !session || snapshot.duration <= 0 || snapshot.position < 5) return;
  const { media, episode } = session;
  await saveProgress({
    media_type: media.type,
    tmdb_id: media.id,
    season: episode?.season ?? 0,
    episode: episode?.number ?? 0,
    position: snapshot.position,
    duration: snapshot.duration,
    title: media.title,
    poster: media.poster,
    backdrop: media.backdrop,
  });
}

export async function close() {
  await persist().catch((e) => console.warn(e));
  await ipc.stop().catch((e) => console.warn(e));
  usePlayer.setState({ session: null, frozen: null, loading: false, tracks: [], snapshot: emptySnapshot });
}

export async function nextEpisode() {
  const { session } = usePlayer.getState();
  if (!session?.episode) return;
  const { media, episode } = session;
  let list = await season(media.id, episode.season);
  let next = list.find((e) => e.number === episode.number + 1);
  if (!next && media.seasons.includes(episode.season + 1)) {
    list = await season(media.id, episode.season + 1);
    next = list[0];
  }
  if (!next) return close();
  await persist();
  await play(media, next);
}
