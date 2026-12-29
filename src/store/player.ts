import { create } from "zustand";
import type { Details, Episode, PlayerSnapshot, Stream, Track } from "../types";

export interface Session {
  media: Details;
  episode: Episode | null;
  /** Every stream found, best first; the switcher filters by resolution. */
  streams: Stream[];
  current: Stream;
}

interface Player {
  session: Session | null;
  snapshot: PlayerSnapshot;
  tracks: Track[];
  /** Data URL of the last frame while switching source. */
  frozen: string | null;
  loading: boolean;
}

export const emptySnapshot: PlayerSnapshot = {
  position: 0,
  duration: 0,
  paused: false,
  buffering: false,
  ended: false,
  volume: 100,
  subDelay: 0,
};

export const usePlayer = create<Player>(() => ({
  session: null,
  snapshot: emptySnapshot,
  tracks: [],
  frozen: null,
  loading: false,
}));
