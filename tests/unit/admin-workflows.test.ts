import { describe, expect, it } from "vitest";
import { WORKFLOWS_SCRIPT } from "../../src/admin/workflows.js";

function fixture() {
  const document: { activeElement: object | null } = { activeElement: null };
  const makeDetails = (id: string, open = false) => {
    const summary = { focus: () => { document.activeElement = summary; } };
    return { dataset: { workflowId: id }, open, querySelector: () => summary };
  };
  let markup = "";
  let nodes: ReturnType<typeof makeDetails>[] = [];
  const container = {
    querySelectorAll: () => nodes,
    get innerHTML() { return markup; },
    set innerHTML(value: string) {
      markup = value;
      if (nodes.some((node) => node.querySelector() === document.activeElement)) document.activeElement = null;
      nodes = Array.from(value.matchAll(/<details(?: data-workflow-id="([^"]*)")?[^>]*>/g), (match) => makeDetails(match[1] ?? ""));
    },
  };
  const render = new Function("$", "esc", "toolLabel", "document", WORKFLOWS_SCRIPT + "; return renderWorkflows;")(
    () => container, (value: unknown) => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;"), {}, document,
  );
  const poll = (ids: string[]) => render({ status: { workflows: ids.map((workflowId) => ({ workflowId, createdAt: "2026-11-16T00:00:00Z", status: "running", steps: [{ tool: "file_read", status: "succeeded" }] })) } });
  return { poll, document, nodes: () => nodes, markup: () => markup };
}

describe("workflow refresh state", () => {
  it("preserves expanded workflow and focused summary after reorder", () => {
    const f = fixture(); f.poll(["first", "second"]);
    f.nodes()[0]!.open = true;
    f.nodes()[0]!.querySelector().focus();
    f.poll(["second", "first", "new"]);
    expect(f.nodes().map((node) => node.open)).toEqual([false, true, false]);
    expect(f.document.activeElement).toBe(f.nodes()[1]!.querySelector());
    expect(f.markup()).toContain("1/1단계 완료");
  });
  it("does not steal focus outside the list or restore removed workflows", () => {
    const f = fixture(); f.poll(["old"]); f.nodes()[0]!.open = true;
    const outside = {}; f.document.activeElement = outside;
    f.poll(["new"]);
    expect(f.nodes()[0]!.open).toBe(false);
    expect(f.document.activeElement).toBe(outside);
    f.nodes()[0]!.querySelector().focus(); f.poll([]);
    expect(f.nodes()).toEqual([]);
    expect(f.document.activeElement).toBeNull();
    expect(f.markup()).toContain("아직 요청한 통합 작업이 없습니다.");
  });
});
