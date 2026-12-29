import { useSyncExternalStore } from "react";

export type Finish = {
  id: string;
  name: string;
  /** Body, outer keys, middle key, and the flat ground it is shown on. */
  body: string;
  keys: string;
  play: string;
  ground: string;
  /** The symbols on the outer keys and on the middle key. */
  mark: string;
  playMark: string;
};

export const FINISHES: Finish[] = [
  { id: "breadboard", name: "Breadboard", body: "#f1f3f2", keys: "#fbfcfb", play: "#e2462c", ground: "#dfe3e6", mark: "#7c838b", playMark: "#ffffff" },
  { id: "pico", name: "Pico", body: "#1f8f5c", keys: "#27a56c", play: "#f4f6f4", ground: "#bfe3cf", mark: "#d9f3e5", playMark: "#1f8f5c" },
  { id: "decoder", name: "Decoder", body: "#2b62ab", keys: "#3673c2", play: "#f2f5f8", ground: "#c3d8f0", mark: "#d6e6fa", playMark: "#2b62ab" },
  { id: "card", name: "Card", body: "#dc4229", keys: "#ec553b", play: "#fbf3f1", ground: "#f6c9c0", mark: "#ffe3dd", playMark: "#dc4229" },
  { id: "switch", name: "Switch", body: "#26292d", keys: "#33373c", play: "#e2462c", ground: "#c9ced4", mark: "#a9b0b8", playMark: "#ffffff" },
];

let chosen = FINISHES[0];
const listeners = new Set<() => void>();

export const finish = {
  get: () => chosen,
  choose(next: Finish) {
    chosen = next;
    listeners.forEach((listener) => listener());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export const useFinish = () => useSyncExternalStore(finish.subscribe, finish.get, () => FINISHES[0]);
