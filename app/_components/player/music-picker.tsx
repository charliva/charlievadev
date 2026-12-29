"use client";

import { Pause, Play, SkipBack, SkipForward, Volume1, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { type KeyName, player, usePlayback, volumeIsLocked } from "./playback";
import styles from "./player.module.css";

export function MusicPicker() {
  const input = useRef<HTMLInputElement>(null);
  const { tracks, index, playing, volume, error } = usePlayback();
  const [volumeLocked, setVolumeLocked] = useState(false);

  useEffect(() => {
    void volumeIsLocked().then(setVolumeLocked);
  }, []);

  const controls: { key: KeyName; label: string; icon: React.ReactNode }[] = [
    { key: "back", label: "Previous track", icon: <SkipBack /> },
    { key: "play", label: playing ? "Pause" : "Play", icon: playing ? <Pause /> : <Play /> },
    { key: "next", label: "Next track", icon: <SkipForward /> },
    // iPhones and iPads leave the volume to the buttons on their side.
    ...(volumeLocked
      ? []
      : [
          { key: "volumeDown" as const, label: "Volume down", icon: <Volume1 /> },
          { key: "volumeUp" as const, label: "Volume up", icon: <Volume2 /> },
        ]),
  ];

  return (
    <div className={styles.music}>
      <button type="button" className={styles.button} onClick={() => input.current?.click()}>
        Choose your music
      </button>
      <input
        ref={input}
        type="file"
        accept="audio/*,.mp3"
        multiple
        hidden
        onChange={(event) => {
          if (event.target.files?.length) void player.add(event.target.files);
          event.target.value = "";
        }}
      />

      <p className={styles.problem} role="status">
        {error}
      </p>

      <ul className={styles.tracks} aria-label="Tracks">
        {tracks.map((track, i) => {
          const current = i === index;
          return (
            <li key={track.id}>
              <button
                type="button"
                className={cn(styles.track, current && styles.trackCurrent)}
                aria-pressed={current && playing}
                aria-current={current ? "true" : undefined}
                onClick={() => (current && playing ? player.pause() : void player.play(i))}
              >
                <span className={styles.trackTitle}>{track.title}</span>
                <span className={styles.trackArtist}>{track.artist}</span>
                {current && playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>

      <div className={styles.transport} role="group" aria-label="Player controls">
        {controls.map(({ key, label, icon }) => (
          <button key={key} type="button" aria-label={label} onClick={() => player.press(key)}>
            {icon}
          </button>
        ))}
        <span className="sr-only" role="status">{`${tracks[index].title}, ${tracks[index].artist}`}</span>
        <span className="sr-only" role="status">{`Volume ${Math.round(volume * 100)}%`}</span>
      </div>
    </div>
  );
}

/** Lets a music file be dropped anywhere on the page. */
export function DropAnywhere() {
  const [over, setOver] = useState(false);

  useEffect(() => {
    // Moving between child elements fires leave and enter in pairs, so count them.
    let depth = 0;
    const hasFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes("Files");
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth++;
      setOver(true);
    };
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setOver(false);
    };
    const move = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      depth = 0;
      setOver(false);
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      void player.add(event.dataTransfer.files);
      document.getElementById("music")?.scrollIntoView();
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", move);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", move);
      window.removeEventListener("drop", drop);
    };
  }, []);

  return (
    <div className={cn(styles.drop, over && styles.dropOver)} aria-hidden="true">
      Let go to play it
    </div>
  );
}
