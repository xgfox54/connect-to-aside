// Decides whether the repl input schema advertised by an Aside CLI still accepts the call this bridge makes.
// The bridge only ever sends { title, code }. A newer CLI may add optional fields (1.26.1023 added profile_id);
// those are fine. A new required field, or title/code changing type, would make every call fail, so it blocks.

export const SENT_REPL_FIELDS = ["title", "code"] as const;

export type ReplCompatibility =
  | { ok: true; mode: "verified" | "compatible" | "accepted"; optionalFields: string[] }
  | { ok: false; reason: string; optionalFields: string[] };

type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject => typeof value === "object" && value !== null && !Array.isArray(value);
const annotations = ["title", "description", "$comment", "default", "examples", "deprecated", "readOnly", "writeOnly"];
const rootKeywords = new Set([...annotations, "type", "properties", "required", "additionalProperties", "$schema", "$id", "$defs", "definitions"]);
const stringKeywords = new Set([...annotations, "type"]);

/**
 * verifiedHash: the schema this release was tested with; acceptedHash: a schema the user accepted with
 * `browser accept-schema` (kept as a manual override for structures this check refuses).
 */
export function checkReplSchema(schema: unknown, hash: string | null, verifiedHash: string, acceptedHash: string | null): ReplCompatibility {
  const properties = isObject(schema) && isObject(schema.properties) ? schema.properties : {};
  const optionalFields = Object.keys(properties).filter((name) => !(SENT_REPL_FIELDS as readonly string[]).includes(name)).sort();
  if (hash && hash === verifiedHash) return { ok: true, mode: "verified", optionalFields };
  const refused = structuralProblem(schema);
  if (!refused) return { ok: true, mode: "compatible", optionalFields };
  if (hash && acceptedHash && hash === acceptedHash) return { ok: true, mode: "accepted", optionalFields };
  return { ok: false, reason: refused, optionalFields };
}

function structuralProblem(schema: unknown): string | null {
  if (!isObject(schema)) return "repl input schema is missing";
  if (schema.type !== "object") return "repl input is no longer an object";
  if (!isObject(schema.properties)) return "repl input schema has no properties";
  const rootConstraint = Object.keys(schema).find((key) => !rootKeywords.has(key));
  if (rootConstraint) return `repl has an unsupported root constraint '${rootConstraint}'`;
  for (const field of SENT_REPL_FIELDS) {
    const property = schema.properties[field];
    if (!isObject(property)) return `repl no longer accepts '${field}'`;
    if (property.type !== "string") return `repl '${field}' is no longer a string`;
    if ("enum" in property || "const" in property || "pattern" in property) return `repl '${field}' now restricts its value`;
    if (field === "code" && "maxLength" in property) return "repl now limits the code length";
    const constraint = Object.keys(property).find((key) => !stringKeywords.has(key) && !(key === "minLength" && property[key] === 0));
    if (constraint) return `repl '${field}' has an unsupported constraint '${constraint}'`;
  }
  const required = schema.required;
  if (!Array.isArray(required) || !required.every((name) => typeof name === "string")) return "repl required list is missing";
  const extra = required.filter((name) => !(SENT_REPL_FIELDS as readonly string[]).includes(name));
  if (extra.length) return `repl now requires ${extra.join(", ")}`;
  return null;
}
