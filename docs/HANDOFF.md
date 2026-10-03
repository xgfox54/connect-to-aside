# Connect to Aside 인수인계 — 0.1.0-beta.8

갱신: 2026-10-03. beta.8 변경은 CHANGELOG.md와 BASELINE_AND_GAPS.md를 보세요. 새 모듈: `src/workspace/fileOps.ts`(파일 작업과 되돌리기 기록), `src/commands/processes.ts`(프로세스·포트 조회). 이 문서는 현재 소스 작업 스냅샷 기준입니다. Git HEAD만으로 미커밋 변경을 복원할 수 없으므로 함께 생성된 source.tar.gz를 사용하세요.

## 구조

웹 ChatGPT → Secure MCP Tunnel/stdio 또는 OAuth HTTP → Node 브리지 → 파일·명령·Aside repl 고정 템플릿. 모델 API/Codex/Aside exec를 호출하지 않습니다. 로컬 관리자만 프로젝트·권한·승인을 변경합니다.

- `src/core`, `workspace`, `commands`, `approvals`, `operations`: 실행, 권한, 기록, 재시작 복구.
- `src/mcp/tools.ts`: 모든 도구의 connectionEnabled 검사.
- `src/admin`: 관리 페이지와 로컬 인증 API.
- `src/adapters/aside`: 실제 Aside 연결, 고정 템플릿, URL 제한.
- `packaging/ConnectToAsideApp.cs`: WinForms EXE, 창 닫기/최소화 시 트레이 유지.
- `packaging/secure-tunnel`: 설정·실행·이동한 설치 경로 갱신.
- `scripts/package.ps1`: 같은 버전에서 ZIP/설치 EXE 생성.

## 수정 시작

source.tar.gz를 새 폴더에 풀고 Node 24 이상에서:

```powershell
npm ci
npm run typecheck
npm test
npm run build
```

실제 Aside 시험은 전용 테스트 파일만 사용하는 fixture에서:

```powershell
node scripts/fixture-server.mjs 47811
# 다른 터미널
node scripts/e2e-aside.mjs
node scripts/e2e-stdio.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File packaging/tests/Test-Windows.ps1
```

E2E는 실행 전 소스를 빌드합니다. Aside 결과에는 소스 지문과 버전을 기록합니다. 사용자 프로젝트나 실제 웹사이트에 쓰기 시험을 하지 마세요.

## 배포

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package.ps1 -Version 0.1.0-beta.8
```

Inno Setup 6가 필요합니다. 생성 ZIP 안에는 실행 EXE와 그 C# 소스, Node 런타임, 브리지 코드, 터널 스크립트가 포함됩니다. 전체 개발 소스는 별도 source.tar.gz입니다. ZIP/EXE/source/체크섬을 같은 작업 스냅샷으로 갱신하세요.

## PC별로 재설정

데이터는 `%USERPROFILE%\.connect-to-aside`에 있습니다. API 키, DPAPI 파일, admin-token, oauth.json, relay-secret은 공유하지 않습니다. 새 PC에서 Secure Tunnel 설정 및 프로젝트 폴더를 다시 등록합니다. 서로 다른 PC를 함께 사용할 경우 PC별 터널을 사용하도록 구성하세요.

## 확인 상태와 남은 범위

정확한 이번 테스트 결과는 TEST_REPORT.md의 beta.8 절과 docs/evidence를 확인하세요. 과거 beta.3~6 결과는 현재 빌드의 검증으로 취급하지 않습니다.

트레이는 구현됐습니다. 부팅 자동 시작, 코드 서명, 자동 업데이트는 아직 제공하지 않습니다. 실제 웹 ChatGPT 세션의 새 버전 재검증과 새 PC 전체 설치 검증은 별도 기록이 필요합니다. Google Drive 업로드는 이 수정 작업에 포함되지 않습니다.
