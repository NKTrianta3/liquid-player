import { create } from "zustand";
import type { MediaRef } from "../types";

export type View = "home" | "search" | "library" | "settings";

interface Ui {
  view: View;
  detail: MediaRef | null;
  personId: number | null;
  notice: string | null;
  go: (view: View) => void;
  open: (ref: MediaRef) => void;
  openPerson: (id: number | null) => void;
  /** Closes the topmost layer. */
  back: () => void;
  notify: (message: unknown) => void;
}

let timer: number | undefined;

export const useUi = create<Ui>((set, get) => ({
  view: "home",
  detail: null,
  personId: null,
  notice: null,
  go: (view) => set({ view, detail: null, personId: null }),
  open: ({ type, id }) => set({ detail: { type, id }, personId: null }),
  openPerson: (personId) => set({ personId }),
  back: () => (get().personId !== null ? set({ personId: null }) : set({ detail: null })),
  notify: (message) => {
    window.clearTimeout(timer);
    set({ notice: String(message) });
    timer = window.setTimeout(() => set({ notice: null }), 6000);
  },
}));
