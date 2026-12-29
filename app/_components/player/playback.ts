import { useSyncExternalStore } from "react";

import type { DemoId } from "./demo-tracks";
import { readTags } from "./tags";

export type KeyName = "back" | "play" | "next" | "volumeDown" | "volumeUp";

export type Track = {
  id: string;
  title: string;
  artist: string;
  /** Demo tunes are made on first play; the visitor's own files already have a URL. */
  demo?: DemoId;
  url?: string;
};

export type Playback = {
  tracks: Track[];
  index: number;
  playing: boolean;
  /** 0–1 */
  volume: number;
  /** Bumped when the volume changes, so the screen can show it briefly. */
  volumeTouched: number;
  /** Last problem worth telling the visitor about. */
  error: string | null;
};

const DEMOS: Track[] = [
  { id: "demo-1", title: "Tin Roof Rain", artist: "Owl & Comet", demo: "tinRoofRain" },
  { id: "demo-2", title: "Last Bus Home", artist: "Owl & Comet", demo: "lastBusHome" },
  { id: "demo-3", title: "Harbour Lights", artist: "Owl & Comet", demo: "harbourLights" },
];

const INITIAL: Playback = {
  tracks: DEMOS,
  index: 0,
  playing: false,
  volume: 0.7,
  volumeTouched: 0,
  error: null,
};

/** One player for the whole page: the 3D keys and the HTML controls both drive it. */
class Player {
  private state = INITIAL;
  private listeners = new Set<() => void>();
  private audio: HTMLAudioElement | null = null;
  private loaded: string | null = null;
  /** Rises on every load, so a slow one can tell it has been overtaken. */
  private request = 0;
  private uploads = 0;

  get = () => this.state;
  getServer = () => INITIAL;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  get progress() {
    const { audio } = this;
    // While a new track is still being fetched, the audio element holds the old one.
    return audio && this.loaded === this.current().id && Number.isFinite(audio.duration) && audio.duration > 0
      ? audio.currentTime / audio.duration
      : 0;
  }

  press(key: KeyName) {
    const { index, playing, tracks, volume } = this.state;
    if (key === "play") {
      if (playing) this.pause();
      else void this.play(index);
    }
    if (key === "next") this.move((index + 1) % tracks.length);
    if (key === "back") {
      // Same habit as every player since the CD: back restarts first, then steps back.
      if (this.audio && this.loaded === this.current().id && this.audio.currentTime > 3) this.audio.currentTime = 0;
      else this.move((index - 1 + tracks.length) % tracks.length);
    }
    if (key === "volumeUp") this.setVolume(volume + 0.1);
    if (key === "volumeDown") this.setVolume(volume - 0.1);
  }

  async play(index: number) {
    const track = this.state.tracks[index];
    if (!track) return;
    const audio = this.element();
    const request = ++this.request;
    this.update({ index, playing: true, error: null });

    try {
      if (this.loaded !== track.id) {
        audio.pause();
        const url = track.url ?? (await this.makeDemo(track));
        if (request !== this.request) return;
        audio.src = url;
        this.loaded = track.id;
      }
      await audio.play();
      void this.makeRest();
    } catch (cause) {
      // Being interrupted by another press is normal, not a fault.
      if (request !== this.request || (cause as Error)?.name === "AbortError") return;
      this.update({
        playing: false,
        error:
          (cause as Error)?.name === "NotAllowedError"
            ? "Your browser blocked the sound. Press play once more."
            : `Your browser can't play “${track.title}”.`,
      });
    }
  }

  pause() {
    this.request++;
    this.audio?.pause();
    this.update({ playing: false });
  }

  /** Adds the visitor's files and plays the first. They are read here and sent nowhere. */
  async add(files: Iterable<File>) {
    const audio = [...files].filter(
      (file) => file.type.startsWith("audio/") || /\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i.test(file.name),
    );
    if (!audio.length) {
      this.update({ error: "That isn't a music file. Try an MP3." });
      return;
    }
    this.element();
    const added = await Promise.all(
      audio.map(async (file): Promise<Track> => {
        const tags = await readTags(file).catch(() => ({ title: undefined, artist: undefined }));
        return {
          id: `file-${++this.uploads}`,
          title: tags.title ?? file.name.replace(/\.[^.]+$/, "").replace(/_/g, " "),
          artist: tags.artist ?? "Your music",
          url: URL.createObjectURL(file),
        };
      }),
    );
    // The visitor's music goes first; the demos step back.
    const own = this.state.tracks.filter((track) => !track.demo);
    this.update({ tracks: [...own, ...added, ...DEMOS] });
    await this.play(own.length);
  }

  /** Makes the first demo ahead of time, so the first press sounds at once. */
  warmUp() {
    const first = this.state.tracks[0];
    if (first.demo && !first.url) void this.makeDemo(first).catch(() => {});
  }

  /** A tune takes a few seconds to make, so once somebody is listening the others get made too. */
  private async makeRest() {
    for (const track of DEMOS) await this.makeDemo(track).catch(() => {});
  }

  private demos = new Map<string, Promise<string>>();

  private makeDemo(track: Track): Promise<string> {
    let url = this.demos.get(track.id);
    if (!url) {
      url = import("./demo-tracks")
        .then(({ renderDemo }) => renderDemo(track.demo!))
        .then((blob) => URL.createObjectURL(blob));
      url.catch(() => this.demos.delete(track.id));
      this.demos.set(track.id, url);
    }
    return url;
  }

  private move(index: number) {
    if (this.state.playing) void this.play(index);
    else {
      this.request++;
      this.loaded = null;
      if (this.audio?.src) {
        this.audio.removeAttribute("src");
        // Only load() makes the element let go of the old track.
        this.audio.load();
      }
      this.update({ index, error: null });
    }
  }

  private setVolume(value: number) {
    const volume = Math.round(Math.min(1, Math.max(0, value)) * 10) / 10;
    if (this.audio) this.audio.volume = volume;
    this.update({ volume, volumeTouched: this.state.volumeTouched + 1 });
  }

  private element() {
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.volume = this.state.volume;
      this.audio.addEventListener("ended", () => this.press("next"));
      // Headphones unplugged, or paused from the keyboard's media keys.
      this.audio.addEventListener("pause", () => {
        const { audio } = this;
        if (this.state.playing && audio?.paused && !audio.ended && this.loaded === this.current().id) {
          this.update({ playing: false });
        }
      });
      // And started again the same way.
      this.audio.addEventListener("play", () => {
        if (!this.state.playing && !this.audio?.paused && this.loaded === this.current().id) {
          this.update({ playing: true, error: null });
        }
      });
    }
    return this.audio;
  }

  private current() {
    return this.state.tracks[this.state.index];
  }

  private update(change: Partial<Playback>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }
}

export const player = new Player();

/** iPhones and iPads keep the volume to their own buttons: a page's change is quietly undone. */
export function volumeIsLocked(): Promise<boolean> {
  const probe = new Audio();
  probe.volume = 0.5;
  // The undoing happens a moment later, so asking straight away gets the wrong answer.
  return new Promise((resolve) => window.setTimeout(() => resolve(probe.volume !== 0.5), 100));
}

export function usePlayback() {
  return useSyncExternalStore(player.subscribe, player.get, player.getServer);
}
