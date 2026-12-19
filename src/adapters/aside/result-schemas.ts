import { z } from "zod";

export const tabsSchema = z.array(z.object({ targetId: z.string().min(1), title: z.string(), url: z.string(), active: z.boolean().optional() }));
export const snapshotSchema = z.object({ targetId: z.string().min(1), url: z.string(), title: z.string(), epoch: z.number().finite().nullable(), tree: z.string() });
export const actSchema = z.union([snapshotSchema, z.object({ closed: z.literal(true) })]);
export const batchSchema = snapshotSchema.extend({
  executed: z.array(z.number().int().nonnegative()),
  stopped: z.object({ index: z.number().int().nonnegative(), reason: z.enum(["target_not_found", "target_ambiguous", "page_changed"]), matches: z.number().int().nonnegative().optional() }).nullable(),
});
export const screenshotSchema = z.object({ url: z.string(), title: z.string(), restoredPreviousTab: z.boolean().nullable().optional() });
const px = z.number().finite();
export const layoutSchema = z.object({
  targetId: z.string().min(1), url: z.string(), title: z.string(), epoch: z.number().finite().nullable(),
  viewport: z.object({ width: px, height: px, scrollX: px, scrollY: px, documentWidth: px, documentHeight: px, devicePixelRatio: px }),
  horizontalOverflowPx: px,
  elements: z.array(z.object({
    tag: z.string(), role: z.string().nullable(), type: z.string().nullable(), name: z.string().max(80),
    x: px, y: px, width: px, height: px, inViewport: z.boolean(), visible: z.boolean(), coveredBy: z.string().nullable(),
    fontSize: z.string(), color: z.string(), background: z.string(), contrast: px.nullable(),
    problems: z.array(z.enum(["zero_size", "outside_viewport_width", "broken_image", "covered", "clipped_text", "low_contrast"])),
  })).max(500),
  matched: z.number().int().nonnegative(), truncated: z.boolean(), problemCount: z.number().int().nonnegative(),
});
export const downloadSchema = z.object({ url: z.url(), contentType: z.string().nullable(), size: z.number().int().nonnegative().max(25 * 1024 * 1024), base64: z.string() }).refine(
  (value) => /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.base64) && Buffer.from(value.base64, "base64").length === value.size,
  "download byte count must match valid base64",
);
