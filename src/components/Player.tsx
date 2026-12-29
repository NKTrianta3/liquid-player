import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toggleFullscreen } from "../hooks/useKeyboard";
import { ipc } from "../lib/ipc";
import { applySubtitleStyle, close, nextEpisode, persist, refreshTracks, switchResolution } from "../lib/playback";
import { usePlayer } from "../store/player";
import { useSettings } from "../store/settings";
import { useUi } from "../store/ui";
import { RESOLUTIONS, type PlayerSnapshot, type Track } from "../types";

type Menu = "quality" | "audio" | "subs" | null;

const clock = (s: number) => {
  const t = Math.floor(s);
  const mm = String(Math.floor(t / 60) % 60).padStart(2, "0");
  return `${t >= 3600 ? `${Math.floor(t / 3600)}:` : ""}${mm}:${String(t % 60).padStart(2, "0")}`;
};

const LANGS: Record<string, string> = { ita: "Italiano", it: "Italiano", eng: "Inglese", en: "Inglese", jpn: "Giapponese" };
const label = (t: Track) => {
  const name = (t.lang && (LANGS[t.lang] ?? t.lang.toUpperCase())) || t.title || `Traccia ${t.id}`;
  const layout = t.channels === 6 ? "5.1" : t.channels === 8 ? "7.1" : t.channels === 2 ? "2.0" : "";
  const info = t.kind === "audio" ? [t.codec?.toUpperCase(), layout].filter(Boolean).join(" ") : t.external ? "esterno" : "";
  return info ? `${name} (${info})` : name;
};

function Option({ active, onClick, children }: { active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button className={`block w-full cursor-pointer rounded-xl px-3 py-2 text-left ${active ? "bg-white/20" : "hover:bg-white/10"}`} onClick={onClick}>
      {children}
    </button>
  );
}

const run = (p: Promise<unknown>) => void p.catch(useUi.getState().notify);

