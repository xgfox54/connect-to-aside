import { readJson, writeJsonAtomic } from "../core/store.js";
import { BridgeError, nowIso } from "../core/util.js";
import type { ApprovalRecord } from "../approvals/approvals.js";
import type { UndoRecord } from "../workspace/fileOps.js";

export type OperationStatus = "awaiting_approval" | "queued" | "running" | "succeeded" | "failed" | "cancelled" | "unknown";
export type EffectStatus = "none" | "applied" | "partial" | "unknown";

export interface Receipt {
  operationId: string;
  clientRequestId: string;
  requestHash: string;
  tool: string;
  projectId: string | null;
  status: OperationStatus;
  effect: EffectStatus;
  result: unknown;
  error: { code: string; message: string } | null;
  createdAt: string;
  updatedAt: string;
  /** What the change did, for file_restore. Not returned to the client. */
  undo?: UndoRecord[] | undefined;
  restoredBy?: string | undefined;
}

const MAX_RECEIPTS = 3000;

export class ReceiptStore {
  private readonly byClient = new Map<string, Receipt>();
  private readonly byOperation = new Map<string, Receipt>();

  constructor(private readonly file: string) {
    for (const r of readJson<Receipt[]>(file, [])) {
      if (r.status === "running" || r.status === "queued") {
        r.status = "unknown";
        r.effect = r.effect === "none" ? "unknown" : r.effect;
      }
      this.index(r);
    }
  }

  private index(r: Receipt): void {
    this.byClient.set(r.clientRequestId, r);
    this.byOperation.set(r.operationId, r);
  }

  lookup(clientRequestId: string, requestHash: string): Receipt | undefined {
    const r = this.byClient.get(clientRequestId);
    if (r && r.requestHash !== requestHash) {
      throw new BridgeError("IDEMPOTENCY_CONFLICT", "this clientRequestId was already used for a different request; generate a new clientRequestId", { operationId: r.operationId });
    }
    return r;
  }

  get(operationId: string): Receipt | undefined {
    return this.byOperation.get(operationId);
  }

  reconcileApprovals(approvals: readonly ApprovalRecord[]): void {
    const byOperation = new Map(approvals.map((approval) => [approval.operationId, approval]));
    let changed = false;
    for (const receipt of this.byOperation.values()) {
      if (receipt.status !== "awaiting_approval") continue;
      const approval = byOperation.get(receipt.operationId);
      if (approval?.status === "pending") continue;
      const uncertain = approval?.status === "approved";
      receipt.status = uncertain ? "unknown" : "cancelled";
      receipt.effect = uncertain ? "unknown" : "none";
      receipt.error = {
        code: uncertain ? "APPROVAL_EXECUTION_UNKNOWN" : `APPROVAL_${approval?.status.toUpperCase() ?? "NOT_FOUND"}`,
        message: uncertain ? "the bridge restarted after approval; inspect the outcome before requesting another change" : "the stored approval is no longer pending; request a new operation if still needed",
      };
      receipt.updatedAt = nowIso();
      changed = true;
    }
    if (changed) this.persist();
  }

  put(r: Receipt): Receipt {
    r.updatedAt = nowIso();
    this.index(r);
    this.persist();
    return r;
  }

  recent(limit: number): Receipt[] {
    return [...this.byOperation.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }

  private persist(): void {
    let all = [...this.byOperation.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (all.length > MAX_RECEIPTS) {
      for (const old of all.slice(0, all.length - MAX_RECEIPTS)) {
        this.byOperation.delete(old.operationId);
        this.byClient.delete(old.clientRequestId);
      }
      all = all.slice(-MAX_RECEIPTS);
    }
    writeJsonAtomic(this.file, all);
  }
}
