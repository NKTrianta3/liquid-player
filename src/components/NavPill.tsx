import { useUi, type View } from "../store/ui";

const ITEMS: { view: View; label: string; path: string }[] = [
  { view: "home", label: "Home", path: "M3 11 12 4l9 7M6 10v10h12V10" },
  { view: "search", label: "Cerca", path: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l5 5" },
  { view: "library", label: "Libreria", path: "M6 4h12v16l-6-4-6 4Z" },
  { view: "settings", label: "Impostazioni", path: "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4" },
];

export function NavPill() {
  const { view, go } = useUi();
  return (
    <nav className="glass fixed top-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full p-1.5">
      <svg viewBox="0 0 24 24" className="mx-2 size-4 opacity-70" aria-hidden>
        <path d="M7 4 20 12 7 20Z" fill="currentColor" />
      </svg>
      {ITEMS.map((i) => (
        <button
          key={i.view}
          aria-label={i.label}
          aria-current={view === i.view}
          title={i.label}
          onClick={() => go(i.view)}
          className={`cursor-pointer rounded-full p-2.5 transition ${view === i.view ? "bg-white/20" : "hover:bg-white/10"}`}
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d={i.path} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      ))}
    </nav>
  );
}
