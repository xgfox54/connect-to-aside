# Connect to Aside 개발 인수인계

기준: 1.3.0 소스와 2026-11-16 로컬 점검 수정. 현재 구조·수정 사항·검토 대기 항목은 [전체 점검 보고서](AUDIT_2026-11-16.md), 실행한 검사는 [TEST_REPORT.md](TEST_REPORT.md) 참조. 미커밋 변경은 Git HEAD에 포함되지 않으므로 인계할 때 변경 파일도 함께 보존해야 함.

## 구조

웹 ChatGPT → Secure MCP Tunnel/stdio 또는 OAuth HTTP → Node 브리지 → 파일·명령·Aside repl 고정 템플릿. 모델 API/Codex/Aside exec를 호출하지 않습니다. 로컬 관리자만 프로젝트·권한·승인을 변경합니다.

- `src/core`, `workspace`, `commands`, `approvals`, `operations`: 실행, 권한, 기록, 재시작 복구.
- `src/mcp/tools.ts`: 모든 도구의 connectionEnabled 검사.
- `src/admin`: 관리 페이지와 로컬 인증 API.
- `src/adapters/aside`: 실제 Aside 연결, 고정 템플릿, URL 제한.
- `src/workflows`: 통합 작업 계획·단계 실행·재시작 기록.
- `src/update/autoUpdate.ts`: 배포자 서명·해시 검증과 설치 조건 확인.
- `packaging/ConnectToAsideApp.cs`: WinForms EXE, 창 닫기/최소화 시 트레이 유지.
- `packaging/secure-tunnel`: 설정·실행·이동한 설치 경로 갱신.
- `scripts/package.ps1`: 같은 버전에서 ZIP/설치 EXE 생성.

## 수정 시작

검토할 버전의 소스를 새 폴더에 준비하고 Node 24 이상에서:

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
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package.ps1
```

Inno Setup 6가 필요합니다. 생성 ZIP 안에는 실행 EXE와 그 C# 소스, Node 런타임, 브리지 코드, 터널 스크립트가 포함됩니다. 전체 개발 소스는 별도 source.tar.gz입니다. ZIP/EXE/source/체크섬을 같은 작업 스냅샷으로 갱신하세요.

## PC별로 재설정

데이터는 `%USERPROFILE%\.connect-to-aside`에 있습니다. API 키, DPAPI 파일, admin-token, oauth.json, relay-secret은 공유하지 않습니다. 새 PC에서 Secure Tunnel 설정 및 프로젝트 폴더를 다시 등록합니다. 서로 다른 PC를 함께 사용할 경우 PC별 터널을 사용하도록 구성하세요.

## 확인 상태와 남은 범위

현재 검증 결과는 TEST_REPORT.md 맨 위의 날짜와 근거 파일에서 확인. 아래 과거 버전 기록은 당시 소스에 대한 결과이며 현재 빌드의 증거로 대체하지 않음.

트레이·Windows 로그인 시 자동 시작·자동 업데이트 구현 완료. 자동 업데이트는 Ed25519 배포자 서명과 해시 검증 사용. Windows EXE의 Authenticode 서명은 미제공. 실제 웹 ChatGPT 세션, 새 PC 설치, ARM64 실기기, 서로 다른 실제 브라우저 프로필 검증은 로컬 테스트와 구분하여 기록.
