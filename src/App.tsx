import { useEffect } from "react";
import { DetailSheet } from "./components/DetailSheet";
import { NavPill } from "./components/NavPill";
import { PersonView } from "./components/PersonView";
import { Player } from "./components/Player";
import { useKeyboard } from "./hooks/useKeyboard";
import { usePlayer } from "./store/player";
import { useSettings } from "./store/settings";
import { useUi } from "./store/ui";
import { Home } from "./views/Home";
import { Library } from "./views/Library";
import { Search } from "./views/Search";
import { Settings } from "./views/Settings";

const VIEWS = { home: Home, search: Search, library: Library, settings: Settings };

export function App() {
  const { view, detail, personId, notice } = useUi();
  const { ready, load } = useSettings();
  const playing = usePlayer((s) => !!s.session);
  const loading = usePlayer((s) => s.loading);
  const View = VIEWS[view];
  useKeyboard();

  useEffect(() => void load(), [load]);
  useEffect(() => void document.documentElement.classList.toggle("playing", playing), [playing]);

  if (!ready) return null;
  return (
    <>
      {/* Hidden, not unmounted, so scroll position and data survive playback. */}
      <div className={playing ? "hidden" : ""}>
        <NavPill />
        <main>
          <View />
        </main>
        {detail && <DetailSheet key={`${detail.type}${detail.id}`} target={detail} />}
        {personId !== null && <PersonView key={personId} id={personId} />}
      </div>
      {playing && <Player />}
      {loading && !playing && (
        <div className="glass fixed bottom-8 left-1/2 z-[70] -translate-x-1/2 rounded-full px-5 py-2 text-sm">Cerco la sorgente migliore…</div>
      )}
      {notice && (
        <div role="status" className="glass fixed right-6 top-20 z-[70] max-w-sm rounded-2xl bg-black/60! px-4 py-3 text-sm">
          {notice}
        </div>
      )}
    </>
  );
}
