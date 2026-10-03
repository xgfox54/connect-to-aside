import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const sha256 = (data: Buffer | string): string => createHash("sha256").update(data).digest("hex");

export const newId = (prefix: string): string => `${prefix}_${randomBytes(9).toString("base64url")}`;

export const nowIso = (): string => new Date().toISOString();

export class BridgeError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`;
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export class Mutex {
  private tail: Promise<void> = Promise.resolve();
  run<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.tail.then(fn, fn);
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}

export class KeyedMutex {
  private readonly locks = new Map<string, Mutex>();
  run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    let lock = this.locks.get(key);
    if (!lock) {
      lock = new Mutex();
      this.locks.set(key, lock);
    }
    return lock.run(fn);
  }
}

export function errorInfo(err: unknown): { code: string; message: string; details?: Record<string, unknown> } {
  if (err instanceof BridgeError) return { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) };
  const e = err as NodeJS.ErrnoException;
  const map: Record<string, string> = { ENOENT: "NOT_FOUND", EACCES: "ACCESS_DENIED", EPERM: "ACCESS_DENIED", EBUSY: "FILE_LOCKED", ENOSPC: "DISK_FULL", EEXIST: "ALREADY_EXISTS" };
  const code = (e?.code && map[e.code]) || "INTERNAL_ERROR";
  return { code, message: e?.message ?? String(err) };
}
