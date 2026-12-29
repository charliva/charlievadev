export type Tags = { title?: string; artist?: string };

const ENCODINGS = ["iso-8859-1", "utf-16", "utf-16be", "utf-8"];

/** Undoes "unsynchronisation": a zero that taggers slip in after every 0xFF byte. */
const resync = (bytes: Uint8Array) => bytes.filter((byte, i) => !(byte === 0 && bytes[i - 1] === 0xff));

/** Reads the title and artist from an MP3's ID3v2 header, if it has one. */
export async function readTags(file: Blob): Promise<Tags> {
  const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  if (head.length < 10 || String.fromCharCode(...head.subarray(0, 3)) !== "ID3") return {};

  const version = head[3];
  const synchsafe = (b: Uint8Array, i: number) =>
    (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];
  // Text comes before cover art in practice, so half a megabyte is plenty.
  const length = Math.min(synchsafe(head, 6), 512 * 1024);
  const unsynchronised = (head[5] & 0x80) !== 0;
  let body = new Uint8Array(await file.slice(10, 10 + length).arrayBuffer());
  // Version 4 counts its sizes with the extra bytes still in, so there each text is cleaned on its own.
  if (unsynchronised && version < 4) body = resync(body);

  const short = version === 2;
  const idLength = short ? 3 : 4;
  const headerLength = short ? 6 : 10;
  const wanted: Record<string, keyof Tags> = short
    ? { TT2: "title", TP1: "artist" }
    : { TIT2: "title", TPE1: "artist" };

  const tags: Tags = {};
  let at = 0;
  while (at + headerLength < body.length && body[at] !== 0) {
    const id = String.fromCharCode(...body.subarray(at, at + idLength));
    const size = short
      ? (body[at + 3] << 16) | (body[at + 4] << 8) | body[at + 5]
      : version === 4
        ? synchsafe(body, at + 4)
        : ((body[at + 4] << 24) | (body[at + 5] << 16) | (body[at + 6] << 8) | body[at + 7]) >>> 0;
    if (size <= 0) break;
    const key = wanted[id];
    const start = at + headerLength;
    if (key && start + size <= body.length) {
      let bytes = body.subarray(start + 1, start + size);
      if (unsynchronised && version === 4) bytes = resync(bytes);
      const bigEndian = body[start] === 1 && bytes[0] === 0xfe && bytes[1] === 0xff;
      const text = new TextDecoder(bigEndian ? "utf-16be" : (ENCODINGS[body[start]] ?? "utf-8"))
        .decode(bytes)
        .split("\0")[0]
        .trim();
      if (text) tags[key] = text;
    }
    if (tags.title && tags.artist) break;
    at = start + size;
  }
  return tags;
}
