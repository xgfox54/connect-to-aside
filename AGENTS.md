# AGENTS.md

- 이 저장소는 Connect to Aside 브리지입니다. 운영 경로에서 모델 API, Codex, Aside `exec`를 호출하는 코드를 추가하지 마세요. Aside는 `repl` 도구와 `src/adapters/aside/templates.ts`의 고정 템플릿으로만 호출합니다.
- 권한 상승(승인, 프로젝트 등록, 권한 변경)은 로컬 관리창 전용입니다. MCP 도구로 노출하지 마세요.
- 로컬 관리창의 프로필 목록은 `aside host profiles --host local --json`으로만 조회합니다. 이 메타데이터 조회는 브라우저 실행 경로와 분리하며, 모델 실행이나 설정 변경 명령을 호출하지 않습니다.
- 변경 후: `npx tsc -p tsconfig.json`, `npm test`, 브라우저 코드를 바꿨다면 fixture 서버를 띄우고 `node scripts/e2e-aside.mjs`.
- 실제 쓰기 시험은 전용 test-workspace에서만 하고, 결과는 docs/TEST_REPORT.md에 pass/fail/blocked/manual-pending/not-run으로 기록합니다.
