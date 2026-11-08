import { z } from "zod";
import { readJson, writeJsonAtomic } from "../core/store.js";
import { nowIso } from "../core/util.js";

const stateSchema = z.enum(["queued", "running", "awaiting_approval", "succeeded", "failed", "cancelled", "interrupted"]);
const summarySchema = z.object({
  workflowId: z.string(), requestHash: z.string(), planHash: z.string(),
  status: stateSchema, createdAt: z.string(), updatedAt: z.string(),
  steps: z.array(z.object({ id: z.string(), tool: z.string(), status: stateSchema,
    operationId: z.string().nullable(), errorCode: z.string().nullable() })),
});
export type Summary = z.infer<typeof summarySchema>;
export type State = Summary["status"];

/** Persist only identifiers and state, never arguments, file contents, or command output. */
export class WorkflowJournal {
  readonly items = new Map<string, Summary>();
  constructor(private readonly file: string) {
    for (const item of z.array(summarySchema).parse(readJson<unknown>(file, []))) {
      if (["queued", "running", "awaiting_approval"].includes(item.status)) {
        item.status = "interrupted";
        for (const step of item.steps) if (["queued", "running", "awaiting_approval"].includes(step.status)) step.status = "interrupted";
      }
      this.items.set(item.requestHash, item);
    }
  }
  save(item: Summary): void {
    item.updatedAt = nowIso();
    this.items.set(item.requestHash, item);
    writeJsonAtomic(this.file, [...this.items.values()]);
  }
  recent(): Summary[] {
    return [...this.items.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 40);
  }
}
