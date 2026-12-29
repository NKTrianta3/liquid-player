import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect } from "react";
import { ipc } from "../lib/ipc";
import { close } from "../lib/playback";
import { usePlayer } from "../store/player";
import { useUi } from "../store/ui";

export async function toggleFullscreen() {
  const win = getCurrentWindow();
  await win.setFullscreen(!(await win.isFullscreen()));
}

/** Spatial focus movement, so the UI works with a remote-style D-pad. */
function moveFocus(key: string) {
  const layer = [...document.querySelectorAll<HTMLElement>("[data-layer]")].pop() ?? document.body;
  const items = [...layer.querySelectorAll<HTMLElement>("button, input, select, [tabindex='0']")];
  const current = document.activeElement as HTMLElement | null;
  if (!current || !items.includes(current)) return items[0]?.focus();
  const a = current.getBoundingClientRect();
  const horizontal = key === "ArrowLeft" || key === "ArrowRight";
  const sign = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
  let best: { el: HTMLElement; score: number } | null = null;
  for (const el of items) {
    const b = el.getBoundingClientRect();
    const dx = b.x + b.width / 2 - (a.x + a.width / 2);
    const dy = b.y + b.height / 2 - (a.y + a.height / 2);
    const main = (horizontal ? dx : dy) * sign;
    if (el === current || main <= 4) continue;
    const score = main + Math.abs(horizontal ? dy : dx) * 3;
    if (!best || score < best.score) best = { el, score };
  }
  best?.el.focus();
  best?.el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
}

export function useKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target instanceof HTMLInputElement && e.target.type !== "range") || e.target instanceof HTMLSelectElement;
      const { session, snapshot } = usePlayer.getState();
      if (e.key === "Escape") {
        if (typing) (e.target as HTMLElement).blur();
        else if (session) void close();
        else useUi.getState().back();
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() === "f") return void toggleFullscreen();

      if (!session) {
        if (e.key.startsWith("Arrow")) {
          e.preventDefault();
          moveFocus(e.key);
        }
        return;
      }
      const actions: Record<string, () => Promise<void>> = {
        " ": () => ipc.set("pause", snapshot.paused ? "no" : "yes"),
        ArrowRight: () => ipc.seek(10),
        ArrowLeft: () => ipc.seek(-10),
        ArrowUp: () => ipc.set("volume", Math.min(100, snapshot.volume + 5)),
        ArrowDown: () => ipc.set("volume", Math.max(0, snapshot.volume - 5)),
        g: () => ipc.set("sub-delay", (snapshot.subDelay - 0.1).toFixed(1)),
        h: () => ipc.set("sub-delay", (snapshot.subDelay + 0.1).toFixed(1)),
      };
      const action = actions[e.key] ?? actions[e.key.toLowerCase()];
      if (action) {
        e.preventDefault();
        action().catch(useUi.getState().notify);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
