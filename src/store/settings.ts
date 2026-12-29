import { create } from "zustand";
import { loadSetting, saveSetting } from "../lib/db";
import type { Resolution } from "../types";

export interface Settings {
  tmdbKey: string;
  openSubtitlesKey: string;
  subdlKey: string;
  addons: string[];
  /** ISO 639-1 */
  audioLang: string;
  subLang: string;
  subtitlesOn: boolean;
  resolution: Resolution;
  subFontSize: number;
  subPosition: number;
  subBox: boolean;
}

const defaults: Settings = {
  tmdbKey: "",
  openSubtitlesKey: "",
  subdlKey: "",
  addons: [],
  audioLang: "it",
  subLang: "it",
  subtitlesOn: false,
  resolution: "1080p",
  subFontSize: 44,
  subPosition: 95,
  subBox: true,
};

interface Store extends Settings {
  ready: boolean;
  load: () => Promise<void>;
  update: (patch: Partial<Settings>) => Promise<void>;
}

export const useSettings = create<Store>((set, get) => ({
  ...defaults,
  ready: false,
  load: async () => {
    try {
      const raw = await loadSetting("app");
      set({ ...(raw ? (JSON.parse(raw) as Partial<Settings>) : {}), ready: true });
    } catch (e) {
      console.error("settings unavailable", e);
      set({ ready: true });
    }
  },
  update: async (patch) => {
    set(patch);
    const { ready: _r, load: _l, update: _u, ...data } = get();
    await saveSetting("app", JSON.stringify(data));
  },
}));
