import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

// Mutable, process-lifetime counters at the public MCP handler boundary.
interface RequestCounters {
  attempted: number;
  succeeded: number;
  failed: number;
  inFlight: number;
  awaitingApproval: number;
  unresolved: number;
}
const counters = (): RequestCounters => ({ attempted: 0, succeeded: 0, failed: 0, inFlight: 0, awaitingApproval: 0, unresolved: 0 });

export class BrowserRequests {
  readonly totals = counters();
  readonly byTool: Record<string, RequestCounters> = {};
  diagnosticRequests = 0;
  constructor(readonly since: string) {}

  async track(request: { readonly tool: string; readonly diagnostic: boolean }, run: () => Promise<CallToolResult>): Promise<CallToolResult> {
    const tool = this.byTool[request.tool] ??= counters();
    if (request.diagnostic) this.diagnosticRequests++;
    const counts = [this.totals, tool];
    for (const count of counts) { count.attempted++; count.inFlight++; }
    try {
      const result = await run();
      const status = result.structuredContent?.status;
      for (const count of counts) {
        if (result.isError || status === "failed" || status === "cancelled") count.failed++;
        else if (status === "succeeded") count.succeeded++;
        else if (status === "awaiting_approval") count.awaitingApproval++;
        else count.unresolved++;
      }
      return result;
    } catch (error) {
      for (const count of counts) count.failed++;
      throw error;
    } finally {
      for (const count of counts) count.inFlight--;
    }
  }

  view() {
    return { since: this.since, ...this.totals, diagnosticRequests: this.diagnosticRequests,
      byTool: Object.fromEntries(Object.entries(this.byTool).map(([name, counts]) => [name, { ...counts }])) };
  }
}
