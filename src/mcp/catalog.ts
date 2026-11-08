import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { BridgeError, sha256, stableStringify } from "../core/util.js";

interface Entry {
  readonly validate: (args: unknown) => void;
  readonly invoke: (args: unknown) => Promise<CallToolResult>;
  readonly requestId: boolean;
}

export class ToolCatalog {
  readonly manifest: { name: string; readOnly: boolean; fingerprint: string }[] = [];
  private readonly entries = new Map<string, Entry>();

  register<S extends z.ZodRawShape>(server: McpServer, name: string,
    config: { title?: string; description: string; inputSchema: S; annotations: ToolAnnotations },
    callback: (args: z.output<z.ZodObject<S>>) => Promise<CallToolResult>,
  ): void {
    const schema = z.object(config.inputSchema);
    const parse = (args: unknown) => {
      const result = schema.safeParse(args);
      if (!result.success) throw new BridgeError("WORKFLOW_ARGUMENT_INVALID", `arguments do not match the ${name} input schema`);
      return result.data;
    };
    const invoke = async (args: unknown) => callback(parse(args));
    this.entries.set(name, { validate: parse, invoke, requestId: Object.hasOwn(config.inputSchema, "clientRequestId") });
    this.manifest.push({ name, readOnly: config.annotations.readOnlyHint === true, fingerprint: sha256(stableStringify({ name, description: config.description, annotations: config.annotations, input: z.toJSONSchema(schema) })) });
    server.registerTool(name, { ...config, inputSchema: schema }, invoke);
  }

  get(name: string): Entry {
    const entry = this.entries.get(name);
    if (!entry || name.startsWith("workflow_")) throw new BridgeError("WORKFLOW_TOOL_INVALID", "workflow steps must use an existing file, command, or browser tool");
    return entry;
  }
}