export function Player() {
  const { session, snapshot, tracks, frozen, loading } = usePlayer();
  const settings = useSettings();
  const [menu, setMenu] = useState<Menu>(null);
  const [visible, setVisible] = useState(true);
  const hideTimer = useRef(0);

  const wake = () => {
    setVisible(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setVisible(false), 3000);
  };

  useEffect(() => {
    wake();
    window.addEventListener("keydown", wake);
    const state = listen<PlayerSnapshot>("player://state", (e) => usePlayer.setState({ snapshot: e.payload }));
    const drop = getCurrentWebview().onDragDropEvent((e) => {
      if (e.payload.type !== "drop") return;
      const file = e.payload.paths.find((p) => /\.(srt|vtt|ass|ssa)$/i.test(p));
      if (file) run(ipc.addSubtitle(file, useSettings.getState().subLang).then(refreshTracks));
    });
    const autosave = window.setInterval(() => run(persist()), 5000);
    return () => {
      window.removeEventListener("keydown", wake);
      window.clearTimeout(hideTimer.current);
      window.clearInterval(autosave);
      void state.then((off) => off());
      void drop.then((off) => off());
    };
  }, []);

  if (!session) return null;
  const { position, duration, paused, buffering, ended, subDelay, volume } = snapshot;
  const remaining = duration - position;
  const showNext = !!session.episode && duration > 0 && (remaining <= 60 || ended);
  const shown = visible || paused || menu !== null;

  const select = (name: "aid" | "sid", id: number | "no") => run(ipc.set(name, id).then(refreshTracks));
  const setDelay = (value: number) => run(ipc.set("sub-delay", value.toFixed(1)));
  const style = (patch: Parameters<typeof settings.update>[0]) => run(settings.update(patch).then(applySubtitleStyle));
  const loadLocal = async () => {
    const file = await open({ filters: [{ name: "Sottotitoli", extensions: ["srt", "vtt", "ass", "ssa"] }] });
    if (typeof file === "string") await ipc.addSubtitle(file, settings.subLang).then(refreshTracks);
  };

  const audio = tracks.filter((t) => t.kind === "audio");
  const subs = tracks.filter((t) => t.kind === "sub");

  return (
    <div data-layer className={`fixed inset-0 z-[60] ${shown ? "" : "cursor-none"}`} onMouseMove={wake}>
      <div className="absolute inset-0" onClick={() => run(ipc.set("pause", paused ? "no" : "yes"))} onDoubleClick={() => run(toggleFullscreen())} />
      {frozen && <img src={frozen} alt="" className="pointer-events-none absolute inset-0 size-full bg-black object-contain" />}
      {(loading || buffering) && (
        <div className="glass pointer-events-none absolute top-1/2 left-1/2 size-16 -translate-x-1/2 -translate-y-1/2 rounded-full p-4">
          <div className="size-full animate-spin rounded-full border-2 border-white/30 border-t-white" />
        </div>
      )}
      {showNext && (
        <button className="btn glass absolute right-8 bottom-36" onClick={() => run(nextEpisode())}>
          Prossimo episodio ▸
        </button>
      )}

      <div className={`transition-opacity duration-300 ${shown ? "opacity-100" : "pointer-events-none opacity-0"}`}>
        <div className="absolute top-4 left-4 flex items-center gap-3">
          <button className="glass cursor-pointer rounded-full px-4 py-2" aria-label="Indietro" onClick={() => run(close())}>
            ←
          </button>
          <span className="font-medium drop-shadow">
            {session.media.title}
            {session.episode && ` · S${session.episode.season} E${session.episode.number}`}
          </span>
        </div>

        {menu && (
          <div className="glass absolute right-6 bottom-32 max-h-[60vh] w-72 overflow-y-auto rounded-2xl bg-black/60! p-2 text-sm">
            {menu === "quality" &&
              RESOLUTIONS.filter((r) => session.streams.some((s) => s.resolution === r)).map((r) => (
                <Option key={r} active={session.current.resolution === r} onClick={() => { setMenu(null); void switchResolution(r); }}>
                  {r}
                </Option>
              ))}
            {menu === "audio" &&
              audio.map((t) => (
                <Option key={t.id} active={t.selected} onClick={() => select("aid", t.id)}>
                  {label(t)}
                </Option>
              ))}
            {menu === "subs" && (
              <>
                <Option active={!subs.some((t) => t.selected)} onClick={() => select("sid", "no")}>
                  Disattivati
                </Option>
                {subs.map((t) => (
                  <Option key={t.id} active={t.selected} onClick={() => select("sid", t.id)}>
                    {label(t)}
                  </Option>
                ))}
                <Option onClick={() => run(loadLocal())}>Carica file…</Option>
                <p className="mt-2 px-3 text-white/60">Sincronia: {subDelay.toFixed(1)} s</p>
                <div className="flex justify-between">
                  {[-0.5, -0.1, 0, 0.1, 0.5].map((d) => (
                    <button key={d} className="cursor-pointer rounded-lg px-2 py-1 hover:bg-white/15" onClick={() => setDelay(d === 0 ? 0 : subDelay + d)}>
                      {d === 0 ? "Reset" : `${d > 0 ? "+" : ""}${d}`}
                    </button>
                  ))}
                </div>
                <label className="mt-2 block px-3">
                  Dimensione
                  <input type="range" min={24} max={72} value={settings.subFontSize} onChange={(e) => style({ subFontSize: Number(e.target.value) })} />
                </label>
                <label className="block px-3">
                  Posizione
                  <input type="range" min={50} max={100} value={settings.subPosition} onChange={(e) => style({ subPosition: Number(e.target.value) })} />
                </label>
                <Option active={settings.subBox} onClick={() => style({ subBox: !settings.subBox })}>
                  Sfondo traslucido
                </Option>
              </>
            )}
          </div>
        )}

        <div className="glass absolute inset-x-6 bottom-6 rounded-3xl bg-black/40! px-5 py-3">
          <input
            type="range"
            aria-label="Posizione"
            className="w-full accent-white"
            min={0}
            max={duration || 1}
            step={1}
            value={position}
            onChange={(e) => run(ipc.seek(Number(e.target.value), true))}
          />
          <div className="flex items-center gap-3 text-sm">
            <button className="cursor-pointer text-xl" aria-label="Play o pausa" onClick={() => run(ipc.set("pause", paused ? "no" : "yes"))}>
              {paused ? "▶" : "❚❚"}
            </button>
            <span>
              {clock(position)} / {clock(duration)}
            </span>
            <input type="range" aria-label="Volume" className="w-28 accent-white" min={0} max={100} value={volume} onChange={(e) => run(ipc.set("volume", e.target.value))} />
            <span className="flex-1" />
            {(["quality", "audio", "subs"] as const).map((m) => (
              <button
                key={m}
                className="cursor-pointer rounded-full px-3 py-1 hover:bg-white/15"
                onClick={() => {
                  setMenu(menu === m ? null : m);
                  run(refreshTracks());
                }}
              >
                {m === "quality" ? session.current.resolution : m === "audio" ? "Audio" : "Sottotitoli"}
              </button>
            ))}
            <button className="cursor-pointer px-2 text-lg" aria-label="Schermo intero" onClick={() => run(toggleFullscreen())}>
              ⛶
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
