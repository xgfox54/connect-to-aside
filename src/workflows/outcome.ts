import type { ToolOutcome } from "../core/core.js";

export function workflowOutcome(outcome: ToolOutcome): ToolOutcome {
  const workflow = outcome.structured.workflow;
  if (typeof workflow !== "object" || workflow === null || !("status" in workflow)) return outcome;
  const status = workflow.status === "interrupted" ? "unknown" : workflow.status;
  const failed = status === "failed" || status === "cancelled" || status === "unknown";
  const effects = "steps" in workflow && Array.isArray(workflow.steps) ? workflow.steps.map((step: unknown) => {
    if (typeof step !== "object" || step === null || !("result" in step) || typeof step.result !== "object" || step.result === null) return "unknown";
    return "effectStatus" in step.result ? step.result.effectStatus : "unknown";
  }) : [];
  return { ...outcome, isError: failed, structured: { ...outcome.structured, status,
    operationSucceeded: status === "succeeded" ? true : failed ? false : null,
    effectStatus: effects.some((effect) => effect === "unknown") ? "unknown" : effects.every((effect) => effect === "none") ? "none" : failed ? "partial" : "applied",
    error: failed ? { code: "WORKFLOW_STOPPED", message: "inspect workflow.steps for the failure and completed changes before making a new request" } : null,
  } };
}
