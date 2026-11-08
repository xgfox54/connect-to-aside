import { z } from "zod";
import { BridgeError } from "../core/util.js";

export const stepSchema = z.object({
  id: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/),
  tool: z.string().min(1).max(64),
  args: z.record(z.string(), z.unknown()),
}).strict();
export const planSchema = z.object({
  clientRequestId: z.string().min(8).max(128),
  steps: z.array(stepSchema).min(1).max(25),
});
export type Plan = z.infer<typeof planSchema>;
export type Step = z.infer<typeof stepSchema>;

const referenceSchema = z.object({
  $ref: z.object({ step: z.string(), path: z.array(z.union([z.string(), z.number().int().min(0)])).max(12) }).strict(),
}).strict();
const forbidden = new Set(["__proto__", "prototype", "constructor"]);

/** References select data only; no scripts, interpolation, or inherited properties. */
export function resolve(value: unknown, lookup: (id: string, path: readonly (string | number)[]) => unknown, depth = 0): unknown {
  if (depth > 24) throw new BridgeError("WORKFLOW_INPUT_LIMIT", "workflow argument nesting exceeds 24 levels");
  if (Array.isArray(value)) return value.map((item) => resolve(item, lookup, depth + 1));
  if (typeof value !== "object" || value === null) return value;
  if (Object.hasOwn(value, "$ref")) {
    const ref = referenceSchema.safeParse(value);
    if (!ref.success || ref.data.$ref.path.some((key) => forbidden.has(String(key)))) throw new BridgeError("WORKFLOW_REFERENCE_INVALID", "invalid workflow result reference");
    return lookup(ref.data.$ref.step, ref.data.$ref.path);
  }
  const entries = Object.entries(value);
  if (entries.some(([key]) => forbidden.has(key))) throw new BridgeError("WORKFLOW_REFERENCE_INVALID", "reserved property in workflow arguments");
  return Object.fromEntries(entries.map(([key, item]) => [key, resolve(item, lookup, depth + 1)]));
}

export function select(value: unknown, path: readonly (string | number)[]): unknown {
  for (const key of path) {
    if (typeof value !== "object" || value === null || !Object.hasOwn(value, key)) throw new BridgeError("WORKFLOW_REFERENCE_MISSING", "the prior step did not return the requested field");
    value = Object.getOwnPropertyDescriptor(value, key)?.value;
  }
  return value;
}
