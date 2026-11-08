import { z } from "zod";
import { McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";
import { BridgeError, nowIso } from "../../core/util.js";

export type ErrorCategory = "cli_missing" | "connection" | "connection_closed" | "timeout" | "schema" | "task" | "permission" | "missing_result" | "json_parse" | "result_shape" | "protocol";
export interface BrowserDiagnostic {
  readonly code: string;
  readonly category: ErrorCategory;
  readonly message: string;
  readonly recovery: string;
  readonly at: string;
  readonly reason?: "tab_not_found" | "target_not_found" | "stale_snapshot" | "script_error";
  readonly source?: "browser_task";
}
export interface CallOptions<T = unknown> {
  readonly schema?: { parse(input: unknown): T };
  readonly purpose?: "user" | "diagnostic";
  readonly timeoutMs?: number;
  readonly requireImage?: boolean;
  readonly beforeCall?: () => void;
  readonly generation?: number;
}
// These counters deliberately mutate for the lifetime of this adapter/process.
export interface CallCounters { attempted: number; succeeded: number; failed: number; inFlight: number }
export const counters = (): CallCounters => ({ attempted: 0, succeeded: 0, failed: 0, inFlight: 0 });
export class BrowserFailure extends BridgeError {
  readonly diagnostic: BrowserDiagnostic;
  constructor(code: string, category: ErrorCategory, message: string, readonly keepConnection = false) {
    const recovery = code === "BROWSER_NOT_RUNNING"
      ? "이 PC에서 Aside Browser를 실행한 뒤 ‘브라우저 연결 점검’을 누르세요."
      : ["connection", "connection_closed", "timeout"].includes(category)
      ? "Check the operation result before repeating a mutation; the next request reconnects."
      : category === "task" ? "Observe the tab again and check the requested target before retrying."
      : "Check browser permissions and compatibility, then run an explicit connection probe.";
    const guidance = keepConnection && ["connection", "timeout"].includes(category)
      ? "Check the operation result before repeating a mutation; observe again after the browser task recovers." : recovery;
    super(code, message, { category, recovery: guidance, ...(keepConnection ? { source: "browser_task" } : {}) });
    const reason = code === "STALE_SNAPSHOT" ? "stale_snapshot" : code === "BROWSER_TAB_NOT_FOUND" ? "tab_not_found" : code === "BROWSER_ELEMENT_NOT_FOUND" || code === "BROWSER_TARGET" ? "target_not_found" : "script_error";
    this.diagnostic = { code, category, message, recovery: guidance, at: nowIso(), ...(keepConnection ? { source: "browser_task" } : {}), ...(category === "task" ? { reason } : {}) };
  }
}
export function transportFailure(error: unknown, connecting = false): BrowserFailure {
  if (error instanceof BrowserFailure) return error;
  if (error instanceof BridgeError) return new BrowserFailure(error.code, "permission", "Browser request was rejected by the current local policy.");
  if (error instanceof McpError && error.code === ErrorCode.RequestTimeout) return new BrowserFailure("BROWSER_CALL_FAILED", "timeout", "Aside MCP request timed out; completion is uncertain.");
  if (error instanceof McpError && error.code === ErrorCode.ConnectionClosed) return new BrowserFailure("BROWSER_CALL_FAILED", "connection_closed", "Aside MCP connection closed.");
  if (error instanceof z.ZodError) return new BrowserFailure("BROWSER_INVALID_RESULT", "protocol", "Aside MCP returned an invalid protocol response.");
  return new BrowserFailure(connecting ? "BROWSER_UNAVAILABLE" : "BROWSER_CALL_FAILED", error instanceof McpError ? "protocol" : "connection", "Aside MCP communication failed.");
}
export async function bounded<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new BrowserFailure("BROWSER_CALL_FAILED", "timeout", "Aside MCP request timed out; completion is uncertain.")), timeoutMs);
    })]);
  } finally { clearTimeout(timer); }
}
const contentSchema = z.object({
  content: z.array(z.union([z.object({ type: z.literal("text"), text: z.string() }), z.object({ type: z.literal("image"), data: z.string().min(1), mimeType: z.string().min(1) }), z.object({ type: z.enum(["audio", "resource", "resource_link"]) }).passthrough()])),
  isError: z.boolean().optional(),
});
export function parseResponse(value: unknown) {
  const parsed = contentSchema.safeParse(value);
  if (!parsed.success) throw new BrowserFailure("BROWSER_INVALID_RESULT", "protocol", "Aside MCP returned invalid content.");
  const texts = parsed.data.content.flatMap((c) => c.type === "text" ? [c.text] : []);
  const images = parsed.data.content.flatMap((c) => c.type === "image" ? [{ data: c.data, mimeType: c.mimeType }] : []);
  const joined = texts.join("\n");
  if (parsed.data.isError || /CTA_[A-Z_]+:/.test(joined) && !joined.includes("@@CTA@@")) {
    const tag = joined.match(/CTA_([A-Z_]+):/)?.[1];
    if (/\bAside(?: Browser)? (?:isn't|is not) running\b/i.test(joined)) throw new BrowserFailure("BROWSER_NOT_RUNNING", "connection", "Aside Browser가 실행 중이지 않습니다.");
    if (tag === "STALE") throw new BrowserFailure("STALE_SNAPSHOT", "task", "The tab changed; observe it again before retrying.");
    if (/\b(?:no (?:such )?(?:page|tab)|(?:page|tab).*(?:not found|does not exist|closed))\b/i.test(joined)) throw new BrowserFailure("BROWSER_TAB_NOT_FOUND", "task", "The requested browser tab is unavailable.");
    if (/\b(?:element|locator|selector).*(?:not found|no match|resolved to 0)/i.test(joined)) throw new BrowserFailure("BROWSER_ELEMENT_NOT_FOUND", "task", "The requested browser element was not found.");
    if (/\b(?:timed out|timeout(?:error)?)\b/i.test(joined)) throw new BrowserFailure("BROWSER_CALL_FAILED", "timeout", "Aside browser task timed out; completion is uncertain.", true);
    if (/\bCDP\b.*(?:connection|disconnected|closed|unavailable|not ready)/i.test(joined)) throw new BrowserFailure("BROWSER_CALL_FAILED", "connection", "Aside browser connection is unavailable.", true);
    const permission = /permission|access denied|not allowed|forbidden/i.test(joined) || tag === "CROSS_ORIGIN";
    const code = tag && ["TARGET", "ACTION", "CROSS_ORIGIN", "REDIRECT", "HTTP", "TOO_LARGE", "UNSTABLE"].includes(tag) ? `BROWSER_${tag}` : "BROWSER_SCRIPT_ERROR";
    throw new BrowserFailure(code, permission ? "permission" : "task", "Aside could not complete the requested browser task.");
  }
  return { texts, images };
}
export function parseJson<T>(response: ReturnType<typeof parseResponse>, options: CallOptions<T>): T {
  const line = response.texts.join("\n").split("\n").reverse().find((item) => item.startsWith("@@CTA@@"));
  if (!line) throw new BrowserFailure("BROWSER_NO_RESULT", "missing_result", "Aside repl returned no result marker.");
  let value: unknown;
  try { value = JSON.parse(line.slice(7)); }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new BrowserFailure("BROWSER_INVALID_JSON", "json_parse", "Aside repl returned malformed JSON.");
  }
  if (options.requireImage && response.images.length === 0) throw new BrowserFailure("BROWSER_NO_IMAGE", "result_shape", "Aside screenshot returned no image.");
  if (!options.schema) return value as T; // Compatibility for the existing generic two-argument API; production supplies a schema.
  try { return options.schema.parse(value); }
  catch { // no-excuse-ok: catch -- validators may throw arbitrary errors; never expose their payload.
    throw new BrowserFailure("BROWSER_INVALID_RESULT", "result_shape", "Aside repl result does not match the required fields and types.");
  }
}
