import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Core } from "../core/core.js";
import { dataPath } from "../core/appdata.js";
import { BridgeError, errorInfo, newId, nowIso, sha256, stableStringify } from "../core/util.js";
import type { ToolCatalog } from "../mcp/catalog.js";
import { WorkflowJournal, type Summary, type State } from "./journal.js";
import { planSchema, resolve, select, type Plan } from "./plan.js";

interface Execution {
  summary: Summary;
  results: Map<string, CallToolResult>;
  done: Promise<void>;
  cancelled: boolean;
}
const terminal = new Set<State>(["succeeded", "failed", "cancelled", "interrupted"]);
const delay = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export class WorkflowRunner {
  private readonly journal = new WorkflowJournal(dataPath("workflows.json"));
  private readonly active = new Map<string, Execution>();
  constructor(private readonly core: Core) {}

  private check(): void {
    if (!this.core.config.get().connectionEnabled) throw new BridgeError("CONNECTION_DISABLED", "workflow access is disabled locally");
    if (this.core.emergencyStop) throw new BridgeError("EMERGENCY_STOP", "workflow execution is paused locally");
  }

  async run(input: Plan, catalog: ToolCatalog): Promise<Record<string, unknown>> {
    this.check();
    const plan = planSchema.parse(input);
    if (Buffer.byteLength(stableStringify(plan)) > 256 * 1024) throw new BridgeError("WORKFLOW_INPUT_LIMIT", "workflow request exceeds 256 KiB");
    const requestHash = sha256(plan.clientRequestId);
    const planHash = sha256(stableStringify(plan));
    const prior = this.journal.items.get(requestHash);
    if (prior) {
      if (prior.planHash !== planHash) throw new BridgeError("IDEMPOTENCY_CONFLICT", "this clientRequestId belongs to a different workflow");
      return this.status(prior.workflowId, true);
    }
    if ([...this.active.values()].filter((job) => !terminal.has(job.summary.status)).length >= 8) throw new BridgeError("WORKFLOW_BUSY", "eight workflows are already active");
    if (this.journal.items.size >= 3000) throw new BridgeError("WORKFLOW_HISTORY_FULL", "workflow history is full; existing request identifiers remain protected");
    const finished = [...this.active.values()].filter((job) => terminal.has(job.summary.status));
    for (const old of finished.slice(0, Math.max(0, finished.length - 39))) this.active.delete(old.summary.workflowId);
    const seen = new Set<string>();
    for (const step of plan.steps) {
      const entry = catalog.get(step.tool);
      if (step.tool === "command_start" && (step.args.longRunning || step.args.stdin)) throw new BridgeError("WORKFLOW_INTERACTIVE_COMMAND", "use command_start directly for interactive commands and persistent servers");
      if (seen.has(step.id)) throw new BridgeError("WORKFLOW_STEP_DUPLICATE", "step identifiers must be unique");
      if (Object.hasOwn(step.args, "clientRequestId")) throw new BridgeError("WORKFLOW_ARGUMENT_INVALID", "step request identifiers are assigned by the workflow");
      let referenced = false;
      resolve(step.args, (id) => {
        referenced = true;
        if (!seen.has(id)) throw new BridgeError("WORKFLOW_REFERENCE_INVALID", "references must point to an earlier step");
        return null;
      });
      if (!referenced) entry.validate({ ...step.args, ...(entry.requestId ? { clientRequestId: `wf-${requestHash}-${step.id}` } : {}) });
      seen.add(step.id);
    }
    const summary: Summary = {
      workflowId: newId("workflow"), requestHash, planHash, status: "queued", createdAt: nowIso(), updatedAt: nowIso(),
      steps: plan.steps.map((step) => ({ id: step.id, tool: step.tool, status: "queued", operationId: null, errorCode: null })),
    };
    this.journal.save(summary);
    const execution: Execution = { summary, results: new Map(), done: Promise.resolve(), cancelled: false };
    this.active.set(summary.workflowId, execution);
    execution.done = this.execute(plan, catalog, execution);
    const timer = AbortSignal.timeout(20_000);
    await Promise.race([execution.done, new Promise<void>((done) => {
      if (timer.aborted) done();
      else timer.addEventListener("abort", () => done(), { once: true });
    })]);
    return this.status(summary.workflowId);
  }

  private async execute(plan: Plan, catalog: ToolCatalog, execution: Execution): Promise<void> {
    const summary = execution.summary;
    let current: Summary["steps"][number] | undefined;
    try {
      summary.status = "running";
      this.journal.save(summary);
      for (const [index, step] of plan.steps.entries()) {
        current = summary.steps[index];
        if (!current) throw new BridgeError("WORKFLOW_STATE_INVALID", "workflow step state is missing");
        this.check();
        if (execution.cancelled) throw new BridgeError("WORKFLOW_CANCELLED", "workflow was cancelled");
        const entry = catalog.get(step.tool);
        const args = resolve(step.args, (id, path) => select(execution.results.get(id)?.structuredContent, path));
        if (typeof args !== "object" || args === null || Array.isArray(args)) throw new BridgeError("WORKFLOW_ARGUMENT_INVALID", "step arguments must be an object");
        if (step.tool === "command_start" && (("longRunning" in args && args.longRunning) || ("stdin" in args && args.stdin))) throw new BridgeError("WORKFLOW_INTERACTIVE_COMMAND", "use command_start directly for interactive commands and persistent servers");
        current.status = "running";
        summary.status = "running";
        this.journal.save(summary);
        let result = await entry.invoke({ ...args, ...(entry.requestId ? { clientRequestId: `wf-${summary.requestHash}-${step.id}` } : {}) });
        const operationId = result.structuredContent?.operationId;
        if (typeof operationId === "string") current.operationId = operationId;
        execution.results.set(step.id, { content: [], structuredContent: result.structuredContent, isError: result.isError === true });
        this.journal.save(summary);
        while (result.structuredContent?.status === "running" || result.structuredContent?.status === "queued" || result.structuredContent?.status === "awaiting_approval") {
          this.check();
          if (execution.cancelled) throw new BridgeError("WORKFLOW_CANCELLED", "workflow was cancelled");
          if (!current.operationId) throw new BridgeError("WORKFLOW_ASYNC_UNTRACKED", "step did not return an operation identifier");
          const state = result.structuredContent.status === "awaiting_approval" ? "awaiting_approval" : "running";
          if (current.status !== state) {
            current.status = summary.status = state;
            this.journal.save(summary);
          }
          this.core.approvals.list();
          await delay(100);
          const receipt = this.core.receipts.get(current.operationId);
          if (!receipt) throw new BridgeError("WORKFLOW_OPERATION_MISSING", "step operation is no longer available");
          const outcome = this.core.receiptOutcome(receipt, Date.now(), false);
          result = { content: [{ type: "text", text: JSON.stringify(outcome.structured) }], structuredContent: outcome.structured, isError: outcome.isError === true };
          if (receipt.status === "succeeded" && typeof receipt.result === "object" && receipt.result !== null && "jobId" in receipt.result && typeof receipt.result.jobId === "string") {
            result.structuredContent = { ...outcome.structured, ...await this.core.commandWait(receipt.result.jobId, 0, {}) };
          }
          execution.results.set(step.id, { content: [], structuredContent: result.structuredContent, isError: result.isError === true });
        }
        if (result.isError || result.structuredContent?.status === "failed" || result.structuredContent?.status === "cancelled" || result.structuredContent?.status === "unknown") {
          current.status = summary.status = result.structuredContent?.status === "cancelled" ? "cancelled" : "failed";
          const error = result.structuredContent?.error;
          current.errorCode = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "WORKFLOW_STEP_FAILED";
          break;
        }
        if (step.tool === "browser_act_batch" && result.structuredContent?.completed === false) throw new BridgeError("WORKFLOW_PAGE_CHANGED", "browser batch stopped; inspect its snapshot before planning remaining actions");
        if (Buffer.byteLength(JSON.stringify([...execution.results.values()].map((value) => value.structuredContent))) > 2 * 1024 * 1024) {
          execution.results.delete(step.id);
          throw new BridgeError("WORKFLOW_RESULT_LIMIT", "workflow results exceed 2 MiB; inspect the operation and retrieve large data separately");
        }
        current.status = "succeeded";
        this.journal.save(summary);
      }
      if (!terminal.has(summary.status)) summary.status = execution.cancelled ? "cancelled" : "succeeded";
    } catch (error) {
      const code = errorInfo(error).code;
      summary.status = execution.cancelled ? "cancelled" : "failed";
      if (current) { current.status = summary.status; current.errorCode = code; }
      for (const approval of this.core.approvals.list()) if (approval.operationId === current?.operationId && approval.status === "pending") this.core.approvals.decide(approval.id, "cancelled");
      const receipt = current?.operationId ? this.core.receipts.get(current.operationId) : undefined;
      if (execution.cancelled && receipt?.status === "running" && typeof receipt.result === "object" && receipt.result !== null && "jobId" in receipt.result && typeof receipt.result.jobId === "string") await this.core.runner.cancel(receipt.result.jobId);
    } finally {
      for (const step of summary.steps) if (step.status === "queued") step.status = "cancelled";
      this.journal.save(summary);
    }
  }

  status(workflowId: string, replayed = false): Record<string, unknown> {
    const summary = [...this.journal.items.values()].find((item) => item.workflowId === workflowId);
    if (!summary) throw new BridgeError("WORKFLOW_NOT_FOUND", "unknown workflow identifier");
    const execution = this.active.get(workflowId);
    const { requestHash: _requestHash, planHash: _planHash, ...view } = summary;
    return { workflow: { ...view, replayed, resultsAvailable: !!execution,
      steps: view.steps.map((step) => ({ ...step, result: execution?.results.get(step.id)?.structuredContent ?? null })),
      next: terminal.has(summary.status) ? null : "Execution continues inside the bridge. Use workflow_status to retrieve the result; do not submit a new workflow.",
    } };
  }

  async cancel(workflowId: string): Promise<Record<string, unknown>> {
    this.status(workflowId);
    const execution = this.active.get(workflowId);
    if (!execution || terminal.has(execution.summary.status)) return this.status(workflowId);
    execution.cancelled = true;
    for (const step of execution.summary.steps) {
      if (!step.operationId) continue;
      for (const approval of this.core.approvals.list()) if (approval.operationId === step.operationId && approval.status === "pending") this.core.approvals.decide(approval.id, "cancelled");
      const receipt = this.core.receipts.get(step.operationId);
      if (receipt?.status === "running" && typeof receipt.result === "object" && receipt.result !== null && "jobId" in receipt.result && typeof receipt.result.jobId === "string") await this.core.runner.cancel(receipt.result.jobId);
    }
    return this.status(workflowId);
  }

  recent(): Record<string, unknown>[] {
    return this.journal.recent().map(({ requestHash: _requestHash, planHash: _planHash, ...item }) => item);
  }

  runningCount(): number {
    return [...this.active.values()].filter((job) => !terminal.has(job.summary.status)).length;
  }
}
