// Page geometry without pixels: positions, visibility, overlap, contrast and a few layout problems for chosen elements.
// layoutInPage runs inside the page (Aside's isolated world) through its source text, so it must not use anything
// outside its own body. It works on background tabs because it reads the DOM instead of waiting for a rendered frame.

export const LAYOUT_SELECTOR = [
  "a[href]", "button", "input:not([type=hidden])", "select", "textarea", "summary",
  "[role=button]", "[role=link]", "[role=checkbox]", "[role=radio]", "[role=switch]", "[role=tab]", "[role=menuitem]",
  "[role=dialog]", "dialog[open]", "h1", "h2", "h3", "img", "svg", "canvas", "video", "iframe",
].join(",");

export interface LayoutOptions { selector: string; inViewportOnly: boolean; maxElements: number }

export function layoutInPage(opts: LayoutOptions) {
  type Rgb = { r: number; g: number; b: number; a: number };
  let nodes: Element[];
  try { nodes = Array.from(document.querySelectorAll(opts.selector)); }
  catch { throw new Error("CTA_TARGET: the selector is not valid CSS"); }
  const vw = innerWidth;
  const vh = innerHeight;
  const root = document.documentElement;
  const documentWidth = Math.max(root.scrollWidth, document.body ? document.body.scrollWidth : 0);
  const documentHeight = Math.max(root.scrollHeight, document.body ? document.body.scrollHeight : 0);
  const parse = (value: string): Rgb | null => {
    const match = /rgba?\(([^)]+)\)/.exec(value || "");
    if (!match || !match[1]) return null;
    const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return { r: parts[0] ?? 0, g: parts[1] ?? 0, b: parts[2] ?? 0, a: parts.length > 3 ? parts[3] ?? 1 : 1 };
  };
  const luminance = (c: Rgb) => {
    const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  // Nearest opaque background; null when an ancestor paints an image, so contrast cannot be judged from styles.
  const backgroundOf = (el: Element): Rgb | null => {
    for (let e: Element | null = el; e; e = e.parentElement) {
      const style = getComputedStyle(e);
      if (style.backgroundImage && style.backgroundImage !== "none") return null;
      const color = parse(style.backgroundColor);
      if (color && color.a >= 0.99) return color;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  const describe = (el: Element) => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "");
  // Form values are never read, so typed text and passwords stay out of the result.
  const nameOf = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    const label = el.getAttribute("aria-label") || el.getAttribute("alt") || el.getAttribute("title") || el.getAttribute("placeholder")
      || (["input", "select", "textarea"].includes(tag) ? "" : ((el as HTMLElement).innerText || el.textContent || ""));
    return label.replace(/\s+/g, " ").trim().slice(0, 80);
  };
  const items = [];
  let matched = 0;
  for (const el of nodes) {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const inViewport = rect.bottom > 0 && rect.top < vh && rect.right > 0 && rect.left < vw;
    if (opts.inViewportOnly && !inViewport) continue;
    matched++;
    if (items.length >= opts.maxElements) continue;
    const styledVisible = style.display !== "none" && style.visibility !== "hidden" && style.visibility !== "collapse" && Number(style.opacity) > 0;
    const visible = styledVisible && rect.width > 0 && rect.height > 0;
    const problems: string[] = [];
    if (styledVisible && (rect.width === 0 || rect.height === 0)) problems.push("zero_size");
    if (visible && (rect.right > vw + 1 || rect.left < -1)) problems.push("outside_viewport_width");
    const tag = el.tagName.toLowerCase();
    if (tag === "img" && (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth === 0) problems.push("broken_image");
    let coveredBy: string | null = null;
    if (visible && inViewport) {
      const cx = Math.min(Math.max(rect.left + rect.width / 2, 0), vw - 1);
      const cy = Math.min(Math.max(rect.top + rect.height / 2, 0), vh - 1);
      const hit = document.elementFromPoint(cx, cy);
      if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) { coveredBy = describe(hit); problems.push("covered"); }
    }
    const name = nameOf(el);
    const html = el as HTMLElement;
    if (visible && name && (style.overflowX === "hidden" || style.overflowX === "clip" || style.textOverflow === "ellipsis") && html.scrollWidth > html.clientWidth + 1) problems.push("clipped_text");
    let contrast: number | null = null;
    const fg = parse(style.color);
    const bg = backgroundOf(el);
    if (name && fg && bg && !["img", "svg", "canvas", "video", "iframe"].includes(tag)) {
      const a = luminance(fg); const b = luminance(bg);
      contrast = Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
      if (visible && contrast < 3) problems.push("low_contrast");
    }
    items.push({
      tag, role: el.getAttribute("role"), type: el.getAttribute("type"), name,
      x: Math.round(rect.left), y: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height),
      inViewport, visible, coveredBy, fontSize: style.fontSize, color: style.color, background: style.backgroundColor, contrast, problems,
    });
  }
  return {
    viewport: { width: vw, height: vh, scrollX: Math.round(scrollX), scrollY: Math.round(scrollY), documentWidth, documentHeight, devicePixelRatio: devicePixelRatio },
    horizontalOverflowPx: Math.max(0, documentWidth - vw),
    elements: items, matched, truncated: matched > items.length,
    problemCount: items.reduce((n, item) => n + item.problems.length, 0),
  };
}
