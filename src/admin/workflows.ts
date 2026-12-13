export const WORKFLOWS_HTML = String.raw`<section id="panel-workflows" tabindex="-1" aria-labelledby="h-workflows"><h2 id="h-workflows">통합 작업</h2><p class="muted">파일·명령·브라우저 단계를 하나의 요청으로 실행합니다. 내 확인을 기다리는 단계는 승인 후 자동으로 이어집니다. 실패하면 이후 단계를 멈추며, 이미 적용한 변경은 유지합니다.</p><div id="workflows"></div></section>`;

export const WORKFLOWS_SCRIPT = String.raw`
function renderWorkflows(s) {
  const container = $("workflows");
  const expanded = new Set();
  let focusedId = null;
  for (const item of container.querySelectorAll("details[data-workflow-id]")) {
    if (item.open) expanded.add(item.dataset.workflowId);
    if (item.querySelector("summary") === document.activeElement) focusedId = item.dataset.workflowId;
  }
  const workflows = s.status.workflows || [];
  const labels = { queued: "대기", running: "실행 중", awaiting_approval: "승인 대기", succeeded: "완료", failed: "실패", cancelled: "중단", interrupted: "재시작으로 중단" };
  container.innerHTML = workflows.length ? workflows.map((w) => "<details data-workflow-id=\"" + esc(w.workflowId) + "\"><summary>" + esc(new Date(w.createdAt).toLocaleString()) + " · " + esc(labels[w.status] || w.status) + " · " + w.steps.filter((step) => step.status === "succeeded").length + "/" + w.steps.length + "단계 완료</summary><p class='muted'>작업 번호: " + esc(w.workflowId) + "</p>" + (w.status === "interrupted" ? "<p>프로그램이 다시 시작되어 자동 실행을 멈췄습니다. 최근 작업 기록과 실제 결과를 확인한 뒤 남은 작업을 요청하세요.</p>" : "") + "<ol>" + w.steps.map((step) => "<li>" + esc(toolLabel[step.tool] || step.tool) + " · " + esc(labels[step.status] || step.status) + (step.errorCode ? " · " + esc(step.errorCode) : "") + "</li>").join("") + "</ol></details>").join("") : "<p class='empty'>아직 요청한 통합 작업이 없습니다.</p>";
  for (const item of container.querySelectorAll("details[data-workflow-id]")) {
    item.open = expanded.has(item.dataset.workflowId);
    if (item.dataset.workflowId === focusedId) item.querySelector("summary").focus({ preventScroll: true });
  }
}
`;
