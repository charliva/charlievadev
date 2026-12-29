/**
 * Turns the scroll position into "which scene, and which words show". Kept free of three.js and
 * the DOM so the rule that matters can be checked on its own: the device only travels while no
 * words are showing, and words only show while the device is standing in their scene's slot.
 */
export type Span = {
  /** Scroll position where the scene's frame reaches the top of the window, and where it lets go. */
  enter: number;
  leave: number;
};

/** Share of a changeover spent fading words out, and again fading words in. */
const FADE = 0.12;
/** The device travels strictly between the two fades. */
const TRAVEL = 0.14;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
};

/** Two scenes with ordinary page between them: the device leaves with one and arrives with the other. */
export const apart = (a: Span | undefined, b: Span | undefined, window: number) => !a || !b || b.enter - a.leave > window * 1.3;

export type Moment = {
  /** Scene number; a fraction means on the way to the next one. */
  at: number;
  /** How much of each scene's words should show, 0–1. */
  words: number[];
  /** Nothing of the device is between scenes, so it may change scene at once. */
  cut: boolean;
};

export function moment(spans: Span[], scroll: number, window: number): Moment {
  const words = spans.map(() => 0);
  let i = 0;
  while (i < spans.length - 1 && spans[i + 1].enter <= scroll) i++;
  const here = spans[i];
  const next = spans[i + 1];
  // Scenes that simply scroll in and out keep their words.
  if (apart(spans[i - 1], here, window) && i > 0) words[i - 1] = 1;
  words[i] = 1;
  if (scroll <= here.leave || !next) return { at: i, words, cut: false };
  if (apart(here, next, window)) {
    words[i + 1] = 1;
    return { at: scroll - here.leave < next.enter - scroll ? i : i + 1, words, cut: true };
  }
  const p = (scroll - here.leave) / (next.enter - here.leave);
  words[i] = 1 - smooth(p / FADE);
  words[i + 1] = smooth((p - (1 - FADE)) / FADE);
  return { at: i + smooth((p - TRAVEL) / (1 - TRAVEL * 2)), words, cut: false };
}

/** The furthest the device follows a leaving or arriving scene before setting off on its own. */
export const FOLLOW = TRAVEL;
