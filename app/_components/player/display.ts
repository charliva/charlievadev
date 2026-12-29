/**
 * The player's 128 × 64 screen, drawn pixel by pixel the way the real one is,
 * then enlarged so every pixel stays a crisp square on the 3D model.
 */

export const DISPLAY_WIDTH = 128;
export const DISPLAY_HEIGHT = 64;
const CELL = 8;
const LIT = "#8fd6ff";

/** Classic 5 × 7 character set, ASCII 32–126. Five columns each, lowest bit at the top. */
const FONT =
  "0000000000 00005f0000 0007000700 147f147f14 242a7f2a12 2313086462 3649562050 0008070300 001c224100 0041221c00 " +
  "2a1c7f1c2a 08083e0808 0080703000 0808080808 0000606000 2010080402 3e5149453e 00427f4000 7249494946 2141494d33 " +
  "1814127f10 2745454539 3c4a494931 4121110907 3649494936 464949291e 0000140000 0040340000 0008142241 1414141414 " +
  "0041221408 0201590906 3e415d594e 7c1211127c 7f49494936 3e41414122 7f4141413e 7f49494941 7f09090901 3e41415173 " +
  "7f0808087f 00417f4100 2040413f01 7f08142241 7f40404040 7f021c027f 7f0408107f 3e4141413e 7f09090906 3e4151215e " +
  "7f09192946 2649494932 03017f0103 3f4040403f 1f2040201f 3f4038403f 6314081463 0304780403 6159494d43 007f414141 " +
  "0204081020 004141417f 0402010204 4040404040 0003070800 2054547840 7f28444438 3844444428 384444287f 3854545418 " +
  "00087e0902 18a4a49c78 7f08040478 00447d4000 2040403d00 7f10284400 00417f4000 7c04780478 7c08040478 3844444438 " +
  "fc18242418 18242418fc 7c08040408 4854545424 04043f4424 3c4040207c 1c2040201c 3c4030403c 4428102844 4c9090907c " +
  "4464544c44 0008364100 0000770000 0041360800 0201020402";

const GLYPHS = FONT.split(" ").map((hex) => {
  const columns = [0, 2, 4, 6, 8].map((i) => parseInt(hex.slice(i, i + 2), 16));
  while (columns.length > 1 && columns[0] === 0) columns.shift();
  while (columns.length > 1 && columns[columns.length - 1] === 0) columns.pop();
  return columns;
});
GLYPHS[0] = [0, 0, 0];

/** Danish letters get their own drawings: there's no room for a ring above a full-height A. */
const EXTRA: Record<string, number[]> = {
  Æ: [0x7c, 0x0a, 0x09, 0x7f, 0x49, 0x49, 0x41],
  Ø: [0x5c, 0x32, 0x2a, 0x26, 0x1d],
  Å: [0x78, 0x14, 0x15, 0x14, 0x78],
  æ: [0x20, 0x54, 0x54, 0x38, 0x54, 0x54, 0x58],
  ø: [0x78, 0x64, 0x54, 0x4c, 0x3c],
  å: [0x20, 0x54, 0x55, 0x78, 0x40],
};

export type DisplayState = {
  title: string;
  artist: string;
  playing: boolean;
  /** 0–1 */
  progress: number;
  /** 0–1, shown instead of the progress bar for a moment after it changes. */
  volume: number;
  showVolume: boolean;
  /** Seconds since this track was shown, which drives the scrolling title. */
  clock: number;
};

