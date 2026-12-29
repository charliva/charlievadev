"use client";

import { useEffect, useRef, useState } from "react";

import { LABELS } from "@/app/_content/player";
import { cn } from "@/lib/utils";

import { finish } from "./finishes";
import { player } from "./playback";
import styles from "./player.module.css";
import type { Stage } from "./stage";

// Asked for as soon as this file runs. Waiting for the page to come alive first costs a phone seconds.
const stageCode = typeof window === "undefined" ? null : import("./stage");
stageCode?.catch(() => {});

/**
 * The 3D player. One canvas is fixed to the window for the whole page, and it moves the
 * device to suit whichever section is on screen.
 */
export function Device() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let stage: Stage | undefined;
    let cancelled = false;
    let unsubscribe = () => {};
    let warmUp = 0;

    stageCode
      ?.then(({ Stage }) => {
        const root = canvas.current?.closest<HTMLElement>("[data-player-page]");
        if (cancelled || !canvas.current || !labels.current || !root) return;
        stage = new Stage({
          canvas: canvas.current,
          root,
          labels: labels.current,
          onReady: () => {
            setReady(true);
            root.dataset.ready = "true";
            warmUp = window.setTimeout(() => player.warmUp(), 1200);
          },
        });
        stage.setFinish(finish.get(), true);
        unsubscribe = finish.subscribe(() => stage?.setFinish(finish.get()));
        if (process.env.NODE_ENV === "development") Object.assign(window, { playerStage: stage });
      })
      // Without WebGL the page still reads properly beside the still picture.
      .catch((error) => console.warn("The 3D player couldn't start.", error));

    return () => {
      cancelled = true;
      window.clearTimeout(warmUp);
      unsubscribe();
      stage?.dispose();
      player.pause();
    };
  }, []);

  return (
    <>
      <canvas
        ref={canvas}
        className={cn(styles.canvas, ready && styles.canvasReady)}
        role="img"
        aria-label="A 3D model of the MP3 player. Its keys work, and there are matching buttons further down the page."
      />
      <div ref={labels} className={styles.labels} aria-hidden="true">
        {LABELS.map((label) => (
          <div
            key={label.scene + label.target}
            data-label={label.target}
            data-scene={label.scene}
            data-side={label.side}
            data-align={label.align}
            className={styles.label}
            style={{ "--reach": `${label.reach}px` } as React.CSSProperties}
          >
            <span>{label.text}</span>
          </div>
        ))}
      </div>
    </>
  );
}
