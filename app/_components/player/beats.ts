/**
 * How the device is turned and how far apart it is in each section of the page. A section names
 * its beat with `data-beat`. Where the device goes, and how big it is, comes from the section's
 * `data-slot` box: the stage fits the device inside it, so it can't cover the words beside it.
 */
export type Pose = {
  /** Degrees. */
  yaw: number;
  pitch: number;
  roll: number;
  /** 0–1: screws out and back off, layers apart, parts on the breadboard, card out. */
  open: number;
  explode: number;
  board: number;
  card: number;
  /** How far the device may run off the top and bottom of the window: 1 is not at all. */
  crop: number;
  /** 0–1: how strongly a shadow falls behind it. On black there is none to see. */
  shadow: number;
};

const REST: Pose = { yaw: 0, pitch: 0, roll: 0, open: 0, explode: 0, board: 0, card: 0, crop: 1, shadow: 1 };

type Beat = { wide: Pose; tall: Pose };

const beat = (wide: Partial<Pose>, tall: Partial<Pose> = {}): Beat => ({
  wide: { ...REST, ...wide },
  tall: { ...REST, ...wide, crop: 1, ...tall },
});

export const BEATS = {
  hero: beat({ yaw: -26, pitch: 10, roll: 7 }, { yaw: -22, roll: 6 }),
  owned: beat({ yaw: 18, pitch: 9, roll: -5 }, { yaw: 26, pitch: 6 }),
  card: beat({ yaw: -50, pitch: 12, roll: 4, card: 1, crop: 1.3 }),
  music: beat({ yaw: 7, pitch: 3 }, { yaw: 0, pitch: 0 }),
  keys: beat({ yaw: -20, pitch: -10, roll: 9, crop: 1.3 }),
  back: beat({ yaw: 194, pitch: 5, roll: -2, shadow: 0 }, { yaw: 190, pitch: 4 }),
  open: beat({ yaw: 222, pitch: 12, roll: -3, open: 1, shadow: 0 }, { yaw: 216 }),
  explode: beat({ yaw: 244, pitch: 13, open: 1, explode: 1, shadow: 0 }, { yaw: 236, pitch: 20 }),
  board: beat({ yaw: 360, pitch: -40, roll: 10, open: 1, explode: 1, board: 1, shadow: 0 }, { pitch: -34, roll: 8 }),
  finishes: beat({ yaw: 384, pitch: 8, roll: -7 }, { yaw: 382, roll: -6 }),
  close: beat({ yaw: 156, pitch: 8, roll: 7 }, { yaw: 160, pitch: 6, roll: 5 }),
} satisfies Record<string, Beat>;

export type BeatName = keyof typeof BEATS;

export const isBeat = (name: string | undefined): name is BeatName => !!name && name in BEATS;

export function mix(a: Pose, b: Pose, t: number): Pose {
  const mixed = { ...a };
  for (const key of Object.keys(a) as (keyof Pose)[]) mixed[key] = a[key] + (b[key] - a[key]) * t;
  return mixed;
}