export class Display {
  readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly pixels = new Uint8Array(DISPLAY_WIDTH * DISPLAY_HEIGHT);
  private readonly shown = new Uint8Array(DISPLAY_WIDTH * DISPLAY_HEIGHT);
  private readonly fallback = new Map<string, number[]>();
  private blank = true;

  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.width = DISPLAY_WIDTH * CELL;
    this.canvas.height = DISPLAY_HEIGHT * CELL;
    this.context = this.canvas.getContext("2d")!;
  }

  /** Redraws, and returns whether anything on the screen changed. */
  draw(state: DisplayState): boolean {
    this.pixels.fill(0);
    this.text(state.artist, 2, 5, 1, 0);
    this.text(state.title, 2, 19, 2, state.clock);

    if (state.showVolume) this.volumeRow(state.volume);
    else this.progressRow(state.playing, state.progress);

    let changed = this.blank;
    for (let i = 0; i < this.pixels.length && !changed; i++) {
      changed = this.pixels[i] !== this.shown[i];
    }
    if (changed) this.paint();
    return changed;
  }

  private paint() {
    const { context, canvas } = this;
    context.fillStyle = "#020304";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = LIT;
    for (let y = 0; y < DISPLAY_HEIGHT; y++) {
      for (let x = 0; x < DISPLAY_WIDTH; x++) {
        if (this.pixels[y * DISPLAY_WIDTH + x]) {
          context.fillRect(x * CELL, y * CELL, CELL - 1, CELL - 1);
        }
      }
    }
    this.shown.set(this.pixels);
    this.blank = false;
  }

  private set(x: number, y: number) {
    if (x >= 0 && x < DISPLAY_WIDTH && y >= 0 && y < DISPLAY_HEIGHT) {
      this.pixels[y * DISPLAY_WIDTH + x] = 1;
    }
  }

  private fill(x: number, y: number, width: number, height: number) {
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) this.set(x + i, y + j);
  }

  private glyph(character: string): number[] {
    if (EXTRA[character]) return EXTRA[character];
    // Other accents (é, ü, ñ) fall back to the plain letter underneath.
    const code = character.normalize("NFD").charCodeAt(0);
    if (code >= 32 && code < 127) return GLYPHS[code - 32];
    const known = this.fallback.get(character);
    if (known) return known;

    // Anything else, such as 音, is drawn small with a system font and thresholded.
    const sample = document.createElement("canvas");
    sample.width = 12;
    sample.height = 10;
    const context = sample.getContext("2d", { willReadFrequently: true })!;
    context.font = "9px sans-serif";
    context.textBaseline = "alphabetic";
    context.fillText(character, 0, 7);
    const width = Math.min(12, Math.max(1, Math.ceil(context.measureText(character).width)));
    const { data } = context.getImageData(0, 0, width, 8);
    const columns = Array.from({ length: width }, (_, x) => {
      let bits = 0;
      for (let y = 0; y < 8; y++) if (data[(y * width + x) * 4 + 3] > 96) bits |= 1 << y;
      return bits;
    });
    this.fallback.set(character, columns);
    return columns;
  }

  private text(value: string, left: number, top: number, scale: number, clock: number) {
    const glyphs = Array.from(value, (character) => this.glyph(character));
    const width = glyphs.reduce((sum, columns) => sum + columns.length * scale + 1, -1);
    const room = DISPLAY_WIDTH - left * 2;

    // Titles that don't fit wait a moment, then scroll round.
    let shift = 0;
    const loop = width + 28;
    if (width > room && clock > 1.6) shift = Math.floor(((clock - 1.6) * 26) % loop);
    const copies = width > room && clock > 0 ? [0, loop] : [0];

    for (const offset of copies) {
      let x = left - shift + offset;
      for (const columns of glyphs) {
        columns.forEach((bits, column) => {
          for (let row = 0; row < 8; row++) {
            if (bits & (1 << row)) this.fill(x + column * scale, top + row * scale, scale, scale);
          }
        });
        x += columns.length * scale + 1;
      }
    }
  }

  private progressRow(playing: boolean, progress: number) {
    if (playing) {
      for (let i = 0; i < 7; i++) this.fill(2 + i, 46 + Math.ceil(i / 1.4), 1, 11 - 2 * Math.ceil(i / 1.4));
    } else {
      this.fill(2, 46, 3, 11);
      this.fill(7, 46, 3, 11);
    }
    this.fill(18, 51, 108, 1);
    const x = 18 + Math.round(Math.min(Math.max(progress, 0), 1) * 103);
    this.fill(x, 50, 5, 3);
    this.fill(x + 1, 49, 3, 5);
  }

  private volumeRow(volume: number) {
    this.fill(2, 49, 3, 5);
    for (let i = 0; i < 4; i++) this.fill(5 + i, 48 - i, 1, 7 + 2 * i);
    const steps = 20;
    const lit = Math.round(volume * steps);
    for (let i = 0; i < steps; i++) {
      if (i < lit) this.fill(18 + i * 5, 47, 3, 9);
      else this.fill(18 + i * 5, 51, 3, 1);
    }
  }
}
