import { BridgeError } from "../core/util.js";

export type Eol = "crlf" | "lf" | "mixed" | "none";

export interface DecodedText {
  text: string;
  bom: boolean;
  eol: Eol;
  encoding: "utf-8" | "utf-8-bom";
}

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);

export function detectEol(text: string): Eol {
  const crlf = text.match(/\r\n/g)?.length ?? 0;
  const lf = (text.match(/\n/g)?.length ?? 0) - crlf;
  if (crlf && lf) return "mixed";
  if (crlf) return "crlf";
  return lf ? "lf" : "none";
}

export function decodeText(buf: Buffer): DecodedText {
  if (buf.length >= 2 && ((buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff))) {
    throw new BridgeError("UNSUPPORTED_ENCODING", "UTF-16 files are not edited by this version; the file was left unchanged");
  }
  const bom = buf.subarray(0, 3).equals(UTF8_BOM);
  const body = bom ? buf.subarray(3) : buf;
  if (body.includes(0)) throw new BridgeError("BINARY_FILE", "binary file: text tools do not read or patch it; the file was left unchanged");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(body);
  } catch {
    throw new BridgeError("UNSUPPORTED_ENCODING", "not valid UTF-8 (for example CP949/EUC-KR); the bridge does not guess encodings and left the file unchanged");
  }
  return { text, bom, eol: detectEol(text), encoding: bom ? "utf-8-bom" : "utf-8" };
}

export function encodeText(text: string, bom: boolean): Buffer {
  const body = Buffer.from(text, "utf8");
  return bom ? Buffer.concat([UTF8_BOM, body]) : body;
}

export function toEol(text: string, eol: Eol): string {
  const lf = text.replace(/\r\n/g, "\n");
  return eol === "crlf" ? lf.replace(/\n/g, "\r\n") : lf;
}

export function unifiedDiff(path: string, before: string, after: string, context = 3, maxChars = 20000): string {
  const a = before.replace(/\r\n/g, "\n").split("\n");
  const b = after.replace(/\r\n/g, "\n").split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--;
    endB--;
  }
  if (start > endA && start > endB) return "";
  const from = Math.max(0, start - context);
  const toA = Math.min(a.length - 1, endA + context);
  const toB = Math.min(b.length - 1, endB + context);
  const lines = [`--- a/${path}`, `+++ b/${path}`, `@@ -${from + 1},${toA - from + 1} +${from + 1},${toB - from + 1} @@`];
  for (let i = from; i < start; i++) lines.push(` ${a[i]}`);
  for (let i = start; i <= endA; i++) lines.push(`-${a[i]}`);
  for (let i = start; i <= endB; i++) lines.push(`+${b[i]}`);
  for (let i = endA + 1; i <= toA; i++) lines.push(` ${a[i]}`);
  const out = lines.join("\n");
  return out.length > maxChars ? `${out.slice(0, maxChars)}\n... (diff truncated)` : out;
}
