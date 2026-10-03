import { readJson, writeJsonAtomic } from "../core/store.js";
import { BridgeError, newId, nowIso, sha256, stableStringify } from "../core/util.js";

export type ApprovalKind = "command" | "browser_submit" | "browser_batch" | "browser_upload" | "file_delete_permanent";
export type ApprovalState = "pending" | "approved" | "denied" | "expired" | "cancelled";

export interface ApprovalRecord {
  id: string;
  operationId: string;
  kind: ApprovalKind;
  projectId: string | null;
  scopeHash: string;
  display: Record<string, unknown>;
  payload: unknown;
  status: ApprovalState;
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
}

export function scopeHash(kind: ApprovalKind, scope: Record<string, unknown>): string {
  return sha256(stableStringify({ kind, ...scope }));
}

export class ApprovalStore {
  private readonly items = new Map<string, ApprovalRecord>();
  private listeners: ((a: ApprovalRecord) => void)[] = [];

  constructor(private readonly file: string) {
    for (const a of readJson<ApprovalRecord[]>(file, [])) this.items.set(a.id, a);
    this.sweep();
  }

  onChange(fn: (a: ApprovalRecord) => void): void {
    this.listeners.push(fn);
  }

  create(input: Omit<ApprovalRecord, "id" | "status" | "createdAt" | "expiresAt" | "decidedAt">, ttlMinutes: number): ApprovalRecord {
    const now = Date.now();
    const rec: ApprovalRecord = { ...input, id: newId("apr"), status: "pending", createdAt: new Date(now).toISOString(), expiresAt: new Date(now + ttlMinutes * 60_000).toISOString(), decidedAt: null };
    this.items.set(rec.id, rec);
    this.persist();
    this.emit(rec);
    return rec;
  }

  get(id: string): ApprovalRecord {
    this.sweep();
    const a = this.items.get(id);
    if (!a) throw new BridgeError("APPROVAL_NOT_FOUND", `unknown approval '${id}'`);
    return a;
  }

  list(): ApprovalRecord[] {
    this.sweep();
    return [...this.items.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  decide(id: string, decision: "approved" | "denied" | "cancelled"): ApprovalRecord {
    const a = this.get(id);
    if (a.status !== "pending") throw new BridgeError("APPROVAL_NOT_PENDING", `approval is already ${a.status}`);
    a.status = decision;
    a.decidedAt = nowIso();
    this.persist();
    this.emit(a);
    return a;
  }

  verify(id: string, expectedScopeHash: string): ApprovalRecord {
    const a = this.get(id);
    if (a.status !== "approved") throw new BridgeError("APPROVAL_REQUIRED", `approval is ${a.status}`);
    if (a.scopeHash !== expectedScopeHash) throw new BridgeError("APPROVAL_SCOPE_MISMATCH", "the request differs from what was approved (argv, cwd, script or target changed); a new approval is required");
    return a;
  }

  private sweep(): void {
    const now = Date.now();
    let changed = false;
    for (const a of this.items.values()) {
      if (a.status === "pending" && Date.parse(a.expiresAt) <= now) {
        a.status = "expired";
        a.decidedAt = nowIso();
        changed = true;
        this.emit(a);
      }
    }
    const cutoff = now - 7 * 24 * 3600_000;
    for (const [id, a] of this.items) {
      if (a.status !== "pending" && Date.parse(a.createdAt) < cutoff) {
        this.items.delete(id);
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  private persist(): void {
    writeJsonAtomic(this.file, [...this.items.values()]);
  }

  private emit(a: ApprovalRecord): void {
    for (const fn of this.listeners) fn(a);
  }
}
