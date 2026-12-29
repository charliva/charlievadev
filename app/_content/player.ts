import release from "./player-release.json";

/** All the words on the MP3 player page. */

type Group = "print" | "software" | "guide";

/** What `npm run player:release` has put out. Everything else shows as coming. */
const released: Partial<Record<Group, { name: string; bytes: number }[]>> = release;

/** Only true to say once every part of it can be downloaded. */
export const isOpen = (["print", "software", "guide"] as const).every((group) => released[group]);

export const playerPage = {
  path: "/mp3-player",
  name: "MP3 Player",
  title: isOpen ? "MP3 Player, open source" : "MP3 Player",
  description: isOpen
    ? "An open source MP3 player I'm building from parts anyone can buy. It plays the files you own."
    : "An MP3 player I'm building from parts anyone can buy. It plays the files you own, and it will all be open source.",
  nav: [
    { label: "Your music", href: "#music" },
    { label: "Inside", href: "#inside" },
    { label: "Colours", href: "#colours" },
  ],
} as const;

export const hero = {
  headline: ["Press play.", "Owe nothing."],
  lead: isOpen
    ? "An open source MP3 player I'm building from parts anyone can buy."
    : "An MP3 player I'm building from parts anyone can buy. It will all be open source.",
  primary: isOpen ? { label: "Get the files", href: "#files" } : { label: "Play your own music", href: "#music" },
  secondary: isOpen ? { label: "Play your own music", href: "#music" } : { label: "See what's coming", href: "#files" },
} as const;

/** Links sit on the words they back up. */
export const owned = {
  title: "You used to own this.",
  then: "A folder of songs, a headphone jack, and buttons you could find in the dark.",
  now: [
    "Now songs on Spotify are ",
    { label: "“licensed, not sold”", href: "https://www.spotify.com/us/legal/end-user-agreement/" },
    ", downloads ",
    { label: "check in every 30 days", href: "https://support.spotify.com/us/article/listen-offline/" },
    ", and the headphone jack is ",
    { label: "a $9 adapter", href: "https://www.apple.com/newsroom/2016/09/apple-introduces-iphone-7-iphone-7-plus/" },
    ".",
  ],
} as const;

export const card = {
  title: "3,000 songs. One card.",
  body: "Pull it out, put it in a computer, add music. No account.",
} as const;

export const music = {
  title: "Try it with yours.",
  body: "Pick an MP3 and it plays on the model. It never leaves your browser.",
} as const;

export const keys = {
  title: "Five keys. Five switches.",
  body: "Back, play, next, quieter, louder. Your thumb can do it in a pocket.",
} as const;

export const inside = {
  back: {
    title: "Now turn it over.",
    body: "The back is clear, so you can see how it works.",
  },
  open: {
    title: "Four screws. No glue.",
    body: "When something breaks, you replace the thing that broke.",
  },
  explode: {
    title: "Every layer comes out.",
  },
  board: {
    title: "This is it today.",
    body: "A breadboard plan in 3D. I haven't built it or printed the case yet.",
  },
} as const;

export type Label = {
  target: string;
  text: string;
  scene: "explode" | "board";
  side: "up" | "down";
  /** Length of the leader in pixels. */
  reach: number;
  /** Puts the name to the left of its line, clear of a neighbour on the right. */
  align?: "end";
};

export const LABELS: Label[] = [
  { target: "keys", text: "Five keys", scene: "explode", side: "down", reach: 46, align: "end" },
  { target: "lens", text: "Window", scene: "explode", side: "up", reach: 26 },
  { target: "shell", text: "Shell", scene: "explode", side: "down", reach: 46 },
  { target: "frame", text: "Frame", scene: "explode", side: "up", reach: 30 },
  { target: "boards", text: "Boards", scene: "explode", side: "down", reach: 72, align: "end" },
  { target: "plate", text: "Clear back", scene: "explode", side: "up", reach: 44 },
  { target: "screws", text: "Four screws", scene: "explode", side: "down", reach: 40 },
  { target: "pico", text: "Raspberry Pi Pico", scene: "board", side: "up", reach: 18 },
  { target: "decoder", text: "MP3 decoder", scene: "board", side: "up", reach: 44 },
  { target: "screen", text: "Screen", scene: "board", side: "up", reach: 18 },
  { target: "switches", text: "Five switches", scene: "board", side: "up", reach: 44 },
  { target: "resistor", text: "Resistor", scene: "board", side: "down", reach: 22, align: "end" },
  { target: "jack", text: "Headphone jack", scene: "board", side: "down", reach: 18 },
];

export const colours = {
  title: "Pick a colour.",
} as const;

const size = (bytes: number) => (bytes > 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);

/** Files that aren't listed here go by their file name. */
const FILE_TITLES: Record<string, string> = {
  "case-shell.stl": "Shell",
  "case-keys.stl": "Keys",
  "case-chassis.stl": "Frame",
  "case-window.stl": "Window, in clear filament",
  "case-back.stl": "Back, in clear filament",
  "case.mjs": "Case source",
  "prototype.glb": "Breadboard in 3D",
};

const downloads = (group: Group) =>
  released[group]?.map(({ name, bytes }) => ({
    name,
    title: FILE_TITLES[name] ?? name,
    size: size(bytes),
    format: name.split(".").pop()!.toUpperCase(),
    href: `/player/files/${encodeURIComponent(name)}`,
  }));

export const take = {
  title: isOpen ? "Take all of it." : "You'll get all of it.",
  // The hardware licence says nothing about the software, so each gets its own line.
  licences: [
    ...(released.print || released.guide ? [{ label: "Case and 3D model under CERN-OHL-S", href: "/player/files/LICENSE.txt" }] : []),
    ...(released.software ? [{ label: "Software licence", href: "/player/files/LICENSE-software.txt" }] : []),
  ],
  groups: [
    { title: "3D print files", files: downloads("print") },
    { title: "Software source code", files: downloads("software") },
    { title: "Step-by-step build guide", files: downloads("guide") },
  ],
};

/** Prices in kroner from Danish shops on 22 December 2026. Pictures come from the prototype model; `mm` keeps them to one scale. */
export const parts = {
  total: 150,
  rows: [
    { image: "pico", mm: [53.1, 21.8], part: "Raspberry Pi Pico", price: 49 },
    { image: "decoder", mm: [23.39, 21.2], part: "MP3 decoder", price: 25 },
    { image: "screen", mm: [27.8, 28.4], part: "OLED screen", price: 45 },
    { image: "switches", mm: [46.8, 8.73], part: "Push switches", price: 6, pack: "for ten" },
    { image: "jack", mm: [10.04, 26.3], part: "Headphone jack", price: 8 },
    { image: "resistor", mm: [21.67, 3.24], part: "1 kΩ resistor", price: 10, pack: "for 25" },
  ] satisfies { image: string; mm: [number, number]; part: string; price: number; pack?: string }[],
};

export const close = {
  title: ["Designed in Aarhus.", "Finished by you."],
  ai: "AI is and has been used to work on and speed up this project",
} as const;
